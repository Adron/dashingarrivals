#!/usr/bin/env node
// Builds public/data/route-shapes.json: every enabled agency's route geometry
// as one GeoJSON FeatureCollection (a MultiLineString per route), for the map's
// all-routes layer. Also writes data/route-shapes.meta.json, whose version the
// client appends to the URL so the file can be cached as immutable.
//
// Source: OneBusAway stops-for-route (includePolylines) for each route in
// data/routes.json. Lines are simplified (~8 m) and rounded to 5 decimals to
// keep the download small. Run after scripts/build-routes.mjs:
//
//   OBA_API_KEY=<key> node scripts/build-route-shapes.mjs
//
// The output is committed so the app never fetches all shapes at runtime.

import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.OBA_BASE_URL ?? "https://api.pugetsound.onebusaway.org";
const KEY = process.env.OBA_API_KEY ?? "TEST";
const PAUSE_MS = Number(process.env.PAUSE_MS) || (KEY === "TEST" ? 900 : 250);
const TOLERANCE_M = 8;

// Mirrors the ENABLED agencies in lib/agencies.ts, with lib/agencyColors.ts colors.
const AGENCIES = [
  { code: "KCM", obaId: "1", color: "#3f8a3f" },
  { code: "ST", obaId: "40", color: "#2b376e" },
  { code: "CT", obaId: "29", color: "#00857a" },
  { code: "PT", obaId: "3", color: "#b3122a" },
  { code: "KT", obaId: "20", color: "#5b3b8c" },
  { code: "ET", obaId: "97", color: "#e07b00" },
];

// Same mapping as gtfsTypeToVehicleType in lib/routesLookup.ts.
function mode(type) {
  if (type === 4 || (type >= 1000 && type < 1300)) return "ferry";
  if ([0, 1, 2, 5, 7, 12].includes(type) || (type >= 900 && type < 1000)) return "train";
  return "bus";
}

// Same algorithm as lib/polyline.ts; returns [lon, lat] pairs.
function decodePolyline(encoded) {
  const coords = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  while (index < encoded.length) {
    for (const axis of [0, 1]) {
      let shift = 0;
      let result = 0;
      let byte;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lon += delta;
    }
    coords.push([lon / 1e5, lat / 1e5]);
  }
  return coords;
}

// Douglas-Peucker on a local equirectangular projection (meters).
function simplify(points, toleranceM) {
  if (points.length < 3) return points;
  const lat0 = (points[0][1] * Math.PI) / 180;
  const mx = 111_320 * Math.cos(lat0);
  const my = 110_540;
  const xy = points.map(([lon, lat]) => [lon * mx, lat * my]);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = xy[a];
    const [bx, by] = xy[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let maxD = 0;
    let maxI = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i];
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxD) {
        maxD = d;
        maxI = i;
      }
    }
    if (maxD > toleranceM && maxI > 0) {
      keep[maxI] = 1;
      stack.push([a, maxI], [maxI, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const round = (n) => Math.round(n * 1e5) / 1e5;

async function fetchPolylines(obaRouteId) {
  const url =
    `${BASE}/api/where/stops-for-route/${encodeURIComponent(obaRouteId)}.json` +
    `?key=${KEY}&includePolylines=true`;
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await fetch(url);
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    // In data/routes.json but no longer in OneBusAway (e.g. a retired route).
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return (json?.data?.entry?.polylines ?? []).map((p) => p.points).filter(Boolean);
  }
  throw new Error("HTTP 429 (gave up)");
}

const here = dirname(fileURLToPath(import.meta.url));
const routes = JSON.parse(await readFile(`${here}/../data/routes.json`, "utf8"));

const features = [];
const failed = [];
const missing = [];
for (const agency of AGENCIES) {
  const entries = Object.entries(routes[agency.code] ?? {});
  let ok = 0;
  for (const [routeId, r] of entries) {
    try {
      const polylines = await fetchPolylines(`${agency.obaId}_${routeId}`);
      if (!polylines) {
        missing.push(`${agency.code}:${routeId}`);
        continue;
      }
      // Direction patterns often repeat the same path; keep each line once.
      const seen = new Set();
      const lines = [];
      for (const encoded of polylines) {
        const line = simplify(decodePolyline(encoded), TOLERANCE_M).map(([x, y]) => [
          round(x),
          round(y),
        ]);
        const key = JSON.stringify(line);
        if (line.length > 1 && !seen.has(key)) {
          seen.add(key);
          lines.push(line);
        }
      }
      if (lines.length) {
        features.push({
          type: "Feature",
          geometry: { type: "MultiLineString", coordinates: lines },
          properties: {
            agency: agency.code,
            routeId,
            shortName: r.shortName || r.longName || routeId,
            ...(r.longName ? { longName: r.longName } : {}),
            mode: mode(r.type),
            color: r.color ? `#${r.color}` : agency.color,
          },
        });
        ok++;
      }
    } catch (err) {
      failed.push(`${agency.code}:${routeId} (${err.message})`);
    } finally {
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
  }
  console.log(`${agency.code}: ${ok}/${entries.length} routes`);
}

// Stable order for clean diffs.
features.sort((a, b) =>
  `${a.properties.agency}:${a.properties.routeId}`.localeCompare(
    `${b.properties.agency}:${b.properties.routeId}`,
  ),
);

const body = JSON.stringify({ type: "FeatureCollection", features });
const version = createHash("sha256").update(body).digest("hex").slice(0, 12);

await mkdir(`${here}/../public/data`, { recursive: true });
await writeFile(`${here}/../public/data/route-shapes.json`, body + "\n");
await writeFile(
  `${here}/../data/route-shapes.meta.json`,
  JSON.stringify({ version, routes: features.length, bytes: body.length }, null, 2) + "\n",
);
console.log(`Wrote ${features.length} routes, ${(body.length / 1024).toFixed(0)} KB, v=${version}`);
if (missing.length) {
  console.log(
    `Not in OneBusAway, skipped (${missing.length}; rerun routes:build to drop them): ${missing.join(", ")}`,
  );
}
if (failed.length) {
  console.warn(`Failed (${failed.length}):\n  ${failed.join("\n  ")}`);
  process.exitCode = 1;
}

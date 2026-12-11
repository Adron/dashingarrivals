// Numbered pins (1–5) for the stops on the board, matching the numbers in the
// board's timeline. They're DOM markers rather than a style layer, so they
// survive basemap/theme swaps untouched. Clicking one opens that stop.

import maplibregl from "maplibre-gl";
import type { BoardStop } from "@/lib/board";

export function boardMarkers(
  map: maplibregl.Map,
  stops: BoardStop[],
  onSelect: (stop: BoardStop) => void,
): maplibregl.Marker[] {
  return stops.map((stop, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "va-board-pin";
    el.textContent = String(i + 1);
    el.title = `Board stop ${i + 1}: ${stop.name}`;
    el.setAttribute("aria-label", el.title);
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      onSelect(stop);
    });
    return new maplibregl.Marker({ element: el })
      .setLngLat([stop.lon, stop.lat])
      .addTo(map);
  });
}

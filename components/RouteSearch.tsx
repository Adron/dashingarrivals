"use client";

// Find a route by number or name while the all-routes layer is on; picking one
// opens it the same way clicking its line (or "Show route" on a vehicle) does.

import { useState } from "react";
import { trackRouteOpen } from "@/lib/analyticsClient";
import { searchRoutes, useRouteShapes } from "@/lib/routeShapes";
import { useSelectedRoute } from "@/lib/store";

export default function RouteSearch() {
  const { status, routes, load } = useRouteShapes();
  const [query, setQuery] = useState("");
  const matches = searchRoutes(routes, query, 6);

  if (status === "error") {
    return (
      <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
        Couldn&apos;t load routes.{" "}
        <button onClick={load} className="underline">
          Retry
        </button>
      </p>
    );
  }

  return (
    <div className="mt-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={status === "ready" ? "Find a route, e.g. 545" : "Loading routes…"}
        disabled={status !== "ready"}
        aria-label="Find a route"
        className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm placeholder:text-zinc-400 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-800"
      />
      {query.trim() && (
        <ul className="mt-1 max-h-48 overflow-y-auto">
          {matches.length === 0 && (
            <li className="px-1 py-1 text-xs text-zinc-500 dark:text-zinc-400">No matching routes.</li>
          )}
          {matches.map((r) => (
            <li key={`${r.agency}:${r.routeId}`}>
              <button
                onClick={() => {
                  trackRouteOpen({ agency: r.agency, routeId: r.routeId, routeShortName: r.shortName });
                  useSelectedRoute.getState().setSelectedRoute({
                    agency: r.agency,
                    routeId: r.routeId,
                    shortName: r.shortName,
                    color: r.color,
                  });
                  setQuery("");
                }}
                className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: r.color }}
                />
                <span className="shrink-0 font-semibold">{r.shortName}</span>
                <span className="min-w-0 truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {r.longName}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

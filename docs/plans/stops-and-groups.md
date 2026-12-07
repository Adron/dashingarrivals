# Plan: All-routes map, multi-stop arrivals board, and named stop groups

Status: **draft.** Decided: Routes layer off until toggled; clicking a stop opens
arrivals straight away; the group page is for the signed-in owner only; the board and the
group page use **one merged timeline**. The rest of the open questions (§11) use the
default marked _(default)_.

## 1. What's being asked

1. On the **main page** (no navigating away), draw **every route** over the same live
   map that shows the vehicles.
2. Zoom in, **pick a route**, **pick a stop**, and **show arrivals** for it.
3. Arrivals list the modes (bus, train, ferry) coming into the stop, each with a
   **real-time ETA**, or the **scheduled time** when real-time isn't available.
4. **Save up to 5 stops** to a board and see all of their arrivals together.
5. Save a board as a **named group**. **There's no limit on the number of groups.**
6. A **link to a secondary page** that shows **only the pending arrivals** for a saved
   group: no map, nothing else.

## 2. The main page today (everything below builds on it)

| Feature | Where | How the new work fits |
|---|---|---|
| Live vehicles, eased between 5 s snapshots; vehicle popups | `components/MapView.tsx`, `useVehicleStream` | Unchanged. Vehicles stay the top layer and win clicks over route lines. |
| Filters: vehicle type and agency (bottom-left panel) | `components/FilterControls.tsx`, `useFilters` | Gains a **Routes** toggle. The all-routes layer **obeys the same type/agency filters**. |
| One route's shape + stops, opened from a vehicle popup's "Show route ▸" | `useSelectedRoute`, `/api/routes/shape`, route-overlay layers, `RouteOverlayBar` (bar with ☆ and "Clear ✕") | **Clicking a line in the all-routes layer sets the same `useSelectedRoute`.** That reuses the overlay, the bar, the ☆ Top 5 save and the analytics as they are. |
| Viewport stops at zoom ≥ 14; clicking a stop opens arrivals | `stops` layer, `/api/stops`, `useSelectedStop` | Unchanged. Route-overlay stops already open arrivals on click too. |
| Arrivals panel: live countdowns, "sched" fallback, alerts for the stop, ☆ save stop | `components/ArrivalsPanel.tsx`, `useStopArrivals` (20 s), `/api/stops/[id]/arrivals` | Extended: arrivals grouped by mode, a delay note, and an **＋ Add to board** button next to ☆. |
| Service alerts pill + drawer (top center, left drawer) | `components/AlertsBar.tsx` | Unchanged. The board shows the same per-stop alert notice the arrivals panel does. |
| Saved menu: Top 5 Routes, saved stops (cap 20), Most Popular Top 5 when signed out | `components/AccountControls.tsx`, `useAccount` | Gains a **Groups** section: open on the map, open the arrivals page ↗, rename, delete. |
| Accounts through Substratal; nothing kept in the browser (PR #15) | `lib/account.ts`, `lib/accountSettings.ts`, `PATCH /api/account/settings` | Groups use the Redis-backed `lib/groupStore.ts` through `/api/account/groups` (§5.4). The board is kept in the URL, not in storage. |
| Map focus requests ("fly to saved stop") | `useMapFocus` | Reused to fit the map to a group's stops. |
| Theme swap rebuilds basemap layers | `installLayers` in MapView | New layers are added there too, so they survive the swap. |

**Not there yet:**
- Geometry for all routes at once.
- A mode on each arrival.
- Arrivals for several stops in one request.
- The board, groups, and the arrivals-only page.

## 3. Layout on the main page

```
┌ TopBar ───────────────────────────────── [★ Saved ▾] [Sign in] ┐
│                     (⚠ alerts pill)                          ⊕ │
│                                                              ⊖ │
│   live vehicles + all-routes layer + stops       ┌ right panel ┐│
│                                                  │[Stop][Board]││
│                                                  │ arrivals …  ││
│ ┌ Filters ──────┐  ┌ Route 545 ☆ Clear ✕ ┐      │             ││
│ │ Bus Train …   │  └─────────────────────┘      │             ││
│ │ ☑ Routes      │                                └─────────────┘│
│ └───────────────┘                                               │
└─────────────────────────────────────────────────────────────────┘
```

- **Right panel**, the arrivals panel's current slot (a bottom sheet on mobile), has two
  tabs:
  - **Stop**: today's panel for the selected stop.
  - **Board (n/5)**: the board's stops as chips, then **one merged timeline** of every
    arrival across them, sorted by time, each row labeled with its stop. It has
    **Save as group**, and **Open arrivals page ↗** once it's saved.
  - The panel opens on Stop when a stop is clicked and on Board when a group is opened.
    It closes with × as it does today.
- **Routes toggle** in the filter panel. It's off until first enabled, and the geometry
  downloads only then _(default; see Q1)_. Searching for a route by name goes in the same
  panel when Routes is on.
- **Map click order:** vehicle → stop → route line. A click on overlapping lines (common
  downtown) opens a small chooser listing the routes under the pointer.
- **Board markers:** stops on the board get numbered pins (1–5) on the map.

## 4. User flow

1. Turn on **Routes**. Every route draws as a thin line in its route color (agency color
   as a fallback), filtered by the existing type and agency toggles. Hovering highlights a
   line and shows its short and long name.
2. **Pick a route**, by clicking a line (or the chooser) or by searching. This sets
   `useSelectedRoute`, the same state "Show route ▸" in a vehicle popup sets. The map
   fits the route, the other lines dim, and the route's stops appear. The existing route
   bar shows with ☆ and Clear.
3. **Pick a stop**: the route's stops, or any stop at zoom ≥ 14. The **Stop** tab opens
   with arrivals, as it does today (see Q2 on adding a step before arrivals show).
4. **Arrivals** are grouped by mode. Each row: route badge, headsign, countdown, then
   "● live · 2 min late" or "sched · 7:42 PM".
5. **＋ Add to board** (up to 5; adding a 6th is blocked with a message). The board's
   stops go in the URL (`/?board=1_1040,1_578`), so a reload or a shared link brings
   them back without storing anything in the browser.
6. **Save as group** (signed in): name it (1–40 characters). It's stored on the account.
   Groups are unlimited. Opening a group from **Saved → Groups** loads it onto the board,
   switches to the Board tab and fits the map to its stops. Editing a loaded group's
   board and pressing **Save** updates that group; **Save as new** makes a copy.
7. **Open arrivals page ↗** opens `/groups/<id>`, the secondary page (§6).

## 5. Data & API

### 5.1 All-routes geometry: a static build artifact
There's no OBA call that returns every shape at once, and ~330 `stops-for-route` calls
would hit the rate limit. So the geometry is generated ahead of time, as
`data/routes.json` already is:
- `scripts/build-route-shapes.mjs`: for each enabled agency's routes in
  `data/routes.json`, call `stops-for-route?includePolylines=true` (throttled, retry on
  429). It decodes with `lib/polyline.ts`'s algorithm, simplifies with Douglas-Peucker
  (~8 m tolerance), rounds to 5 decimal places, and writes
  `public/data/route-shapes.json`: one MultiLineString per route, whose properties are a
  `RouteSummary` (§7).
- Budget: **≤ 1.5 MB raw, ~300–400 KB gzipped**, downloaded only when Routes is turned
  on. If it comes in over that, split it into per-agency files (and agency filters then
  skip those downloads too).
- Regenerated whenever `build-routes.mjs` runs. The URL is versioned (`?v=<hash>`) and
  cached as immutable.
- The single-route overlay still uses `/api/routes/shape` (6 h memo), because it brings
  the stops.

### 5.2 Arrival mode and window
`fetchArrivals` maps each `routeId` (e.g. `40_100479`) to an agency (OBA id →
`AGENCIES`) and a GTFS type (`data/routes.json` → `gtfsTypeToVehicleType`). That adds
`mode`, `agency` and `deviationMs`.

It also requests `minutesAfter` _(default 60; Q4)_. OBA's default is 35, which hides the
next scheduled trip on infrequent routes.

### 5.3 Batch arrivals (the board and the group page)
`GET /api/arrivals?stops=1_1040,1_578,…`, with 1–5 ids, each matching
`^\d+_[A-Za-z0-9.-]+$`:
- Fetches the stops in parallel through a **per-stop 15 s cache**: Redis when it's
  configured (the `lib/cache.ts` pattern), otherwise in memory. A stop that fails returns
  `{ error }` without failing the others.
- `Cache-Control: public, s-maxage=10, stale-while-revalidate=20`.
- The client polls every 20 s and **pauses while the tab is hidden**.

The single-stop endpoint stays for the Stop tab.

### 5.4 Group storage decision (#20, 2026-12-07)

**Use the site's persistent Redis, not Substratal settings.** There is no product
group-count limit. `lib/groupStore.ts` exposes `list(userId)`, `save(userId, group)`
and `remove(userId, id)` so a future backend change does not affect the groups UI.
`lib/stopGroups.ts` enforces 1–5 stops and a trimmed 1–40-character name.

**Limit evidence and what was not measured:**
- Substratal's settings-value/document limit, dynamic-key support, and oversized
  settings error code remain **unverified**. The published
  [API contract](https://github.com/CompositeCode/substratalapps-ios/blob/main/api-contract/openapi.yaml)
  (1.0.0-draft.9; a target contract, not a production guarantee) specifies no byte
  ceiling for app settings. The docs at <https://docs.substratalapps.com> and API at
  <https://api.substratalapps.com> failed DNS resolution in the implementation
  environment. No throwaway-account PATCH or support conversation took place.
  There is no measured largest accepted Substratal payload to report.
- Consequently, neither the ≥250 KB criterion for one `stop_groups` value nor
  dynamic keys could be established. Redis is the conservative fallback, rather
  than claiming an invented Substratal limit or risking a whole-list save failure.
- Upstash documents **10 MB per request** and **100 MB per record** on Free/PAYG:
  [limits](https://upstash.com/docs/redis/overall/billing),
  [request-size error](https://upstash.com/docs/redis/troubleshooting/max_request_size_exceeded),
  [record-size error](https://upstash.com/docs/redis/troubleshooting/max_record_size_exceeded),
  [database-capacity error](https://upstash.com/docs/redis/troubleshooting/db_capacity_quota_exceeded).
  The selected application guard is **9,000,000 UTF-8 bytes per serialized group
  write**, below the documented 10 MB request ceiling with envelope headroom.
  Valid compact five-stop groups are much smaller. This is a transport guard,
  **not** an account-size quota; actual account capacity is the deployed Redis
  plan's record/storage limit, not a promise of infinite physical storage.

**Implementation and deployment:**
- One persistent hash `groups:u:<SHA-256 of namespaced Substratal user id>` per
  account; one JSON field per group id, no TTL. Single-field writes/deletes preserve
  other groups during concurrent edits. The same group's last write wins.
- Listing follows every `HSCAN` cursor and deduplicates results; no list slicing
  or whole-list write. As with Redis scans generally, concurrent changes are not
  a point-in-time snapshot.
- `GET /api/account/groups` returns `{ groups }`; `PUT` accepts `{ group }` and
  returns the cleaned `{ group }`; `DELETE ?id=<id>` removes one group.
  All authenticate the session and check Substratal app access before touching
  Redis. User ids are never accepted from the browser. Responses are `no-store`.
- Size/capacity errors (`ERR max request size exceeded`, `ERR max single record
  size exceeded`, `ERR DB capacity quota exceeded` and Redis OOM) return
  HTTP 413, code `group_storage_full`, with **"Your account can't hold more groups.
  Delete one to save this."** Future group controls must display this API message.
  Quota failures leave previously saved groups intact; deletion remains available.
- Configure the existing `KV_REST_API_*` / `UPSTASH_REDIS_REST_*` variables for
  **durable, non-evicting** Redis before enabling groups. Missing configuration
  returns 503 `group_storage_unavailable`, never a successful in-memory save.
  Do not flush this database as a disposable cache; it now contains account data.
- Subscribe the existing signed webhook to **`user.deleted`** and **`access.granted`**
  in addition to `access.revoked` and `role.removed` (update existing subscriptions in Substratal,
  or run `scripts/register-dashingarrivals.sh webhook` to create one).
  Revocation/deletion delete the account's groups and popularity contribution,
  idempotently; failures return 500 so Substratal retries. An atomic Lua operation
  replaces the group hash with a `!revoked` marker; saves atomically check the
  marker before writing, preventing in-flight requests from recreating deleted
  data. Only a signed `access.granted` removes this marker; it restores permission
  to save, never old groups. The hash retains the last event id and immutable
  envelope `created_at` (not the signature's delivery time). Lua ignores older
  events and duplicate ids; revocation wins when creation times tie. Thus an old
  revocation retry cannot delete newly saved groups, nor an old grant clear a
  newer revocation. Lifecycle events missing an id or creation time return 400.
  Metadata fields are not returned as groups.
  `user.deleted` is in the contract's `WebhookEvent` enum; verify delivery in the
  deployed environment, including the account-deletion flow.
- Automated tests exercise the real Upstash SDK against a fake REST service:
  round trip, concurrent saves, account isolation, cleanup, the 100th save, a
  complete 500-group list exceeding 250 KB, and explicit capacity errors.
  These are **not live backend capacity measurements or live Lua execution tests**.

**Remaining operational verification:** Ask Substratal support for the settings
limit and dynamic-key rules. On an authorized disposable account, register an
`x-pii` array `stop_groups` schema, back up its overrides, PATCH
`/users/me/apps/app_dashing-arrivals/settings` with `{ "overrides": {
"stop_groups": [...] } }` at increasing UTF-8 sizes (64 KB, 128 KB, 250 KB,
512 KB, 1 MB, then bisect around failure). Record both the value and complete
request byte counts, largest accepted value, HTTP status and `error.code` of the
first rejection; restore the original overrides afterward. Do not probe a real
user's groups. Confirm Redis's deployed plan limits and signed deletion delivery.
No Substratal schema update is needed for the chosen Redis storage.

## 6. Secondary page: `/groups/[id]` (arrivals only)

- **Content:** the group's name and its stops (name, stop #, direction) at the top, then
  **one merged timeline**: every pending arrival across the group's stops, sorted by
  time. Each row shows the time, route badge with mode icon, headsign, **which stop**, and
  live or sched. Alerts for the group's stops and routes show as a notice above the
  timeline. There's no map, filters or
  TopBar, just a small "← Map" link back to `/?group=<id>`.
- **Data:** it reads groups through the authenticated `/api/account/groups`
  endpoint and polls `/api/arrivals?stops=…`.
- **Signed out, or the group isn't found:** a short message with Sign in, using the
  existing `SignInDialog`. A group belongs to the account that made it (Q3 asks about
  sharing or kiosk use).
- **Built for a glance:** large countdowns, clock-synced updates every 10 s (the same
  ticker as `ArrivalsPanel`), and the page `<title>` is the group name.
- **Next 16:** `params` is a `Promise`
  (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md`). The
  page is a server shell around a client component, and any `useSearchParams` sits
  inside `<Suspense>` (`…/04-functions/use-search-params.md`).

## 7. Interfaces

```ts
// lib/types.ts — additions
export interface Arrival {
  routeId?: string;
  routeShortName: string;
  headsign: string;
  predicted: boolean;
  arrivalTime: number;
  scheduledTime: number;
  status?: string;
  /** New: bus / train / ferry, from the route's GTFS type. */
  mode: VehicleType;
  /** New: our agency code (e.g. "KCM"), for badge color. */
  agency?: string;
  /** New: predicted minus scheduled, in ms; only when predicted. */
  deviationMs?: number;
}

/** One route in the all-routes layer (a feature's properties in route-shapes.json). */
export interface RouteSummary {
  agency: string;     // "KCM"
  routeId: string;    // unprefixed GTFS id, as SelectedRoute uses
  shortName: string;
  longName?: string;
  mode: VehicleType;
  color: string;      // "#FDB71A" (route color, else agency color)
}

/** GET /api/arrivals response, keyed by stop id. */
export type BatchArrivals = Record<string, StopArrivals | { error: string }>;

/** A row in the merged timeline (board + group page). */
export interface TimelineArrival extends Arrival {
  stopId: string;
  stopLabel: string;  // "Pine St & 3rd Ave (#578)"
  /** 1–5: the stop's position on the board, matching its numbered map pin. */
  stopIndex: number;
}
```

```ts
// lib/stopGroups.ts (new)
import type { FavoriteStop } from "@/lib/accountSettings";

export const MAX_GROUP_STOPS = 5;
export const MAX_GROUP_NAME = 40;
// No group-count cap, by design.

export interface StopGroup {
  /** crypto.randomUUID(), stable across renames; used in /groups/[id]. */
  id: string;
  name: string;
  stops: FavoriteStop[];   // 1–5, in board order
  createdAt: number;
  updatedAt: number;
}

export function sanitizeGroups(v: unknown): StopGroup[];        // drop malformed, dedupe ids/stops, cap stops + name
// lib/groupStore.ts — server-only; callers authorize userId first
export function list(userId: string): Promise<StopGroup[]>;
export function save(userId: string, group: StopGroup): Promise<void>;
export function remove(userId: string, id: string): Promise<void>;
```

```ts
// lib/store.ts — new client state
interface BoardState {
  stops: FavoriteStop[];              // ≤ MAX_GROUP_STOPS
  /** The group the board was opened from, so Save updates it. */
  groupId: string | null;
  add: (stop: FavoriteStop) => "added" | "duplicate" | "full";
  remove: (stopId: string) => void;
  reorder: (from: number, to: number) => void;
  load: (stops: FavoriteStop[], groupId?: string | null) => void;
  clear: () => void;
}

interface PanelState {
  tab: "stop" | "board";
  open: boolean;
  show: (tab: "stop" | "board") => void;
  close: () => void;
}

// added to useFilters
routesVisible: boolean;
setRoutesVisible: (v: boolean) => void;
```

```ts
// lib/account.ts — new actions on useAccount
saveGroup: (input: { id?: string; name: string; stops: FavoriteStop[] }) => Promise<StopGroup>;
renameGroup: (id: string, name: string) => Promise<void>;
deleteGroup: (id: string) => Promise<void>;
```

Groups do not extend the Substratal settings schema or `AccountSettings`. The
future `useAccount` actions above call `/api/account/groups` and display its error
message, including `group_storage_full`.

**URL state on `/`:** `?board=1_1040,1_578` (any visitor) and `?group=<id>` (signed in:
loads the group onto the board). The secondary page is `/groups/<id>`.

## 8. Files

| File | Change |
|---|---|
| `components/MapView.tsx` | Add the all-routes source and layers and the board-marker layer in `installLayers`; click order (vehicle → stop → line); overlap chooser; dim lines while a route is selected. New layer code goes in `components/map/allRoutes.ts` and `components/map/boardMarkers.ts` (install and update functions taking the map), so MapView grows by wiring only. |
| `components/FilterControls.tsx` | Routes toggle and route search |
| `components/ArrivalsPanel.tsx` | Becomes the tabbed right panel: Stop (today's content + mode groups + Add to board) and Board |
| `components/StopBoard.tsx` | New: Board tab (stops, remove/reorder, combined arrivals, Save / Save as new, Open arrivals page ↗) |
| `components/ArrivalList.tsx` | New: shared row list (live/sched, delay). Grouped by mode for the Stop tab; merged across stops with a stop label for the Board tab and `/groups/[id]` |
| `lib/mergeArrivals.ts` | New: `mergeArrivals(BatchArrivals, stops)` → `TimelineArrival[]` (each arrival tagged with its stop), sorted, deduped |
| `components/SaveGroupDialog.tsx` | New: name or rename a group |
| `components/AccountControls.tsx` | Saved menu: Groups section (open, open the page ↗, rename, delete) |
| `components/useBoardArrivals.ts` | New: batch polling, paused while hidden |
| `components/useBoardUrl.ts` | New: syncs `?board=` / `?group=` with `useBoard` (inside `<Suspense>`) |
| `app/page.tsx` | Wrap the URL-synced piece in `<Suspense>` |
| `app/groups/[id]/page.tsx` + `components/GroupArrivalsView.tsx` | New secondary page |
| `app/api/arrivals/route.ts` | New batch endpoint |
| `lib/stopGroups.ts` | New: types and sanitizers |
| `lib/groupStore.ts`, `app/api/account/groups/route.ts` | Redis storage adapter and authenticated group API (§5.4) |
| `lib/accountSettings.ts`, `lib/account.ts`, `lib/store.ts`, `lib/types.ts`, `lib/oba.ts` | As in §5 and §7 |
| `scripts/build-route-shapes.mjs`, `public/data/route-shapes.json` | New static geometry |
| `scripts/register-dashingarrivals.sh`, `app/api/substratal/webhook/route.ts` | Subscribe to deletion and clean up Redis groups on deletion/revocation |
| `lib/analyticsClient.ts` | Events: `routes_toggle`, `route_pick`, `board_add`, `group_save`, `group_open`, `group_page_open` |
| `DEPLOYMENT.md`, `README.md` | The new script, durable Redis, webhook subscription, and page |

## 9. Phases (one PR each; the site keeps working after every one)

1. **Arrival data:** `mode`, `agency`, `deviationMs`, `minutesAfter`; the Stop tab groups
   by mode. Small, and visible right away.
2. **All-routes layer:** the build script + geometry, the Routes toggle and search, line
   clicks feeding `useSelectedRoute`, the chooser, dimming, filters respected.
3. **Board:** the tabbed panel, Add to board, `?board=`, `/api/arrivals`, the combined
   arrivals view, board markers.
4. **Groups:** use the storage adapter/API and sanitizers from #20; configure durable
   Redis and deletion/revocation webhooks (§5.4), then account actions, the dialog,
   the Saved menu section, `?group=`.
5. **Arrivals page:** `/groups/[id]`.
6. **Polish:** mobile bottom sheet with tabs, keyboard and screen-reader pass, analytics,
   docs.

## 10. Risks & testing

**Risks**
- **OBA rate limits.** A board or group page polls up to 5 stops; the 15 s per-stop cache
  and pausing when hidden limit that. **A production `OBA_API_KEY` is required.** The
  shared `TEST` key won't hold up.
- **Drawing cost on phones** with vehicles and ~330 lines at once. If needed, hide minor
  routes below zoom 10 or split the geometry per agency. Pre-built vector tiles are the
  fallback.
- **Group storage capacity and deletion delivery** (§5.4). Redis avoids Substratal's
  unverified settings ceiling; deployed Redis limits and webhook delivery need checking.
- **Theme swap** wipes sources. The new layers must be re-added in `installLayers` and
  re-filled from refs, as the route overlay is today.
- **Click conflicts** downtown. The click order plus the chooser handle it. Test on touch.

**Tests (vitest)**
- `sanitizeGroups`: stop cap, name trim and length, dedupe, a large list kept whole.
- Group-store round trip, storage-full errors, account isolation and deletion cleanup.
- Arrival mode mapping across agencies, Link and ferry.
- `/api/arrivals`: 0, 1, 5 and 6 ids, a bad id, one stop failing.
- `BoardState.add`: duplicate and full.
- `mergeArrivals`: sorted across stops, stop labels, a failed stop leaves the rest intact.
- `?board=` parsing.

**Manual**
- Theme swap with Routes on and a route selected.
- Filters hiding lines.
- The chooser downtown.
- Vehicle click vs line click.
- A board mixing Link, bus and ferry stops.
- A signed-out `?board=` link.
- Saving and opening a group on two devices.
- `/groups/<id>` signed out.

## 11. Questions

**Decided**
- Routes layer: off until toggled; the geometry loads on first use.
- Clicking a stop opens arrivals straight away, as it does today.
- Group page: only the owner, signed in.
- Board and group page layout: one merged timeline across stops.
- Groups live in durable Redis, behind `lib/groupStore.ts`, not Substratal settings
  (#20; §5.4 records the evidence, limits, and remaining operational checks).

**Still open (defaults apply until answered)**
1. **How far ahead to show arrivals:** 60 min _(default)_, 90, or OBA's default 35?
   Tracked in #16; Phase 1 does this.
2. **Substratal's exact settings ceiling:** operational follow-up in §5.4; no longer
   a prerequisite for implementing groups because their storage is independent.
3. **☆ saved stops (cap 20) vs groups:** keep both _(default)_, or retire ☆ stops in favor
   of groups? The default needs no work, so there's no issue.
4. **Ferries:** WSF terminal sailings aren't in the agencies list today (WSF is OBA
   agency `95`). In scope now, or a later phase _(default)_? Tracked in #25.
5. **Signed-out board:** works through `?board=` and isn't saved _(default)_, or needs an
   account? Tracked in #31, which builds on Phase 3.

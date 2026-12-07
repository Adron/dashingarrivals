# Deploying to Vercel

This app is a standard Next.js project — Vercel auto-detects it, so the first
deploy is mostly clicking through the import flow. Serverless functions are pinned
to **`pdx1` (Portland)** via `vercel.json` — the closest Vercel region to Seattle
and to the OneBusAway API, which keeps upstream latency low.

## Prerequisites

- The GitHub repo (`Adron/dashingarrivals`) — already set up.
- A Vercel account (the free **Hobby** plan is enough — the app is designed to run
  without cron or paid features).
- _Recommended:_ a production OneBusAway key. Email `oba_api_key@soundtransit.org`
  (include your name and that you agree to the Transit Data Terms of Use). The
  public `TEST` key works but is **shared and rate-limited**, so real traffic will
  hit 429s without your own key.

## 1. Import the project

1. Go to <https://vercel.com/new>.
2. Import the **`Adron/dashingarrivals`** repository (authorize Vercel for the repo
   if prompted — since it's private, grant access).
3. Framework preset **Next.js** is auto-detected. Leave build/output settings at
   their defaults (`npm run build`).
4. Add environment variables (next section), then **Deploy**.

## 2. Environment variables

Set these under **Project → Settings → Environment Variables** (apply to
Production and Preview). With **none** set, the app still runs against real feeds
using the shared `TEST` key — but set at least `OBA_API_KEY` for real traffic.

| Variable | Recommended value | Required? | Notes |
|---|---|---|---|
| `OBA_API_KEY` | _your OBA key_ | Recommended | Falls back to `TEST` (rate-limited). |
| `OBA_BASE_URL` | `https://api.pugetsound.onebusaway.org` | No | Default already correct. |
| `NEXT_PUBLIC_BASEMAP_STYLE_URL` | `https://tiles.openfreemap.org/styles/liberty` | No | MapLibre basemap. |
| `NEXT_PUBLIC_POLL_MS` | `5000` | No | Client vehicle poll interval (ms). |
| `CACHE_TTL_MS` | `5000` | No | Server snapshot freshness (ms). |
| `ARRIVALS_MINUTES_AFTER` | `60` | No | How far ahead a stop's arrivals are listed, in minutes (5–180). |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | _from Upstash_ | For groups | Durable group storage, shared cache, analytics, and the Most Popular Top 5 — see step 3. |
| `NEXT_PUBLIC_ACCOUNTS_ENABLED` | `true` | No | Shows sign-in and saved routes/stops — see step 3a. Off when unset. |
| `SUBSTRATAL_API_URL` | `https://api.substratalapps.com` | No | Default already correct. |
| `SUBSTRATAL_APP_ID` | `app_dashing-arrivals` | No | Default already correct. |
| `SUBSTRATAL_WEBHOOK_SECRET` | _`whsec_…` from step 3a_ | With accounts | Verifies Substratal webhooks. |

## 3. (Optional) Shared cache with Upstash Redis

Without Redis, each serverless instance keeps its **own** in-memory snapshot cache
— perfectly fine for launch. To share one cached snapshot across all instances
(fewer upstream calls under load):

1. In the Vercel dashboard: **Storage → Marketplace → Upstash → Redis**, create a
   database, and connect it to this project.
2. Vercel injects the connection env vars automatically. The app reads either
   `KV_REST_API_URL` / `KV_REST_API_TOKEN` **or** `UPSTASH_REDIS_REST_URL` /
   `UPSTASH_REDIS_REST_TOKEN`, so no code change is needed.
3. Redeploy. The cache layer detects Redis on boot and starts using it.

**Stop-group storage requires Redis:** `/api/account/groups` never falls back to
memory. Use persistent storage with eviction disabled, and do not flush the database
as a disposable cache: `groups:u:*` contains account data with no expiry.
Without configuration, group operations return 503. See
[`docs/plans/stops-and-groups.md` §5.4](docs/plans/stops-and-groups.md#54-group-storage-decision-20-2026-12-07)
for capacity limits and the storage decision.

## 3a. (Optional) User accounts with Substratal Apps

Visitors can sign in with a [Substratal Apps](https://substratalapps.com) account
to save their theme, Top 5 Routes, and stops across devices. The site stays free
and fully usable signed out. Favorites belong to an account: saving one needs a
signed-in account, and nothing is kept in the browser, so a shared browser never
shows one person's Top 5 to the next. Signed out, the Saved menu shows the
**Most Popular Top 5** instead: the routes found in the most accounts' Top 5.

1. **Register the app** (once, as the Substratal superadmin):
   `scripts/register-dashingarrivals.sh`. It creates `app_dashing-arrivals` with
   free access for every account and the settings schema for the favorites.
   Staff registration matters: it's what allows the site's own sign-in form
   (embedded login); a self-registered app gets `403 embedded_login_not_allowed`.
2. **Turn the UI on**: set `NEXT_PUBLIC_ACCOUNTS_ENABLED=true` (it's inlined at
   build time, so redeploy after setting it).
3. **Subscribe the webhook** once the site is live:
   `scripts/register-dashingarrivals.sh webhook`. Put the printed `whsec_…`
   secret in `SUBSTRATAL_WEBHOOK_SECRET`, redeploy, and send the test event it
   suggests. (To rotate, set both secrets comma-separated until the old one expires.)
   Include `access.revoked`, `role.removed`, **`user.deleted`**, and **`access.granted`**. Update any
   existing subscription to include deletion and grants; the script creates a subscription,
   it does not update an existing one. Verify signed revocation/deletion deliveries
   clear the affected account's Redis groups and block in-flight saves. A signed
   access grant permits new saves again, without restoring deleted groups.
   Cleanup failures return 500 for retry.
4. **Sign in as the app's first user**: `admin-dashingarrivals@thrashingcode.com`
   is the site's own admin account. It's an ordinary Substratal user of
   `app_dashing-arrivals`, separate from the superadmin (`adronhall@proton.me`)
   that registers and owns the app.

How it works: the browser only talks to this site. Route handlers under
`/api/auth/*` and `/api/account/settings` call the Substratal API server-side and
keep its tokens in HttpOnly cookies (`lib/session.ts`); Substratal's CORS only
admits its own Hub, and this keeps tokens out of page scripts. Favorites live in
Substratal's per-app settings for `app_dashing-arrivals`, one record per account.

The Most Popular Top 5 (`GET /api/popular-routes`, `lib/popularRoutes.ts`) is a
tally in the same Upstash Redis as the cache and analytics: each account counts
once per route in its Top 5, updated on every save and at sign-in (which also
backfills accounts that saved before the tally existed). Account ids are stored
hashed, and an `access.revoked` webhook removes that account's share. Without
Redis the tally is per-instance memory, so production needs Redis for it to be
meaningful.

To audit or clean saved favorites (e.g. an account holding routes that aren't
its owner's), run `scripts/favorites-admin.sh` as the superadmin to list every
account's favorites, then `scripts/favorites-admin.sh clear <user_id>` to empty
that account's Top 5.

## 4. Deploy & auto-deploys

- The first deploy publishes to a `*.vercel.app` URL.
- Every push to `main` triggers a **production** deploy; pull requests get **preview**
  deployments. (The GitHub Actions CI also runs lint/typecheck/test/build on each
  push/PR.)

## 5. Custom domain — `dashingarrivals.com`

1. **Project → Settings → Domains → Add** `dashingarrivals.com` (and optionally
   `www.dashingarrivals.com`).
2. At your DNS registrar, add the records Vercel shows. Typically:
   - Apex `dashingarrivals.com` → **A** record to `76.76.21.21`, _or_ point the
     domain's nameservers to Vercel.
   - `www` → **CNAME** to `cname.vercel-dns.com`.
3. Vercel verifies the domain and auto-provisions HTTPS.
4. Once it resolves, the site is live at <https://dashingarrivals.com/> and the
   README **Vercel** badge goes green.

## CLI alternative

Prefer the terminal? From this project directory:

```bash
npm i -g vercel      # or: npx vercel
vercel               # first run: log in + link the project
vercel --prod        # deploy to production
```

In a Claude Code session you can run the interactive login yourself with
`! npx vercel` (the `!` prefix runs it in your terminal so the login prompt works).

## Notes

- API routes (`/api/vehicles`, `/api/stops`, `/api/stops/[id]/arrivals`) run on the
  **Node.js runtime** because they decode GTFS-realtime protobuf — not the edge
  runtime.
- `npm run build` does not call the upstream transit feeds, so CI and local builds
  never fail if an agency feed is momentarily down.

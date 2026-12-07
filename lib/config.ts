// Server-side configuration, read from environment with sane defaults.
// (Client-only values live in lib/clientConfig.ts so they aren't bundled with
// server code.)

// Use `||` (not `??`) for defaults so an env var set to an EMPTY string in the
// host falls back to the default rather than producing "" / NaN.
/** Arrivals look-ahead in minutes: a whole number from 5 to 180, else 60. */
export function parseMinutesAfter(v: string | undefined): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 5 && n <= 180 ? n : 60;
}

export const config = {
  obaBaseUrl: process.env.OBA_BASE_URL || "https://api.pugetsound.onebusaway.org",
  obaApiKey: process.env.OBA_API_KEY || "TEST",

  /** How long a built snapshot is considered fresh, in ms. */
  cacheTtlMs: Number(process.env.CACHE_TTL_MS) || 5000,

  /**
   * How far ahead to ask OneBusAway for a stop's arrivals, in minutes. OBA's own
   * default (35) hides the next scheduled trip on infrequent routes.
   */
  arrivalsMinutesAfter: parseMinutesAfter(process.env.ARRIVALS_MINUTES_AFTER),

  /** WSDOT ferries vessel-locations API. Access code is optional (currently open). */
  wsfBaseUrl: process.env.WSF_BASE_URL ?? "https://www.wsdot.wa.gov/ferries/api/vessels/rest",
  wsdotAccessCode: process.env.WSDOT_API_ACCESS_CODE ?? "",

  /**
   * Upstash Redis (Vercel Marketplace). Accepts the standard KV_* names, the
   * native UPSTASH_REDIS_REST_* names, and the `dashingarrivals_`-prefixed names
   * that the Marketplace connection injects (Vercel prefixes the store's vars
   * with the store name when an un-prefixed KV_REST_API_* var already exists on
   * the project). Blank => in-process cache only.
   */
  kvUrl:
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.dashingarrivals_KV_REST_API_URL ||
    "",
  kvToken:
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.dashingarrivals_KV_REST_API_TOKEN ||
    "",

  /** Substratal Apps API — user accounts and their saved settings. */
  substratalApiUrl: (process.env.SUBSTRATAL_API_URL || "https://api.substratalapps.com").replace(
    /\/+$/,
    "",
  ),
  /** This site's Substratal Application id (also its OAuth client_id). */
  substratalAppId: process.env.SUBSTRATAL_APP_ID || "app_dashing-arrivals",
  /** whsec_… signing secret(s) for Substratal webhooks; comma-separate two during a rotation. */
  substratalWebhookSecrets: (process.env.SUBSTRATAL_WEBHOOK_SECRET || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
};

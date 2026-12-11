import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // The all-routes geometry is requested with ?v=<content hash>
        // (lib/routeShapes.ts), so each version can be cached for good.
        source: "/data/route-shapes.json",
        has: [{ type: "query", key: "v" }],
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  staticPageGenerationTimeout: 180,
  experimental: {
    lockDistDir: false,
    cpus: 3,
  },
  poweredByHeader: false,
  async headers() {
    // In development chunk names are not content-hashed, so "immutable" makes the browser
    // keep serving stale code after edits. Next already caches /_next/static in production.
    if (process.env.NODE_ENV !== "production") return [];
    return [
      {
        source: "/_next/image(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/_next/static(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;

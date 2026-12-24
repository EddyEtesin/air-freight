import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
    
      },
    },
  },
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;

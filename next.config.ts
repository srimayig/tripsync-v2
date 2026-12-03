import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
  images: {
    // Destination photography from Unsplash's CDN. The query string is pinned
    // to the one built in src/content/photos.ts so only pre-sized sources load.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/photo-*",
        search: "?auto=format&fit=crop&q=80&w=2000",
      },
    ],
  },
  poweredByHeader: false,
};

export default nextConfig;

import type { NextConfig } from "next";

// Every page shows live, per-viewer data (the review queue, a submission's flags),
// so nothing benefits from prerendering. Cache Components stays off on purpose.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

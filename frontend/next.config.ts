import type { NextConfig } from "next";

// Static export: `next build` writes a plain HTML/CSS/JS site to ./out that any static host can serve.
// Set NEXT_PUBLIC_BASE_PATH when hosting under a sub-path (e.g. "/akt19" on GitHub Pages).
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: basePath || undefined,
  images: { unoptimized: true },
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

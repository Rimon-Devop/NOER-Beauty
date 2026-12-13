import type { NextConfig } from "next";

/**
 * Static export for GitHub Pages.
 *
 * The site is published at https://rimon-devop.github.io/NOER-Beauty/, so
 * production builds use the case-sensitive base path "/NOER-Beauty".
 * Development runs at the root. NEXT_PUBLIC_BASE_PATH can override either
 * (set it to "" to export for a root domain).
 */
const isProduction = process.env.NODE_ENV === "production";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? (isProduction ? "/NOER-Beauty" : "");

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  // Emit /index.html-style routes so every page resolves on static hosting.
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    // GitHub Pages has no image optimisation server; serve the WebP sources as-is.
    unoptimized: true,
  },
  env: {
    // Inlined into server and client bundles so public asset URLs can be prefixed (src/lib/paths.ts).
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;

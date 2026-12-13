/**
 * Base path the site is served under. Production builds target GitHub Pages
 * at https://rimon-devop.github.io/NOER-Beauty/, so this is "/NOER-Beauty"
 * there and "" in development (see next.config.ts, which inlines it).
 *
 * Next.js prefixes basePath automatically for /_next assets (scripts, CSS,
 * fonts) and its own routing, but NOT for public-folder URLs passed to
 * next/image, <video>, fetch() or metadata. Every public asset URL must go
 * through `asset()`.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Resolve a public-folder path (e.g. "/media/aure/scrub.mp4") under the base path. */
export function asset(path: string): string {
  return `${BASE_PATH}${path.startsWith("/") ? path : `/${path}`}`;
}

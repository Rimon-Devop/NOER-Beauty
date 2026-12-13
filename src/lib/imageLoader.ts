import derivatives from "./image-derivatives.json";

/**
 * next/image loader for the static export. GitHub Pages has no image
 * optimiser, so smaller WebP copies are generated at build time
 * (scripts/build-images.mjs). For a requested width this returns the smallest
 * derivative at least that wide, or the original when none is; files without
 * derivatives are served as-is. The src already carries the basePath.
 */
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const sources = derivatives.sources as Record<string, number>;

export function derivativePath(path: string, width: number) {
  return `${derivatives.outDir}${path.slice("/media".length).replace(/\.webp$/, "")}-${width}.webp`;
}

export default function imageLoader({ src, width }: { src: string; width: number; quality?: number }) {
  const path = BASE_PATH && src.startsWith(`${BASE_PATH}/`) ? src.slice(BASE_PATH.length) : src;
  const original = sources[path];
  if (!original) return src;
  const match = derivatives.widths.find((w) => w >= width && w < original);
  return match ? `${BASE_PATH}${derivativePath(path, match)}` : src;
}

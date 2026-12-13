/**
 * Central product and chapter data for NOÉR.
 *
 * NOÉR is a fictional brand created for a portfolio concept. Names, sizes and
 * prices below are demonstration data from the engineering handoff; they are
 * not offers for sale and make no efficacy claims.
 */

import { asset } from "@/lib/paths";

export type ProductSlug = "aure" | "glace" | "soie" | "encre";

export type ChapterTheme = "dark" | "light";

export interface Product {
  slug: ProductSlug;
  /** Two-digit chapter number, e.g. "01". */
  index: string;
  /** Uppercase chapter descriptor shown in the eyebrow, e.g. "RADIANCE". */
  element: string;
  /** Full product name. */
  name: string;
  /** Short product name used in compact navigation. */
  shortName: string;
  /** Product type, e.g. "Radiance Serum". */
  type: string;
  tagline: string;
  description: string;
  size: string;
  price: string;
  theme: ChapterTheme;
  media: {
    /** Short-GOP transcode of desktop.mp4 used for scroll scrubbing. */
    film: string;
    /** Frame 0 extracted from the film; shown until a decoded frame is ready. */
    filmPoster: string;
    /** Short-GOP transcode of the 9:16 mobile.mp4, scrubbed in portrait mode. */
    mobileFilm: string;
    /** 720 × 1280 poster for the portrait film. */
    mobileFilmPoster: string;
    /** Original 1600 × 2000 product still. */
    master: string;
    /** Final frame of the ritual film (1920 × 1080). */
    ritual: string;
  };
  alt: {
    master: string;
    ritual: string;
  };
  /**
   * object-position for the full-bleed film on wide screens. Chosen per film
   * so the product and face stay in frame as the aspect ratio changes.
   */
  focus: string;
  /** object-position for the 9:16 film on portrait phones (cover crop trims the sides). */
  mobileFocus: string;
  /** object-position for the narrow intro panel crop of the master still. */
  introFocus: string;
}

// All media URLs carry the deployment base path (e.g. /NOER-Beauty on GitHub Pages).
const media = (slug: ProductSlug, master: string) => ({
  film: asset(`/media/${slug}/scrub.mp4`),
  filmPoster: asset(`/media/${slug}/video-poster.webp`),
  mobileFilm: asset(`/media/${slug}/mobile-scrub.mp4`),
  mobileFilmPoster: asset(`/media/${slug}/mobile-poster.webp`),
  master: asset(`/media/masters/${master}`),
  ritual: asset(`/media/${slug}/end.webp`),
});

export const products: readonly Product[] = [
  {
    slug: "aure",
    index: "01",
    element: "Radiance",
    name: "Aure Radiance Serum",
    shortName: "Aure",
    type: "Radiance Serum",
    tagline: "Light, distilled.",
    description: "A golden veil of radiance. Weightless oil, luminous finish.",
    size: "30 mL",
    price: "$128",
    theme: "dark",
    media: media("aure", "aure-master.webp"),
    alt: {
      master:
        "Aure Radiance Serum: a square amber glass dropper bottle with a champagne-gold collar, photographed on warm charcoal.",
      ritual: "A woman with her eyes closed, a trace of golden serum resting on her cheek.",
    },
    focus: "62% 50%",
    mobileFocus: "78% 50%",
    introFocus: "50% 58%",
  },
  {
    slug: "glace",
    index: "02",
    element: "Cooling",
    name: "Glace Cooling Concentrate",
    shortName: "Glace",
    type: "Cooling Concentrate",
    tagline: "A moment of stillness.",
    description: "A cool, delicate concentrate that meets the skin like morning frost.",
    size: "50 mL",
    price: "$96",
    theme: "dark",
    media: media("glace", "glace-master.webp"),
    alt: {
      master:
        "Glace Cooling Concentrate: a cobalt-blue metallic tube with a brushed silver cap on a deep blue ground.",
      ritual: "A woman with her eyes closed as a cool, translucent ribbon of concentrate crosses her cheek.",
    },
    focus: "60% 50%",
    mobileFocus: "72% 50%",
    introFocus: "50% 58%",
  },
  {
    slug: "soie",
    index: "03",
    element: "Silk",
    name: "Soie Silk Moisturizer",
    shortName: "Soie",
    type: "Silk Moisturizer",
    tagline: "The touch of silk.",
    description: "A rich, soft cream with a beautifully smooth finish.",
    size: "75 mL",
    price: "$112",
    theme: "light",
    media: media("soie", "soie-master.webp"),
    alt: {
      master: "Soie Silk Moisturizer: a pearl-ivory tube with a champagne-gold cap on warm ivory.",
      ritual: "A woman with her eyes closed, a length of ivory silk drawn softly along her jaw.",
    },
    focus: "64% 50%",
    mobileFocus: "64% 50%",
    introFocus: "50% 58%",
  },
  {
    slug: "encre",
    index: "04",
    element: "Definition",
    name: "Encre Volume Mascara",
    shortName: "Encre",
    type: "Volume Mascara",
    tagline: "Depth in every stroke.",
    description: "Intense black pigment. Defined, expressive lashes.",
    size: "9 mL",
    price: "$48",
    theme: "dark",
    media: media("encre", "encre-master.webp"),
    alt: {
      master:
        "Encre Volume Mascara: a glossy black tube with a bronze band, its wand resting beside it on black.",
      ritual: "Close view of a brown eye as the mascara wand sweeps through the upper lashes.",
    },
    focus: "58% 50%",
    mobileFocus: "74% 50%",
    introFocus: "8% 58%",
  },
];

export const getProduct = (slug: ProductSlug): Product => {
  const product = products.find((p) => p.slug === slug);
  if (!product) throw new Error(`Unknown product: ${slug}`);
  return product;
};

/** Every navigable chapter, in document order (the intro is reached via the wordmark). */
export interface ChapterLink {
  id: string;
  index: string;
  label: string;
  title: string;
  theme: ChapterTheme;
}

export const chapters: readonly ChapterLink[] = [
  ...products.map((p) => ({
    id: p.slug,
    index: p.index,
    label: p.shortName,
    title: p.name,
    theme: p.theme,
  })),
  { id: "collection", index: "05", label: "Collection", title: "The Elemental Collection", theme: "dark" },
];

export const brand = {
  name: "NOÉR",
  tagline: "Beauty in its elements.",
  collection: "The Elemental Collection",
} as const;

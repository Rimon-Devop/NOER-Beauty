"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

let registered = false;

/** Register GSAP plugins once, on the client only. */
export function ensureGsap() {
  if (!registered && typeof window !== "undefined") {
    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.config({
      // Mobile browser chrome showing/hiding must not trigger a full refresh mid-scrub.
      ignoreMobileResize: true,
    });
    gsap.defaults({ ease: "power3.out" });
    registered = true;
  }
  return { gsap, ScrollTrigger };
}

/**
 * Phones and small tablets held upright: the dedicated 9:16 cinematic mode
 * with portrait films. Must match the CSS and <picture> breakpoint.
 */
export const PORTRAIT_MEDIA = "(max-width: 899.98px) and (orientation: portrait)";

export const MOTION_QUERIES = {
  desktop: "(min-width: 900px) and (prefers-reduced-motion: no-preference)",
  compact: "(max-width: 899.98px) and (prefers-reduced-motion: no-preference)",
  portrait: `${PORTRAIT_MEDIA} and (prefers-reduced-motion: no-preference)`,
  reduced: "(prefers-reduced-motion: reduce)",
} as const;

type NetworkInformationLike = { saveData?: boolean; effectiveType?: string };

/**
 * True when the visitor asked to save data or is on a 2G-class connection.
 * Films are then never downloaded; chapters fall back to their posters.
 */
export function prefersLightMedia() {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!connection) return false;
  return connection.saveData === true || connection.effectiveType === "slow-2g" || connection.effectiveType === "2g";
}

export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia(MOTION_QUERIES.reduced).matches;
}

/**
 * Resolves after the window `load` event (or immediately if already loaded).
 * Films wait for this so they never compete with the first paint.
 */
export function afterPageLoad(): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  if (document.readyState === "complete") return Promise.resolve();
  return new Promise((resolve) => window.addEventListener("load", () => resolve(), { once: true }));
}

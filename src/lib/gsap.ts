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

export const MOTION_QUERIES = {
  desktop: "(min-width: 900px) and (prefers-reduced-motion: no-preference)",
  compact: "(max-width: 899.98px) and (prefers-reduced-motion: no-preference)",
  reduced: "(prefers-reduced-motion: reduce)",
} as const;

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

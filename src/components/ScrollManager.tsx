"use client";

import { useEffect } from "react";
import { ensureGsap } from "@/lib/gsap";

/**
 * Global scroll housekeeping. Mounted last so every chapter's triggers exist.
 *
 * - Refresh ScrollTrigger once fonts and the full page have loaded, since
 *   both change text metrics and therefore pin positions.
 * - Honour a URL hash on first load and on back/forward navigation. The
 *   browser's own hash jump happens before pins add their scroll distance, so
 *   it is re-applied after the first refresh.
 */
export function ScrollManager() {
  useEffect(() => {
    const { ScrollTrigger } = ensureGsap();
    let cancelled = false;

    const jumpToHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      if (!el) return;
      window.scrollTo({ top: Math.round(el.getBoundingClientRect().top + window.scrollY), behavior: "instant" });
    };

    ScrollTrigger.sort();
    ScrollTrigger.refresh();
    if (window.location.hash) jumpToHash();

    const refresh = () => {
      if (!cancelled) ScrollTrigger.refresh();
    };
    document.fonts?.ready.then(refresh);
    window.addEventListener("load", refresh, { once: true });
    window.addEventListener("popstate", jumpToHash);

    return () => {
      cancelled = true;
      window.removeEventListener("load", refresh);
      window.removeEventListener("popstate", jumpToHash);
    };
  }, []);

  return null;
}

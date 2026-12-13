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
 * - Keep the reader's place when the viewport width changes (rotating a
 *   phone, resizing a window). Every pinned chapter changes length, so the
 *   old pixel offset would land in a different chapter; instead the section
 *   at the top of the viewport and the progress through it are restored.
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

    // Reading-position anchor, captured while scrolling at a stable width.
    const blocks = [...document.querySelectorAll<HTMLElement>("main > section, .site-footer")];
    let anchor: { id: number; progress: number } | null = null;
    let width = window.innerWidth;
    let pending: ReturnType<typeof setTimeout> | null = null;
    let frame = 0;
    // Pinned chapters: progress through the pin. Other sections: share of height.
    const span = (el: HTMLElement) => {
      const h = el.offsetHeight;
      return h > window.innerHeight ? h - window.innerHeight : h;
    };
    const capture = () => {
      frame = 0;
      if (pending || window.innerWidth !== width) return;
      const y = window.scrollY;
      for (let i = blocks.length - 1; i >= 0; i--) {
        const block = blocks[i];
        if (!block) continue;
        const top = block.getBoundingClientRect().top + y;
        if (y >= top - 1) {
          anchor = { id: i, progress: Math.min(1, Math.max(0, (y - top) / Math.max(1, span(block)))) };
          return;
        }
      }
      anchor = null;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(capture);
    };
    const restore = () => {
      pending = null;
      width = window.innerWidth;
      if (cancelled) return;
      ScrollTrigger.refresh();
      const el = anchor ? blocks[anchor.id] : null;
      if (el && anchor) {
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: Math.round(top + anchor.progress * span(el)), behavior: "instant" });
        ScrollTrigger.update();
      }
    };
    // innerWidth can still report the old width while `resize` is dispatched
    // (seen on rotation), so the comparison waits until resizing settles.
    // Capture is paused meanwhile, keeping the pre-rotation anchor.
    const onResize = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        if (window.innerWidth !== width) restore();
        else pending = null;
      }, 320);
    };
    capture();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(refresh);
    window.addEventListener("load", refresh, { once: true });
    window.addEventListener("popstate", jumpToHash);

    return () => {
      cancelled = true;
      window.removeEventListener("load", refresh);
      window.removeEventListener("popstate", jumpToHash);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (pending) clearTimeout(pending);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}

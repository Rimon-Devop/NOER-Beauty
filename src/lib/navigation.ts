"use client";

import { prefersReducedMotion } from "./gsap";

const CUT_CLASS = "is-cutting";
const CUT_DURATION_MS = 360;

function targetTop(el: HTMLElement) {
  return Math.round(el.getBoundingClientRect().top + window.scrollY);
}

/**
 * Navigate to a section anchor.
 *
 * Short distances scroll smoothly. Long jumps (e.g. intro → collection, which
 * would otherwise scrub through every film in between) use a brief fade-to-
 * black cut, then an instant jump: cinematic, and it avoids decoding films the
 * visitor did not ask to see. Reduced motion always jumps instantly.
 *
 * Focus moves to the target section so keyboard and screen-reader users land
 * where they asked to go. The URL hash is updated without a second scroll.
 */
export function navigateTo(id: string, options: { focus?: boolean } = {}) {
  const el = document.getElementById(id);
  if (!el) return;
  const { focus = true } = options;
  const root = document.documentElement;
  const top = targetTop(el);
  const distance = Math.abs(top - window.scrollY);
  const reduce = prefersReducedMotion();

  const finish = () => {
    if (focus) el.focus({ preventScroll: true });
  };

  if (window.location.hash !== `#${id}`) {
    window.history.pushState(null, "", `#${id}`);
  }

  if (reduce) {
    window.scrollTo({ top, behavior: "instant" });
    finish();
    return;
  }

  if (distance <= window.innerHeight * 1.25) {
    window.scrollTo({ top, behavior: "smooth" });
    finish();
    return;
  }

  root.classList.add(CUT_CLASS);
  window.setTimeout(() => {
    // Re-measure: layout may have changed during the fade.
    window.scrollTo({ top: targetTop(el), behavior: "instant" });
    finish();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => root.classList.remove(CUT_CLASS));
    });
  }, CUT_DURATION_MS);
}

/** Click handler for real anchor links: progressive enhancement over href="#id". */
export function handleAnchorClick(event: React.MouseEvent<HTMLAnchorElement>, id: string, onNavigate?: () => void) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  onNavigate?.();
  navigateTo(id);
}

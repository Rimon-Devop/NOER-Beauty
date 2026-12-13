"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ensureGsap } from "@/lib/gsap";

/**
 * Staggered entrance for `[data-reveal]` descendants, played once when the
 * group scrolls into view. Content is server-rendered and fully visible
 * without JavaScript or with reduced motion.
 */
export function RevealGroup({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const { gsap } = ensureGsap();
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // Opacity only, so unrevealed controls remain focusable; focus completes the reveal.
      const reveal = gsap.from(root.querySelectorAll("[data-reveal]"), {
        opacity: 0,
        y: 24,
        duration: 0.9,
        stagger: 0.08,
        scrollTrigger: { trigger: root, start: "top 78%", once: true },
      });
      const revealNow = () => reveal.progress(1);
      root.addEventListener("focusin", revealNow);
      return () => root.removeEventListener("focusin", revealNow);
    });
    return () => mm.revert();
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

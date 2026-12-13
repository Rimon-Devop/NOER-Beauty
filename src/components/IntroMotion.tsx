"use client";

import { useEffect, useRef } from "react";
import { ensureGsap, MOTION_QUERIES } from "@/lib/gsap";

/**
 * Opening choreography for the intro, attached to the server-rendered markup.
 *
 * Elements start hidden only when the inline head script has marked the page
 * as JS-capable and motion is allowed (see globals.css `.js` rules), so there
 * is no flash of content before hydration and nothing stays hidden if this
 * component never runs.
 */
export function IntroMotion() {
  const anchorRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("motion-ready");
    const section = anchorRef.current?.closest<HTMLElement>(".intro");
    if (!section) return;

    const { gsap } = ensureGsap();
    const q = gsap.utils.selector(section);
    const mm = gsap.matchMedia();

    mm.add(MOTION_QUERIES, (context) => {
      const { reduced, desktop } = context.conditions as Record<keyof typeof MOTION_QUERIES, boolean>;
      if (reduced) {
        gsap.set(q("[data-intro], [data-intro-line], [data-intro-frame], [data-intro-media]"), { clearProps: "all" });
        return;
      }

      const frames = q("[data-intro-frame]");
      const media = q("[data-intro-media]");
      const lines = q("[data-intro-line]");
      const fades = q("[data-intro='fade']");

      const tl = gsap.timeline({ delay: 0.05 });
      // Panels are painted from the first frame (never clipped or fully
      // transparent), so the largest image counts for LCP immediately; they
      // arrive with a short staggered rise while the stills settle inside.
      tl.fromTo(
        frames,
        { opacity: 0.18, y: 28 },
        { opacity: 1, y: 0, duration: 1.4, ease: "expo.out", stagger: 0.09 },
        0,
      )
        .fromTo(media, { scale: 1.18 }, { scale: 1, duration: 2.2, ease: "expo.out", stagger: 0.08 }, 0.1)
        .fromTo(
          lines,
          // y: 0 discards the px offset GSAP would otherwise parse from the CSS pre-hide.
          { yPercent: 110, y: 0 },
          { yPercent: 0, y: 0, duration: 1.2, ease: "expo.out", stagger: 0.14 },
          0.5,
        )
        .fromTo(fades, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.05 }, 0.75);

      // Slow, near-imperceptible drift once the panels have settled.
      tl.add(() => {
        media.forEach((el, i) => {
          gsap.to(el, {
            scale: 1.045,
            yPercent: i % 2 ? -1.5 : 1.5,
            duration: 9 + i * 1.3,
            ease: "sine.inOut",
            yoyo: true,
            repeat: -1,
          });
        });
      });

      // Leaving the intro: panels part at slightly different rates, the title recedes.
      const panels = q("[data-intro-panel]");
      const leave = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: section, start: "top top", end: "bottom top", scrub: 0.4 },
      });
      panels.forEach((panel, i) => {
        leave.to(panel, { yPercent: desktop ? -8 - (i % 2) * 7 : -6, duration: 1 }, 0);
      });
      leave.to(q(".intro__copy"), { y: () => -window.innerHeight * 0.06, autoAlpha: 0.15, duration: 1 }, 0);
    });

    return () => mm.revert();
  }, []);

  return <span ref={anchorRef} hidden />;
}

"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import type { Product } from "@/data/products";
import { afterPageLoad, ensureGsap, MOTION_QUERIES } from "@/lib/gsap";
import { VideoScrubber } from "@/lib/videoScrubber";

/**
 * Media layer and scroll engine for one cinematic chapter.
 *
 * Renders the actual film poster (always present, so the chapter is complete
 * without JavaScript, with reduced motion, or if the film fails) and a muted,
 * paused <video> that is only given a source when motion is allowed and the
 * chapter is active or adjacent.
 *
 * With motion allowed, the chapter stage is pinned for ~200vh (desktop) or
 * ~150vh (compact) and scroll progress is mapped to film frames through
 * VideoScrubber. Text is never part of the media: it lives in the server-
 * rendered chapter markup and only receives a short entrance reveal.
 */
export function ChapterFilm({ product, priority = false }: { product: Product; priority?: boolean }) {
  const mediaRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const media = mediaRef.current;
    const video = videoRef.current;
    const section = media?.closest<HTMLElement>(".chapter");
    const stage = section?.querySelector<HTMLElement>(".chapter__stage");
    const content = section?.querySelector<HTMLElement>(".chapter__content");
    const frame = media?.querySelector<HTMLElement>(".chapter__frame");
    const veil = section?.querySelector<HTMLElement>(".chapter__veil");
    if (!media || !video || !section || !stage || !content || !frame || !veil) return;

    const { gsap, ScrollTrigger } = ensureGsap();
    const reveals = section.querySelectorAll<HTMLElement>("[data-reveal]");
    const mm = gsap.matchMedia();

    mm.add(MOTION_QUERIES, (context) => {
      const { desktop, reduced } = context.conditions as Record<keyof typeof MOTION_QUERIES, boolean>;

      if (reduced) {
        section.dataset.motion = "static";
        return;
      }
      section.dataset.motion = "scrub";
      section.dataset.film = "idle";

      let alive = true;
      const scrubber = new VideoScrubber(video, {
        src: product.media.film,
        onStatus: (status) => {
          section.dataset.film = status;
        },
        onFirstFrame: () => {
          section.dataset.frame = "ready";
        },
        onFrame: (index) => {
          section.dataset.frameIndex = String(index);
        },
      });

      const travel = () => window.innerHeight * (desktop ? 2 : 1.5);
      const state = { progress: 0 };

      // Pinned stage: progress 0→1 across the pin maps to frame 0→last.
      // `scrub: 0.35` adds a short catch-up so wheel steps glide instead of
      // jumping, while still tracking reverse scroll and fast direction changes.
      const timeline = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: stage,
          start: "top top",
          end: () => `+=${travel()}`,
          pin: true,
          scrub: 0.35,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onRefresh: (self) => scrubber.setProgress(self.progress),
        },
      });
      timeline.to(state, { progress: 1, duration: 1, onUpdate: () => scrubber.setProgress(state.progress) }, 0);

      if (desktop) {
        // Restrained depth: the frame settles from a 4% push-in, the copy drifts a few px.
        timeline.fromTo(frame, { scale: 1.04 }, { scale: 1, duration: 1 }, 0);
        timeline.fromTo(content, { y: 0 }, { y: () => -window.innerHeight * 0.025, duration: 1 }, 0);
      }

      // Load only the active and adjacent films: begin when the chapter is
      // within one viewport, and never before the page itself has loaded.
      ScrollTrigger.create({
        trigger: section,
        start: "top bottom+=100%",
        end: "bottom top-=100%",
        onToggle: (self) => {
          if (!self.isActive) return;
          afterPageLoad().then(() => {
            if (alive) scrubber.load();
          });
        },
      });

      // Entrance reveal: once per visit, so the copy never flickers on reverse.
      // Opacity only (never visibility), so unrevealed controls stay focusable;
      // keyboard focus entering the chapter completes the reveal at once.
      const reveal = gsap.from(reveals, {
        opacity: 0,
        y: 22,
        duration: 0.85,
        stagger: 0.07,
        ease: "power3.out",
        scrollTrigger: { trigger: section, start: "top 72%", once: true },
      });
      const revealNow = () => reveal.progress(1);
      section.addEventListener("focusin", revealNow);

      // Exit: as the stage leaves, it dims slightly under the next chapter.
      gsap.fromTo(
        veil,
        { opacity: 0 },
        {
          opacity: 0.7,
          ease: "none",
          scrollTrigger: { trigger: section, start: "bottom bottom", end: "bottom top", scrub: true },
        },
      );

      return () => {
        section.removeEventListener("focusin", revealNow);
        alive = false;
        scrubber.destroy();
        delete section.dataset.film;
        delete section.dataset.frame;
        delete section.dataset.frameIndex;
      };
    });

    return () => {
      mm.revert();
      delete section.dataset.motion;
    };
  }, [product.media.film]);

  return (
    <div ref={mediaRef} className="chapter__media">
      <div className="chapter__frame">
        <Image
          className="chapter__poster"
          src={product.media.filmPoster}
          alt=""
          fill
          sizes="100vw"
          priority={priority}
          style={{ objectPosition: `var(--film-focus, ${product.focus})` }}
        />
        <video
          ref={videoRef}
          className="chapter__video"
          muted
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
          disablePictureInPicture
          disableRemotePlayback
          style={{ objectPosition: `var(--film-focus, ${product.focus})` }}
        />
      </div>
      <div className="chapter__scrim" aria-hidden="true" />
    </div>
  );
}

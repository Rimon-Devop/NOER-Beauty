"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { brand, chapters, type ChapterTheme } from "@/data/products";
import { ensureGsap } from "@/lib/gsap";
import { AnchorLink } from "./AnchorLink";
import { SiteMenu } from "./SiteMenu";

const TRACKED_IDS = ["intro", ...chapters.map((c) => c.id)];

/**
 * Fixed, minimal header: wordmark (home), chapter progress index, menu.
 *
 * The active chapter is derived from scroll with an IntersectionObserver on a
 * single line across the middle of the viewport, which is independent of how
 * ScrollTrigger pins are laid out. Per-chapter progress fills are written
 * straight to the DOM in a rAF-throttled scroll handler (no React state per
 * frame). React state only changes when the active chapter changes.
 */
export function Header() {
  const [activeId, setActiveId] = useState<string>("intro");
  const [menuOpen, setMenuOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const theme: ChapterTheme = chapters.find((c) => c.id === activeId)?.theme ?? "dark";
  const activeChapter = chapters.find((c) => c.id === activeId);

  // Active chapter.
  useEffect(() => {
    const sections = TRACKED_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveId(entry.target.id);
        }
      },
      { rootMargin: "-50% 0px -50% 0px", threshold: 0 },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, []);

  // Progress fills.
  useEffect(() => {
    const { ScrollTrigger } = ensureGsap();
    const nav = navRef.current;
    if (!nav) return;
    const fills = chapters.map((c) => ({
      section: document.getElementById(c.id),
      // Full index on wide screens, compact segments on phones.
      fill: [...nav.querySelectorAll<HTMLElement>(`[data-progress-fill="${c.id}"]`)],
    }));
    let bounds: { top: number; span: number }[] = [];
    let frame = 0;

    const measure = () => {
      const vh = window.innerHeight;
      bounds = fills.map(({ section }) => {
        if (!section) return { top: 0, span: 1 };
        const rect = section.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        return { top, span: Math.max(1, rect.height - vh) };
      });
      update();
    };
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      fills.forEach(({ fill }, i) => {
        const b = bounds[i];
        if (!b) return;
        const p = Math.min(1, Math.max(0, (y - b.top) / b.span));
        const transform = `scaleX(${p.toFixed(4)})`;
        fill.forEach((el) => {
          el.style.transform = transform;
        });
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    measure();
    ScrollTrigger.addEventListener("refresh", measure);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      ScrollTrigger.removeEventListener("refresh", measure);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  return (
    <>
      <header className="site-header" data-theme={theme} data-active={activeId}>
        <AnchorLink to="intro" className="wordmark" aria-label={`${brand.name}, return to the opening`}>
          NOÉR
        </AnchorLink>

        <nav ref={navRef} className="site-header__nav" aria-label="Chapters">
          <ol className="chapter-index">
            {chapters.map((chapter) => {
              const current = chapter.id === activeId;
              return (
                <li key={chapter.id}>
                  <AnchorLink
                    to={chapter.id}
                    className="chapter-index__link"
                    aria-current={current ? "location" : undefined}
                    aria-label={`${chapter.index}, ${chapter.title}`}
                  >
                    <span className="chapter-index__num" aria-hidden="true">
                      {chapter.index}
                    </span>
                    <span className="chapter-index__track" aria-hidden="true">
                      <span className="chapter-index__fill" data-progress-fill={chapter.id} />
                    </span>
                    <span className="chapter-index__label" aria-hidden="true">
                      {chapter.label}
                    </span>
                  </AnchorLink>
                </li>
              );
            })}
          </ol>
          <div className="chapter-index__compact" aria-hidden="true">
            <p className="label chapter-index__compact-label">
              {activeChapter ? (
                <>
                  <span>{activeChapter.index}</span> <span>{activeChapter.label}</span>
                </>
              ) : null}
            </p>
            <span className="chapter-index__segments">
              {chapters.map((chapter) => (
                <span
                  key={chapter.id}
                  className="chapter-index__segment"
                  data-current={chapter.id === activeId ? "true" : undefined}
                >
                  <span className="chapter-index__fill" data-progress-fill={chapter.id} />
                </span>
              ))}
            </span>
          </div>
        </nav>

        <button
          ref={menuButtonRef}
          type="button"
          className="menu-button"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          aria-controls="site-menu"
          onClick={() => setMenuOpen(true)}
        >
          <span className="menu-button__label">Menu</span>
          <span className="menu-button__icon" aria-hidden="true">
            <span />
            <span />
          </span>
        </button>
      </header>

      <SiteMenu open={menuOpen} onClose={closeMenu} activeId={activeId} returnFocusRef={menuButtonRef} />
    </>
  );
}

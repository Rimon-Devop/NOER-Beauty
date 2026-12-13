"use client";

import Image from "next/image";
import { useEffect, useRef, type RefObject } from "react";
import { brand, chapters, products } from "@/data/products";
import { navigateTo } from "@/lib/navigation";
import { asset } from "@/lib/paths";
import { lockScroll, unlockScroll } from "@/lib/scrollLock";

interface Props {
  open: boolean;
  onClose: () => void;
  activeId: string;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}

/**
 * Full-screen chapter menu built on a native modal <dialog>: the rest of the
 * page becomes inert, Escape closes it, focus returns to the Menu button and
 * background scroll is locked only while it is open.
 */
export function SiteMenu({ open, onClose, activeId, returnFocusRef }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const skipFocusRestore = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      lockScroll("menu");
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      unlockScroll("menu");
      onClose();
      if (!skipFocusRestore.current) returnFocusRef.current?.focus({ preventScroll: true });
      skipFocusRestore.current = false;
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose, returnFocusRef]);

  const go = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    skipFocusRestore.current = true;
    dialogRef.current?.close();
    navigateTo(id);
  };

  const summaries = new Map(products.map((p) => [p.slug as string, p.tagline]));
  summaries.set("collection", "Four essentials. One personal ritual.");

  return (
    <dialog ref={dialogRef} id="site-menu" className="site-menu" aria-label="Site menu">
      <div className="site-menu__bar">
        <span className="wordmark" aria-hidden="true">
          NOÉR
        </span>
        <button type="button" className="menu-button" onClick={() => dialogRef.current?.close()} autoFocus>
          <span className="menu-button__label">Close</span>
          <span className="icon-close" aria-hidden="true" />
        </button>
      </div>

      <div className="site-menu__body">
        <nav aria-label="All chapters" className="site-menu__nav">
          <ol className="site-menu__list">
            <li>
              <a
                href="#intro"
                className="site-menu__link"
                aria-current={activeId === "intro" ? "location" : undefined}
                onClick={(e) => go(e, "intro")}
              >
                <span className="label site-menu__num">00</span>
                <span className="site-menu__name">Opening</span>
                <span className="site-menu__summary">Four rituals. One universe.</span>
              </a>
            </li>
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <a
                  href={`#${chapter.id}`}
                  className="site-menu__link"
                  aria-current={activeId === chapter.id ? "location" : undefined}
                  onClick={(e) => go(e, chapter.id)}
                >
                  <span className="label site-menu__num">{chapter.index}</span>
                  <span className="site-menu__name">{chapter.id === "collection" ? "Collection" : chapter.title}</span>
                  <span className="site-menu__summary">{summaries.get(chapter.id)}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <figure className="site-menu__portrait" aria-hidden="true">
          <Image src={asset("/media/masters/model-eyes-open.webp")} alt="" fill sizes="(min-width: 900px) 28vw, 1px" />
        </figure>
      </div>

      <p className="site-menu__foot label">
        {brand.name} — {brand.tagline} A fictional portfolio concept.
      </p>
    </dialog>
  );
}

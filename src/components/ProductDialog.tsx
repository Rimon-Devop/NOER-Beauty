"use client";

import Image from "next/image";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { products, type ProductSlug } from "@/data/products";
import { navigateTo } from "@/lib/navigation";
import { lockScroll, unlockScroll } from "@/lib/scrollLock";

interface ProductDialogContextValue {
  open: (slug: ProductSlug) => void;
}

const ProductDialogContext = createContext<ProductDialogContextValue | null>(null);

export function useProductDialog() {
  const ctx = useContext(ProductDialogContext);
  if (!ctx) throw new Error("useProductDialog must be used inside <ProductDialogProvider>");
  return ctx;
}

export function ProductDialogProvider({ children }: { children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [slug, setSlug] = useState<ProductSlug | null>(null);

  const open = useCallback((next: ProductSlug) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    setSlug(next);
    if (!dialog.open) {
      dialog.showModal();
      lockScroll("product");
    }
  }, []);

  const close = useCallback(() => {
    dialogRef.current?.close();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      unlockScroll("product");
      const target = returnFocusRef.current;
      returnFocusRef.current = null;
      if (target && document.contains(target)) target.focus({ preventScroll: true });
    };
    // Click on the backdrop (the dialog element itself, outside the panel) closes.
    const onClick = (event: MouseEvent) => {
      if (event.target === dialog) dialog.close();
    };
    dialog.addEventListener("close", onClose);
    dialog.addEventListener("click", onClick);
    return () => {
      dialog.removeEventListener("close", onClose);
      dialog.removeEventListener("click", onClick);
    };
  }, []);

  const value = useMemo(() => ({ open }), [open]);
  const currentIndex = slug ? products.findIndex((p) => p.slug === slug) : -1;
  const product = currentIndex >= 0 ? products[currentIndex] : undefined;
  const prev = products[(currentIndex - 1 + products.length) % products.length];
  const next = products[(currentIndex + 1) % products.length];

  return (
    <ProductDialogContext.Provider value={value}>
      {children}
      <dialog
        ref={dialogRef}
        className="product-dialog"
        aria-labelledby="product-dialog-title"
        aria-describedby="product-dialog-description"
        data-theme={product?.theme ?? "dark"}
      >
        {product && prev && next ? (
          <article className="product-dialog__panel" data-product={product.slug}>
            <div className="product-dialog__visual">
              <div className="product-dialog__master">
                <Image
                  key={product.media.master}
                  src={product.media.master}
                  alt={product.alt.master}
                  fill
                  sizes="(min-width: 900px) 40vw, 100vw"
                />
              </div>
            </div>

            <div className="product-dialog__body">
              <header className="product-dialog__head">
                <p className="label">
                  {product.index} / {product.element.toUpperCase()}
                </p>
                <button type="button" className="icon-button" onClick={close} aria-label="Close product details">
                  <span className="icon-close" aria-hidden="true" />
                </button>
              </header>

              <h2 id="product-dialog-title" className="product-dialog__title">
                {product.name}
              </h2>
              <p className="product-dialog__tagline">{product.tagline}</p>
              <p id="product-dialog-description" className="product-dialog__copy">
                {product.description}
              </p>

              <dl className="spec">
                <div>
                  <dt>Size</dt>
                  <dd>{product.size}</dd>
                </div>
                <div>
                  <dt>Price</dt>
                  <dd>{product.price}</dd>
                </div>
                <div>
                  <dt>Chapter</dt>
                  <dd>{product.index}</dd>
                </div>
              </dl>

              <figure className="product-dialog__ritual">
                <div className="product-dialog__ritual-frame">
                  <Image
                    key={product.media.ritual}
                    src={product.media.ritual}
                    alt={product.alt.ritual}
                    fill
                    sizes="(min-width: 900px) 24vw, 60vw"
                  />
                </div>
                <figcaption className="label">Final frame of the ritual film</figcaption>
              </figure>

              <p className="product-dialog__note">
                A portfolio concept. NOÉR is a fictional brand and this product is not for sale.
              </p>

              <div className="product-dialog__actions">
                <a
                  className="button"
                  href={`#${product.slug}`}
                  onClick={(event) => {
                    event.preventDefault();
                    returnFocusRef.current = null;
                    close();
                    navigateTo(product.slug);
                  }}
                >
                  <span>View the ritual</span>
                  <span className="button__rule" aria-hidden="true" />
                </a>
                <nav className="product-dialog__pager" aria-label="Other products">
                  <button type="button" className="text-button" onClick={() => setSlug(prev.slug)}>
                    <span aria-hidden="true">←</span> <span className="sr-only">Previous product: </span>
                    {prev.shortName}
                  </button>
                  <button type="button" className="text-button" onClick={() => setSlug(next.slug)}>
                    <span className="sr-only">Next product: </span>
                    {next.shortName} <span aria-hidden="true">→</span>
                  </button>
                </nav>
              </div>
            </div>
          </article>
        ) : null}
      </dialog>
    </ProductDialogContext.Provider>
  );
}

/** Outlined "Discover" control used inside chapters. */
export function DiscoverButton({ slug, label }: { slug: ProductSlug; label: string }) {
  const { open } = useProductDialog();
  return (
    <button type="button" className="button" onClick={() => open(slug)} aria-haspopup="dialog">
      <span>{label}</span>
      <span className="button__rule" aria-hidden="true" />
    </button>
  );
}

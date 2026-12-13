"use client";

import Image from "next/image";
import type { Product } from "@/data/products";
import { useProductDialog } from "./ProductDialog";

export const COLLECTION_LIST_ID = "collection-list";

export function CollectionGrid({ products }: { products: readonly Product[] }) {
  const { open } = useProductDialog();
  return (
    <ul
      id={COLLECTION_LIST_ID}
      className="collection__grid"
      aria-label="The four products"
      tabIndex={-1}
    >
      {products.map((product) => (
        <li key={product.slug} className="collection__item" data-product={product.slug}>
          <button
            type="button"
            className="collection__cell"
            data-reveal
            onClick={() => open(product.slug)}
            aria-haspopup="dialog"
            aria-label={`${product.name}, ${product.size}, ${product.price}. View details`}
          >
            <span className="collection__index label" aria-hidden="true">
              {product.index}
            </span>
            <span className="collection__image">
              <Image
                src={product.media.master}
                alt={product.alt.master}
                fill
                sizes="(min-width: 1100px) 22vw, (min-width: 700px) 45vw, 50vw"
              />
            </span>
            <span className="collection__meta" aria-hidden="true">
              <span className="collection__name">{product.name}</span>
              <span className="collection__tagline">{product.tagline}</span>
              <span className="collection__facts">
                <span>{product.size}</span>
                <span className="collection__dot" />
                <span>{product.price}</span>
              </span>
              <span className="collection__more label">
                View details <span className="collection__arrow">→</span>
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Explore the collection": brings the product list into view and moves
 * keyboard focus onto it, so the next Tab lands on the first product.
 */
export function ExploreButton() {
  return (
    <button
      type="button"
      className="button"
      aria-controls={COLLECTION_LIST_ID}
      onClick={() => {
        const list = document.getElementById(COLLECTION_LIST_ID);
        if (!list) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        list.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "start" });
        list.focus({ preventScroll: true });
      }}
    >
      <span>Explore the collection</span>
      <span className="button__rule" aria-hidden="true" />
    </button>
  );
}

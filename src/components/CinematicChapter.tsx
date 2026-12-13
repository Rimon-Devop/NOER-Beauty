import type { CSSProperties } from "react";
import type { Product } from "@/data/products";
import { ChapterFilm } from "./ChapterFilm";
import { DiscoverButton } from "./ProductDialog";

/**
 * One product chapter. Server-rendered copy sits in its own layer above the
 * film so it stays crisp, selectable and readable regardless of media state.
 */
export function CinematicChapter({ product }: { product: Product }) {
  const titleId = `${product.slug}-title`;
  return (
    <section
      id={product.slug}
      className="chapter"
      data-product={product.slug}
      data-theme={product.theme}
      aria-labelledby={titleId}
      tabIndex={-1}
      style={{ "--film-focus": product.focus, "--film-focus-mobile": product.mobileFocus } as CSSProperties}
    >
      <div className="chapter__stage">
        <ChapterFilm product={product} />

        <div className="chapter__content">
          <p className="label chapter__eyebrow" data-reveal>
            <span>{product.index}</span>
            <span className="chapter__eyebrow-rule" aria-hidden="true" />
            <span>{product.element.toUpperCase()}</span>
          </p>
          <h2 id={titleId} className="chapter__title" data-reveal>
            {product.name}
          </h2>
          <p className="chapter__tagline" data-reveal>
            {product.tagline}
          </p>
          <p className="chapter__copy" data-reveal>
            {product.description}
          </p>
          <dl className="spec" data-reveal>
            <div>
              <dt>Size</dt>
              <dd>{product.size}</dd>
            </div>
            <div>
              <dt>Price</dt>
              <dd>{product.price}</dd>
            </div>
          </dl>
          <div className="chapter__actions" data-reveal>
            <DiscoverButton slug={product.slug} label={`Discover ${product.shortName}`} />
          </div>
        </div>

        <div className="chapter__veil" aria-hidden="true" />
      </div>
    </section>
  );
}

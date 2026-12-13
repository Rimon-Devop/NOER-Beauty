import { brand, products } from "@/data/products";
import { CollectionGrid, ExploreButton } from "./CollectionGrid";
import { RevealGroup } from "./RevealGroup";

/** Chapter 5: the closing collection. */
export function Collection() {
  return (
    <section id="collection" className="collection" aria-labelledby="collection-title" tabIndex={-1}>
      <RevealGroup className="collection__inner">
        <header className="collection__head">
          <p className="label collection__eyebrow" data-reveal>
            <span>05</span>
            <span className="chapter__eyebrow-rule" aria-hidden="true" />
            <span>THE COLLECTION</span>
          </p>
          <h2 id="collection-title" className="collection__title" data-reveal>
            {brand.collection}
          </h2>
          <p className="collection__support" data-reveal>
            Four essentials. <em>One personal ritual.</em>
          </p>
          <div data-reveal>
            <ExploreButton />
          </div>
        </header>

        <CollectionGrid products={products} />
      </RevealGroup>
    </section>
  );
}

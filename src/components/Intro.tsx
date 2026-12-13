import Image from "next/image";
import { brand, products } from "@/data/products";
import { AnchorLink } from "./AnchorLink";
import { IntroMotion } from "./IntroMotion";

/** Chapter 0: the opening frame. */
export function Intro() {
  return (
    <section id="intro" className="intro" aria-labelledby="intro-title" tabIndex={-1}>
      <div className="intro__inner">
        <p className="label intro__kicker" data-intro="fade">
          {brand.collection}
        </p>

        <ul className="intro__panels" aria-label="The four rituals">
          {products.map((product) => (
            <li key={product.slug} className="intro__panel" data-intro-panel>
              <AnchorLink to={product.slug} className="intro__panel-link">
                <span className="intro__panel-frame" data-intro-frame>
                  <span className="intro__panel-media" data-intro-media>
                    <Image
                      src={product.media.master}
                      alt=""
                      fill
                      sizes="(min-width: 900px) 300px, 40vw"
                      priority
                      style={{ objectPosition: product.introFocus }}
                    />
                  </span>
                </span>
                <span className="intro__panel-caption" data-intro="fade">
                  <span className="label">{product.index}</span>
                  <span className="intro__panel-name">{product.shortName}</span>
                  <span className="sr-only">: {product.name}. Go to chapter {product.index}.</span>
                </span>
              </AnchorLink>
            </li>
          ))}
        </ul>

        <div className="intro__copy">
          <h1 id="intro-title" className="intro__title">
            <span className="intro__line">
              <span data-intro-line>Four rituals.</span>
            </span>{" "}
            <span className="intro__line">
              <em data-intro-line>One universe.</em>
            </span>
          </h1>
          <p className="intro__support" data-intro="fade">
            Four expressions of a single ritual.
          </p>
        </div>
      </div>

      <AnchorLink to="aure" className="intro__cue" data-intro="fade">
        <span className="label">Scroll</span>
        <span className="intro__cue-track" aria-hidden="true">
          <span className="intro__cue-dot" />
        </span>
        <span className="sr-only">to the first chapter, Aure</span>
      </AnchorLink>

      <IntroMotion />
    </section>
  );
}

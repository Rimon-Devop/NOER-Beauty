import { brand } from "@/data/products";
import { AnchorLink } from "./AnchorLink";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer__brand">
        <p className="wordmark wordmark--large" aria-hidden="true">
          NOÉR
        </p>
        <p className="site-footer__tagline">{brand.tagline}</p>
      </div>

      <div className="site-footer__disclosure">
        <h2 className="label">A portfolio concept</h2>
        <p>
          NOÉR is a fictional brand created for an independent design and development portfolio. It is not an
          existing company or retailer: nothing on this page is for sale, there is no checkout, and no product
          efficacy is claimed. Product names, sizes and prices are demonstration content. Product imagery and films
          are AI-generated.
        </p>
      </div>

      <div className="site-footer__end">
        <AnchorLink to="intro" className="text-button back-to-top">
          Back to top <span aria-hidden="true">↑</span>
        </AnchorLink>
      </div>
    </footer>
  );
}

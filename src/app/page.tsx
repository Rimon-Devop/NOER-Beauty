import { CinematicChapter } from "@/components/CinematicChapter";
import { Collection } from "@/components/Collection";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Intro } from "@/components/Intro";
import { ProductDialogProvider } from "@/components/ProductDialog";
import { ScrollManager } from "@/components/ScrollManager";
import { products } from "@/data/products";

export default function Home() {
  return (
    <ProductDialogProvider>
      <a className="skip-link" href="#collection">
        Skip to the collection
      </a>
      <Header />
      <main id="main">
        <Intro />
        {products.map((product) => (
          <CinematicChapter key={product.slug} product={product} />
        ))}
        <Collection />
      </main>
      <Footer />
      <div className="cut-veil" aria-hidden="true" />
      <ScrollManager />
    </ProductDialogProvider>
  );
}

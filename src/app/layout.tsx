import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Manrope } from "next/font/google";
import { asset } from "@/lib/paths";
import "./globals.css";

const serif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
  fallback: ["Cormorant", "Garamond", "Baskerville", "Times New Roman", "serif"],
});

const sans = Manrope({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
  fallback: ["Helvetica Neue", "Arial", "sans-serif"],
});

// Origin only; the base path is added to individual URLs via asset().
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.NODE_ENV === "production" ? "https://rimon-devop.github.io" : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "NOÉR — Beauty in its elements",
  description:
    "The Elemental Collection: four rituals, one universe. A cinematic portfolio concept for NOÉR, a fictional luxury beauty brand.",
  openGraph: {
    title: "NOÉR — Beauty in its elements",
    description: "Four rituals. One universe. A cinematic portfolio concept for a fictional beauty brand.",
    url: asset("/"),
    images: [{ url: asset("/media/masters/model-master.webp"), width: 1600, height: 2000, alt: "NOÉR campaign portrait" }],
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#101012",
  colorScheme: "dark",
  // Full-bleed portrait films run under notches and home indicators; layout
  // compensates with env(safe-area-inset-*).
  viewportFit: "cover",
};

/**
 * Runs before first paint. Marks the document as script-capable so the intro
 * can start in its pre-reveal state without a flash. If the motion layer has
 * not taken over within a few seconds (script error, blocked bundle), the
 * class is removed and everything is shown in its final state.
 */
const bootScript = `(function(){var d=document.documentElement;d.classList.add('js');setTimeout(function(){if(!d.classList.contains('motion-ready'))d.classList.remove('js');},4000);})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

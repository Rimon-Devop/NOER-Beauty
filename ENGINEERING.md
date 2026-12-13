# NOÉR — Phase 5 engineering handoff
Fictional portfolio concept. Not an existing retailer. No checkout or fabricated claims.

## Media
Four original 720p 24fps desktop films, remuxed without audio and with fast-start metadata; no re-encoding or upscaling. Original 18 WebP images retained; video-poster.webp is extracted from each actual film. Mobile and intro films are not supplied. Known issues: Soie wipe, Encre ghosting, Aure/Glace text-safe incursions, Glace accent mismatch. Prototype approval only.

## Architecture
Next.js App Router, TypeScript, custom CSS, GSAP ScrollTrigger; Lenis optional after native scroll works. Cormorant Garamond and Manrope. Components: Header, Intro, CinematicChapter, Collection, ProductDetail, Footer. Central typed product data. Use public/media/{slug}/desktop.mp4 and video-poster.webp. No fake commerce. Intro uses four original product stills with restrained transform animation. Product detail opens accessible dialog or dedicated section with real demo data.

## Scroll engine
Each chapter pinned for roughly 200vh of travel (300vh total section footprint); tune after testing. Map progress to video time from 0 to duration minus one frame. Video muted, playsInline, paused, no autoplay; wait for loadedmetadata and seekable range. Coalesce seek requests, keep latest target, avoid overlapping seeks, update on seeked; poster stays visible until first decoded frame. Use GSAP context cleanup, matchMedia and ScrollTrigger.refresh after layout/font changes. Do not combine CSS sticky and GSAP pin on same element. Native scrolling first; if Lenis used, integrate ticker once and remove listeners on teardown. Avoid React state per frame. Load active and adjacent media only. Use actual decoded frame timing for QA. If seeking is poor, transcode short-GOP test clips or generate WebP frame sequences at 24fps, draw with canvas cover crop and DPR cap, preload bounded window, evict inactive frames. Do not ship both full media strategies unnecessarily.

## Layout and motion
Intro: four narrow visual panels, centered editorial headline, quiet header. Chapters: full bleed, text left ~30%, product visual right, responsive gradient for contrast; Soie light theme. Use independent HTML text, never baked overlays. Progress navigation anchors, keyboard accessible menu, focus management. Collection: four products, clear CTA to collection/details. Colors carbon #101012, bone #EEE8DE, champagne #B8A17A, stone #918C84. Product accents amber, glacier blue, pearl, graphite. Subtle text masks and restrained hover, no generic cards or gradients as decoration. Mobile: test actual crops, use separate media/text layout if needed, no forced full-screen crop that cuts faces or products. Reduced motion: static poster and normal document flow, no pinning or smooth scrolling. Provide loading/error fallbacks and no horizontal overflow.

## Demo data
Aure Radiance Serum — 30 mL — $128 — Light, distilled. — A golden veil of radiance. Weightless oil, luminous finish.
Glace Cooling Concentrate — 50 mL — $96 — A moment of stillness. — A cool, delicate concentrate that meets the skin like morning frost.
Soie Silk Moisturizer — 75 mL — $112 — The touch of silk. — A rich, soft cream with a beautifully smooth finish.
Encre Volume Mascara — 9 mL — $48 — Depth in every stroke. — Intense black pigment. Defined, expressive lashes.

## Acceptance tests
Desktop Chrome/Firefox/Safari, mobile Safari/Chrome, 360/390/768/1440/1920 widths. Slow/fast forward and reverse scroll, resize mid-chapter, navigation jumps, reduced motion, keyboard, contrast, media failure and slow network. Measure seek latency and dropped frames; compare short-GOP or canvas only if baseline fails. Check text over every sampled scene. Run lint, typecheck, production build; document results and remaining issues. Do not claim tests passed without running them. No mobile or intro video generation until prototype demonstrates need.

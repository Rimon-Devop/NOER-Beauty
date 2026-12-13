# NOÉR — Beauty in its elements

A cinematic, six-chapter editorial site for **The Elemental Collection**, built as an independent design and development portfolio piece.

> **Portfolio concept.** NOÉR is a fictional brand. It is not an existing company or retailer, nothing is for sale, there is no checkout, and no product efficacy is claimed. Product names, sizes and prices are demonstration content. No trademark clearance is implied.

## Setup

Requires Node.js 20.9 or later.

```bash
npm ci
```

```bash
npm run dev
```

Open http://localhost:3000. Development serves the site at the root.

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run lint` | ESLint (flat config, `eslint-config-next` core-web-vitals and TypeScript rules) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Static export to `out/` under the `/NOER-Beauty` base path (runs `npm run images` first) |
| `npm run images` | Generate the responsive WebP derivatives into `public/media/_r/` (git-ignored; also runs before `dev`) |
| `npm run preview` | Serve `out/` at http://localhost:3100/NOER-Beauty/, the way GitHub Pages does |
| `npm run check` | Lint, typecheck and build in sequence |

## Experience

| # | Chapter | Content |
| --- | --- | --- |
| 0 | Intro | Four product panels in a staggered editorial row; *Four rituals. One universe.* Each panel links to its chapter. |
| 1 | Aure | Amber and charcoal film, scroll-scrubbed |
| 2 | Glace | Midnight-blue film, scroll-scrubbed |
| 3 | Soie | Warm ivory film, light theme (the header adapts) |
| 4 | Encre | Black satin film, scroll-scrubbed |
| 5 | Collection | Four products with details, then the footer disclosure and back-to-top |

### Phones and tablets held upright

Portrait viewports below 900px get a dedicated mobile cinematic mode rather than a scaled-down desktop layout:

- **Portrait films:** each chapter scrubs its supplied 9:16 film full-bleed (`mobile-scrub.mp4`, from `mobile.mp4`), with its 9:16 poster. The 16:9 films are not cropped to fit.
- **Editorial overlay:** eyebrow, title (36–48px), italic tagline, then size and price inline beside a 44px-high Discover control, anchored at the foot of the frame. The long description moves into the Discover dialog.
- **Legibility:** a scrim sized by the overlay itself (dark for Aure, Glace and Encre; warm pearl with ink type for Soie) holds full strength up to the eyebrow and then fades. Contrast is measured in QA against the real film frames.
- **Header:** 56px, with the active chapter's name over five hairline progress segments. On phones narrower than 375px the Menu label is visually hidden but keeps its accessible name.
- **Viewport behaviour:** the stage uses the large viewport (`100lvh`), so the frame does not jump when the browser toolbar slides. The overlay is lifted by `100lvh − 100svh`, so it stays clear of the toolbar and the home indicator. `viewport-fit=cover` and `env(safe-area-inset-*)` handle notches.
- **Rotation:** rotating mid-chapter swaps the film variant (aborting the other download) and restores the reader to the same chapter and progress.
- **Travel:** 160vh of scroll per chapter.

Interactions:

- **Header:** a wordmark home link, chapter progress indicators (live fill per chapter, with `aria-current`) and a menu.
- **Menu:** a full-screen native modal `<dialog>`. Escape closes it, focus returns to the Menu button, and background scroll is locked only while it is open.
- **Discover and collection cells:** open an accessible product dialog with the existing copy, the master still, the final frame of the ritual film, size and price. Previous and next controls move between products. There is no cart.
- **Explore the collection:** moves keyboard focus to the product list.
- **Section navigation:** uses real anchors (they work without JavaScript). Short distances scroll smoothly. Long jumps use a brief fade-to-black cut, which avoids decoding every film in between. Focus moves to the target section.

## Architecture

```
src/
  app/            layout (fonts, metadata, boot script), page, globals.css
  data/           products.ts — typed product and chapter data (single source of truth)
  lib/
    videoScrubber.ts   progress → frame seek scheduler (coalesced, non-overlapping)
    gsap.ts            plugin registration, matchMedia queries, page-load gate, Save-Data check
    imageLoader.ts     next/image loader that maps widths onto build-time WebP derivatives
    image-derivatives.json  which stills get derivatives, and at which widths
    navigation.ts      anchor navigation (smooth / cut / focus / history)
    paths.ts           asset() — prefixes public URLs with the deployment base path
    scrollLock.ts      reference-counted scroll lock for the menu and dialog
  components/
    Intro, IntroMotion            chapter 0 markup + client choreography
    CinematicChapter, ChapterFilm server-rendered copy + client film/pin engine
    Collection, CollectionGrid    chapter 5
    Header, SiteMenu, ProductDialog, Footer, AnchorLink, RevealGroup, ScrollManager
scripts/build-images.mjs          generates the responsive derivatives (sharp)
scripts/qa/run-qa.cjs             browser QA suite (Playwright)
scripts/qa/desktop-parity.cjs     desktop visual-regression capture and compare
scripts/qa/mobile-shots.cjs       portrait screenshots per chapter and progress
scripts/qa/perf.cjs               load-performance snapshot (LCP, CLS, bytes)
scripts/serve-export.cjs          local static server for out/ under the base path
.github/workflows/deploy.yml      GitHub Pages build and deployment
```

- Server components by default. Animation lives in small client components that attach to server-rendered markup. Copy is never baked into media.
- Custom CSS only, with no UI framework. Fonts are Cormorant Garamond and Manrope via `next/font` (self-hosted at build time).
- There is no backend, analytics, secrets or paid services.

### Scroll engine

Each product chapter has a full-viewport stage pinned by GSAP ScrollTrigger (`100svh`; `100lvh` in portrait mobile mode).

- **Travel:** 200vh on desktop (a 300vh section footprint), 160vh in portrait mobile mode and 150vh on landscape phones. A CSS `sticky` is never combined with the pin.
- **Smoothing:** a scrubbed timeline (`scrub: 0.35`) smooths wheel steps and drives a progress value from 0 to 1.
- **Frame mapping:** `VideoScrubber` maps progress to frame `round(p × (frames − 1))`. Progress 1 lands on *duration minus one frame*.
- **Seek scheduling:** only the latest target is kept. A new seek is issued only after `seeked`, so seeks never queue up. React state is never touched per frame.
- **Poster handoff:** the film's actual frame-0 poster stays visible until the first decoded frame has been presented (`requestVideoFrameCallback`, with a double-rAF fallback).
- **Film loading:** films are muted, `playsInline` and paused, and never autoplay. They are fetched whole into a Blob URL, so seeks are bound by decode time rather than range requests. Loading waits for window `load`, then only the active and adjacent chapters load. On phones and tablets, films that leave that window are released again (download aborted, Blob URL revoked), so at most three are resident.
- **Media selection:** the film URL is chosen inside the `matchMedia` context, and the poster is art-directed with `<picture>`, so a device downloads either the portrait or the landscape media for a chapter, never both. Progress requested before a film's metadata arrives is kept and applied once the duration is known.
- **Cleanup and refresh:** everything runs inside `gsap.matchMedia()` contexts with full cleanup. `ScrollTrigger.refresh()` runs after fonts and load. URL hashes are re-applied after pin spacing exists.
- **Reveals:** copy reveals once per visit using opacity and a small translation. Controls stay focusable before they reveal, and keyboard focus completes the reveal at once.
- **Lenis:** not used. Native scrolling met the brief, so smooth scrolling was not added.

### Reduced motion and fallbacks

- **Reduced motion:** `prefers-reduced-motion: reduce` disables pinning, scrubbing, parallax, the intro choreography and smooth scroll. Films are never requested, and each chapter is a static poster (portrait or landscape as appropriate) in normal document flow.
- **Save-Data and 2G:** when `navigator.connection` reports Save-Data or a 2G-class connection, films are not downloaded and chapters behave as in reduced motion.
- **Without JavaScript:** the page renders in its final visual state. The boot script that enables the intro's pre-reveal state removes itself after four seconds if the motion layer never starts.
- **Failed film:** the poster remains, the video is hidden and the chapter stays fully usable.

## Media

`public/media/` holds the supplied production assets:

- 18 source WebP stills
- 4 original `desktop.mp4` films (1280×720, 24 fps, 192 frames, silent, fast-start)
- 4 `video-poster.webp` frames extracted from those films
- 4 original `mobile.mp4` portrait films (720×1280, 24 fps, 192 frames, silent) and their 4 `mobile-poster.webp` frames, from the mobile upgrade package

**Asset provenance:** all product imagery and films are AI-generated. No stock imagery and no generated placeholders are used.

### Short-GOP scrub transcodes

Each original film contains a **single keyframe** (frame 0), so any seek decodes from the start of the clip. Seek latency was measured in headless Chromium on the Aure film:

| Encoding | Size | Forward step | Reverse step | Random seek (median / p95) |
| --- | --- | --- | --- | --- |
| Original `desktop.mp4` | 2.79 MB | 174 ms | 290 ms | 176 / 345 ms |
| GOP 8, no B-frames | 3.58 MB | 21 ms | 21 ms | 22 / 30 ms |
| All-intra | 6.29 MB | 11 ms | 13 ms | 12 / 16 ms |

The originals cannot scrub smoothly (about 3–5 fps). The site therefore loads `scrub.mp4`, a GOP-8 re-encode at the same resolution, frame count and frame rate. Nothing is upscaled. SSIM against the originals is 0.993–0.994. The originals are kept as masters and are not loaded at runtime. Only one media strategy ships: there is no canvas frame sequence.

```bash
ffmpeg -i public/media/<slug>/desktop.mp4 -c:v libx264 -preset slow -crf 19 -g 8 -keyint_min 8 \
  -sc_threshold 0 -bf 0 -pix_fmt yuv420p -profile:v high -movflags +faststart -an \
  -map_metadata -1 public/media/<slug>/scrub.mp4
```

The portrait films have the same problem: forward seeks on the original `mobile.mp4` measured 197 ms median and about 250 ms p95. They get the same GOP-8 treatment as `mobile-scrub.mp4` (720×1280, 192 frames, 24 keyframes), measured at about 21 ms median and 30–34 ms p95. The command is identical, with `mobile.mp4` in and `mobile-scrub.mp4` out.

| Film | `mobile.mp4` | `mobile-scrub.mp4` | SSIM |
| --- | --- | --- | --- |
| Aure | 3.19 MB | 3.83 MB | 0.9939 |
| Glace | 2.50 MB | 3.24 MB | 0.9940 |
| Soie | 1.75 MB | 2.23 MB | 0.9955 |
| Encre | 1.95 MB | 2.68 MB | 0.9942 |

### Responsive stills

GitHub Pages has no image optimiser, so `scripts/build-images.mjs` (sharp, Lanczos, WebP quality 82) writes downscaled copies of the masters, the menu portrait and the ritual frames at 320, 480, 640, 828, 1080 and 1280px wide. It runs before every `dev` and `build`. The custom `next/image` loader (`src/lib/imageLoader.ts`) maps each requested width to the smallest derivative at least that wide, or to the original. Nothing is upscaled. The film posters are already sized to their films and bypass the loader.

Runtime asset use:

- `scrub.mp4` and `video-poster.webp`: the chapters on desktop, tablets in landscape and landscape phones.
- `mobile-scrub.mp4` and `mobile-poster.webp`: the chapters on portrait phones and tablets (below 900px).
- Masters: the intro, collection and dialog (served as derivatives).
- `end.webp`: the dialog's ritual frame (served as derivatives).
- `model-eyes-open.webp`: the menu portrait, loaded only when the menu opens.
- `model-master.webp`: the Open Graph image only.
- `start.webp` and `poster.webp`: not loaded at runtime. They are kept as references; `poster.webp` matches the films' frame 0.
- `desktop.mp4` and `mobile.mp4`: the original films, kept as masters and not loaded at runtime.

## Quality assurance

Run the browser suite against a production server. It requires Playwright with Chromium on the machine; Playwright is deliberately not a project dependency. Contrast sampling uses `sharp`, which is a dev dependency.

```bash
npm run build && npm run preview
```

```bash
QA_URL=http://localhost:3100/NOER-Beauty/ node scripts/qa/run-qa.cjs
```

Screenshots and `qa-report.json` are written to `qa-output/`, which is git-ignored. `QA_ONLY=mobile` runs only the phone suites.

Desktop visual regression, against a baseline captured from `main`:

```bash
node scripts/qa/desktop-parity.cjs capture qa-output/parity/before
```

```bash
node scripts/qa/desktop-parity.cjs compare qa-output/parity/before qa-output/parity/after qa-output/parity/diff
```

The suite covers:

- Frame accuracy at five points in every chapter
- Reverse scrub, fast direction changes and mouse-wheel scrub with seek latency
- Header state and the Soie light theme
- Dialogs, menu, focus restore, scroll lock, Escape, and keyboard tab order
- Navigation jumps from the menu, header and intro
- Resize mid-chapter
- Viewports at 768, 1440 and 1920 wide, plus 844×390 landscape
- Portrait phones at 320×568, 360×640, 375×667, 390×844 and 430×932:
  - portrait film, frame accuracy, overlay geometry and 44px touch target at three points in every chapter;
  - overlay text contrast sampled against the real frame behind each text element;
  - touch-drag scrub forward and back, rapid direction changes, at most three resident films;
  - no desktop media requested (and no portrait media on desktop);
  - dialog, menu navigation and the light header on Soie;
  - rotation to landscape and back mid-chapter;
  - reduced motion, Save-Data, slow network and film failure
- Horizontal overflow
- Reduced motion, film failure (MP4 requests aborted), no JavaScript, and a simulated slow network
- Local LCP and CLS
- Every same-origin request: it must succeed and stay under the base path. All runtime media files are checked over HTTP.

### Latest results

All results come from headless Chromium in a Linux container (no GPU), against the static export served at `/NOER-Beauty/` by `npm run preview`.

- **Static checks:** `npm run lint`, `npm run typecheck` and `npm run build` all pass, including in a clean clone with `npm ci`.
- **Browser suite:** 226 of 226 checks passed.
- **Requests:** no failed or out-of-base-path requests.
- **In-page seek latency:** desktop 24–27 ms median, 36–41 ms p95. Portrait films under touch scrub: 21–22 ms median, 33–34 ms p95.
- **Overlay contrast (portrait, 36 sampled frames):** the lowest value is 4.9:1, for the eyebrow and tagline. Titles measure at least 12.9:1, and size, price and Discover at least 13:1.
- **Desktop parity with `main` (1440 and 1920):** all 24 chapter states are pixel-identical. Intro, collection, footer, dialog and menu differ by 0.004–0.28% of pixels, from resampling the stills to derivatives.
- **Lab load performance (`scripts/qa/perf.cjs`, `main` → this version):**

  | Profile | Network | LCP | Image bytes |
  | --- | --- | --- | --- |
  | Phone 390×844 @3x | unthrottled | 76 → 76 ms | 577 → 147 KB |
  | Phone 390×844 @3x | 1.6 Mbps, 150 ms | 4.53 → 1.28 s | 538 → 116 KB |
  | Desktop 1440×900 | unthrottled | 92 → 68 ms | 577 → 133 KB |
  | Desktop 1440×900 | 1.6 Mbps, 150 ms | 3.58 → 1.26 s | 538 → 93 KB |

  CLS was 0 in every run.

These are lab numbers, not field measurements.

## Known limitations

- **Film content:** these issues are in the supplied media and are not hidden by the site.
  - Soie has a visible vertical wipe mid-film.
  - Encre shows ghosting on the wand during its mid-film transition.
  - Aure's bottle and Glace's tube cross the left copy column in early frames. Glace's scrim reaches further to compensate, and legibility was checked over sampled frames.
  - Glace's packaging accent is inconsistent between the film and the master still.
  - Soie's portrait film opens (frames 0–48) with a flat band across the foot of the frame. The pearl scrim largely absorbs it, but a faint edge remains visible above the overlay.
- **Browser coverage:** only Chromium was available for automated testing; WebKit is not installed in the test environment. Firefox, desktop Safari, iOS Safari and Android Chrome have not been tested. Phones were emulated (viewport, touch, device pixel ratio), not real devices. Real-device scrubbing smoothness, the `100lvh`/`100svh` toolbar behaviour and safe-area insets are therefore unverified. Safari's seek behaviour in particular should be checked on hardware.
- **Portrait film weight:** each `mobile-scrub.mp4` is 2.2–3.8 MB, and the active and adjacent films load after the page. On slow links the poster shows until the film is ready; Save-Data and 2G skip films entirely.
- **Landscape phones:** these keep the 16:9 film with a condensed copy column, as before. The header can sit over the subject on some frames.
- **Unused deployed files:** the original `desktop.mp4` and `mobile.mp4` masters and the `start.webp` and `poster.webp` stills are copied into the export (`public/` is published whole) but never requested at runtime.
- **Field Core Web Vitals:** the LCP < 2.5 s, CLS < 0.1 and smooth-scrolling targets are unmeasured on real devices and networks.

## Deployment

Production: https://rimon-devop.github.io/NOER-Beauty/

The site is a fully static Next.js export (`output: "export"`) deployed to GitHub Pages by `.github/workflows/deploy.yml`.

The workflow runs on every push to `main` and on manual dispatch. It:

1. Installs dependencies with `npm ci`.
2. Runs lint and type checking.
3. Builds the export.
4. Verifies the export: the desktop and portrait films, posters, masters and `_next` assets are present, every image URL in the page (including derivatives) exists, and no root-relative asset URLs remain.
5. Uploads `out/` as a Pages artifact and deploys it with the official Pages actions.

**One-time repository setting:** Settings → Pages → Build and deployment → **Source: GitHub Actions**. If the source is "Deploy from a branch", GitHub runs Jekyll on the raw repository and shows this README instead of the site.

### Base path

The site is a GitHub Pages *project* site, so it lives under `/NOER-Beauty`. This is case-sensitive and must match the repository name.

- `next.config.ts` sets `basePath` for production builds. Next.js applies it to `/_next` scripts, CSS and fonts.
- Public-folder URLs (`next/image` sources, `<video>` films fetched by the scroll engine, Open Graph images) do not get the base path automatically. They all go through `asset()` in `src/lib/paths.ts`.
- To deploy at a domain root instead, build with `NEXT_PUBLIC_BASE_PATH=""` and set `NEXT_PUBLIC_SITE_URL` to the new origin.
- `trailingSlash: true` emits directory-style `index.html` routes.
- `public/.nojekyll` keeps the `_next/` directory intact if the export is ever published from a branch.

## Credits and licences

- **Concept, art direction and development:** Noor Sikder Rimon, with AI-assisted development.
- **Imagery and films:** AI-generated for this concept.
- **Typefaces:** Cormorant Garamond (Christian Thalmann) and Manrope (Mikhail Sharanda), both under the SIL Open Font License 1.1.
- **Animation:** GSAP and ScrollTrigger, under the GreenSock "Standard" no-charge licence.
- **Framework:** Next.js and React, under the MIT licence.

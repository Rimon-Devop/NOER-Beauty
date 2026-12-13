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
| `npm run build` | Static export to `out/` under the `/NOER-Beauty` base path |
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
    gsap.ts            plugin registration, matchMedia queries, page-load gate
    navigation.ts      anchor navigation (smooth / cut / focus / history)
    paths.ts           asset() — prefixes public URLs with the deployment base path
    scrollLock.ts      reference-counted scroll lock for the menu and dialog
  components/
    Intro, IntroMotion            chapter 0 markup + client choreography
    CinematicChapter, ChapterFilm server-rendered copy + client film/pin engine
    Collection, CollectionGrid    chapter 5
    Header, SiteMenu, ProductDialog, Footer, AnchorLink, RevealGroup, ScrollManager
scripts/qa/run-qa.cjs             browser QA suite (Playwright)
scripts/serve-export.cjs          local static server for out/ under the base path
.github/workflows/deploy.yml      GitHub Pages build and deployment
```

- Server components by default. Animation lives in small client components that attach to server-rendered markup. Copy is never baked into media.
- Custom CSS only, with no UI framework. Fonts are Cormorant Garamond and Manrope via `next/font` (self-hosted at build time).
- There is no backend, analytics, secrets or paid services.

### Scroll engine

Each product chapter has a `100svh` stage pinned by GSAP ScrollTrigger.

- **Travel:** 200vh on desktop (a 300vh section footprint) and 150vh on narrow screens. A CSS `sticky` is never combined with the pin.
- **Smoothing:** a scrubbed timeline (`scrub: 0.35`) smooths wheel steps and drives a progress value from 0 to 1.
- **Frame mapping:** `VideoScrubber` maps progress to frame `round(p × (frames − 1))`. Progress 1 lands on *duration minus one frame*.
- **Seek scheduling:** only the latest target is kept. A new seek is issued only after `seeked`, so seeks never queue up. React state is never touched per frame.
- **Poster handoff:** the film's actual frame-0 poster stays visible until the first decoded frame has been presented (`requestVideoFrameCallback`, with a double-rAF fallback).
- **Film loading:** films are muted, `playsInline` and paused, and never autoplay. They are fetched whole into a Blob URL, so seeks are bound by decode time rather than range requests. Loading waits for window `load`, then only the active and adjacent chapters load.
- **Cleanup and refresh:** everything runs inside `gsap.matchMedia()` contexts with full cleanup. `ScrollTrigger.refresh()` runs after fonts and load. URL hashes are re-applied after pin spacing exists.
- **Reveals:** copy reveals once per visit using opacity and a small translation. Controls stay focusable before they reveal, and keyboard focus completes the reveal at once.
- **Lenis:** not used. Native scrolling met the brief, so smooth scrolling was not added.

### Reduced motion and fallbacks

- **Reduced motion:** `prefers-reduced-motion: reduce` disables pinning, scrubbing, parallax, the intro choreography and smooth scroll. Films are never requested, and each chapter is a static poster in normal document flow.
- **Without JavaScript:** the page renders in its final visual state. The boot script that enables the intro's pre-reveal state removes itself after four seconds if the motion layer never starts.
- **Failed film:** the poster remains, the video is hidden and the chapter stays fully usable.

## Media

`public/media/` holds the supplied production assets:

- 18 source WebP stills
- 4 original `desktop.mp4` films (1280×720, 24 fps, 192 frames, silent, fast-start)
- 4 `video-poster.webp` frames extracted from those films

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

Runtime asset use:

- `scrub.mp4` and `video-poster.webp`: the chapters.
- Masters: the intro, collection and dialog.
- `end.webp`: the dialog's ritual frame.
- `model-eyes-open.webp`: the menu portrait, loaded only when the menu opens.
- `model-master.webp`: the Open Graph image only.
- `start.webp` and `poster.webp`: not loaded at runtime. They are kept as references; `poster.webp` matches the films' frame 0.

## Quality assurance

Run the browser suite against a production server. It requires Playwright with Chromium on the machine; Playwright is deliberately not a project dependency.

```bash
npm run build && npm run preview
```

```bash
QA_URL=http://localhost:3100/NOER-Beauty/ node scripts/qa/run-qa.cjs
```

Screenshots and `qa-report.json` are written to `qa-output/`, which is git-ignored.

The suite covers:

- Frame accuracy at five points in every chapter
- Reverse scrub, fast direction changes and mouse-wheel scrub with seek latency
- Header state and the Soie light theme
- Dialogs, menu, focus restore, scroll lock, Escape, and keyboard tab order
- Navigation jumps from the menu, header and intro
- Resize mid-chapter
- Viewports at 360, 390, 768, 1440 and 1920 wide, plus 844×390 landscape
- Horizontal overflow
- Reduced motion, film failure (MP4 requests aborted), no JavaScript, and a simulated slow network
- Local LCP and CLS
- Every same-origin request: it must succeed and stay under the base path. All runtime media files are checked over HTTP.

### Latest results

All results come from headless Chromium in a Linux container (no GPU), against the static export served at `/NOER-Beauty/` by `npm run preview`.

- **Static checks:** `npm run lint`, `npm run typecheck` and `npm run build` all pass, including in a clean clone with `npm ci`.
- **Browser suite:** 86 of 86 checks passed.
- **Requests:** no failed or out-of-base-path requests.
- **In-page seek latency:** 24–27 ms median, 35–40 ms p95, 42 ms worst sample.
- **Lab Core Web Vitals:** LCP 60 ms unthrottled and 3.6 s under a simulated 1.6 Mbps / 150 ms network. CLS 0. See Known limitations for the slow-network figure.

These are lab numbers, not field measurements.

## Known limitations

- **Film content:** these issues are in the supplied media and are not hidden by the site.
  - Soie has a visible vertical wipe mid-film.
  - Encre shows ghosting on the wand during its mid-film transition.
  - Aure's bottle and Glace's tube cross the left copy column in early frames. Glace's scrim reaches further to compensate, and legibility was checked over sampled frames.
  - Glace's packaging accent is inconsistent between the film and the master still.
- **Browser coverage:** only Chromium was available for automated testing. Firefox, desktop Safari, iOS Safari and Android Chrome have not been tested, and real-device scrubbing smoothness is unmeasured. Safari's seek behaviour in particular should be checked on hardware.
- **Narrow screens:** these show the intact 16:9 film above the copy rather than a cropped full-bleed frame. Dedicated mobile films were not produced, by design.
- **Static image delivery:** GitHub Pages has no image optimisation server, so `next/image` is unoptimised and serves the original WebP files. The intro's four 1600×2000 masters total about 475 KB. That is why lab LCP on a simulated 1.6 Mbps link is 3.6 s (it was 0.66 s with Next's optimiser). Unthrottled LCP is 60 ms. Build-time resized variants would recover this but are not implemented.
- **Unused deployed files:** the original `desktop.mp4` masters and the `start.webp` and `poster.webp` stills are copied into the export (`public/` is published whole) but never requested at runtime.
- **Field Core Web Vitals:** the LCP < 2.5 s, CLS < 0.1 and smooth-scrolling targets are unmeasured on real devices and networks.

## Deployment

Production: https://rimon-devop.github.io/NOER-Beauty/

The site is a fully static Next.js export (`output: "export"`) deployed to GitHub Pages by `.github/workflows/deploy.yml`.

The workflow runs on every push to `main` and on manual dispatch. It:

1. Installs dependencies with `npm ci`.
2. Runs lint and type checking.
3. Builds the export.
4. Verifies the export: the films, posters, masters and `_next` assets are present, and no root-relative asset URLs remain.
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

/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * NOÉR browser QA. Requires Playwright with Chromium available on the machine
 * (it is intentionally not a project dependency) and a running server:
 *
 *   npm run build && npm run preview          # serves ./out at /NOER-Beauty/
 *   QA_URL=http://localhost:3100/NOER-Beauty/ node scripts/qa/run-qa.cjs
 *
 * Writes screenshots and qa-report.json to ./qa-output.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.QA_URL || "http://localhost:3100/NOER-Beauty/";
// Path every same-origin request must stay under (GitHub Pages project site).
const BASE_URL = new URL(BASE);
const BASE_PREFIX = BASE_URL.pathname.endsWith("/") ? BASE_URL.pathname : `${BASE_URL.pathname}/`;
const OUT = path.resolve(process.env.QA_OUT || "qa-output");
fs.mkdirSync(OUT, { recursive: true });

const report = { base: BASE, startedAt: new Date().toISOString(), checks: [], seek: {}, notes: [] };
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail !== undefined ? `  ${JSON.stringify(detail)}` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (arr, q) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(1);
};

async function newPage(browser, viewport, extra = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, ...extra });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  // Asset path audit: failed responses, and same-origin requests escaping the base path.
  const badRequests = [];
  const requested = new Set();
  page.on("request", (req) => {
    // blob: URLs are the films' in-memory object URLs (VideoScrubber), not network requests.
    if (req.url().startsWith("blob:")) return;
    const u = new URL(req.url());
    if (u.origin !== BASE_URL.origin) return;
    requested.add(u.pathname);
    if (!u.pathname.startsWith(BASE_PREFIX)) badRequests.push(`outside base path: ${u.pathname}`);
  });
  page.on("response", (res) => {
    if (res.url().startsWith("blob:")) return;
    const u = new URL(res.url());
    if (u.origin === BASE_URL.origin && res.status() >= 400) badRequests.push(`${res.status()}: ${u.pathname}`);
  });
  await page.addInitScript(() => {
    window.__noerSeekLog = [];
  });
  return { context, page, errors, badRequests, requested };
}

const sections = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main > section")].map((s) => {
      const r = s.getBoundingClientRect();
      return {
        id: s.id,
        top: Math.round(r.top + scrollY),
        height: Math.round(r.height),
        motion: s.dataset.motion || null,
        film: s.dataset.film || null,
        frame: s.dataset.frameIndex ? Number(s.dataset.frameIndex) : null,
      };
    }),
  );

const overflowX = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function scrollToProgress(page, id, progress, settle = 900) {
  await page.evaluate(
    ([sid, p]) => {
      const s = document.getElementById(sid);
      const r = s.getBoundingClientRect();
      const top = r.top + scrollY;
      window.scrollTo({ top: top + p * (r.height - innerHeight), behavior: "instant" });
    },
    [id, progress],
  );
  await sleep(settle);
}

async function waitFilm(page, id, timeout = 15000) {
  await page
    .waitForFunction((sid) => document.getElementById(sid)?.dataset.frame === "ready", id, { timeout })
    .catch(() => {});
}

async function desktopSuite(browser) {
  const { context, page, errors, badRequests, requested } = await newPage(browser, { width: 1440, height: 900 });
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(3200);
  await page.screenshot({ path: path.join(OUT, "desktop-1440-00-intro.png") });

  const h1 = await page.evaluate(() => {
    const el = document.querySelector("h1");
    const r = el.getBoundingClientRect();
    const lines = [...el.querySelectorAll("[data-intro-line]")].map((l) => {
      const lr = l.getBoundingClientRect();
      const pr = l.parentElement.getBoundingClientRect();
      return Math.abs(lr.top - pr.top) < 20;
    });
    return { count: document.querySelectorAll("h1").length, text: el.textContent, visible: r.height > 0, linesInPlace: lines };
  });
  check("Single H1 with intro headline, lines revealed", h1.count === 1 && h1.linesInPlace.every(Boolean), h1);

  const headingOrder = await page.evaluate(() =>
    [...document.querySelectorAll("h1,h2,h3")].map((h) => `${h.tagName}:${h.textContent.trim().slice(0, 28)}`),
  );
  report.notes.push({ headingOrder });

  let secs = await sections(page);
  report.layout = secs;
  check(
    "Desktop chapters pinned with ~200vh travel (section = 300vh)",
    secs.filter((s) => ["aure", "glace", "soie", "encre"].includes(s.id)).every((s) => Math.abs(s.height - 2700) < 4),
    secs.map((s) => `${s.id}:${s.height}`),
  );
  check(
    "Only the adjacent film loads at the intro",
    secs.find((s) => s.id === "aure").film !== "idle" &&
      ["glace", "soie", "encre"].every((id) => secs.find((s) => s.id === id).film === "idle"),
    secs.map((s) => `${s.id}:${s.film}`),
  );

  // Per-chapter frames at start, middle and end of the pin.
  for (const id of ["aure", "glace", "soie", "encre"]) {
    await scrollToProgress(page, id, 0, 200);
    await waitFilm(page, id);
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      await scrollToProgress(page, id, p, 1100);
      const frame = (await sections(page)).find((s) => s.id === id).frame;
      const expected = Math.round(p * 191);
      check(`${id} progress ${p} → frame ${expected}`, frame === expected, { frame });
      await page.screenshot({ path: path.join(OUT, `desktop-1440-${id}-${String(p * 100).padStart(3, "0")}.png`) });
    }
  }

  // Reverse scrub and fast direction changes on Glace.
  await scrollToProgress(page, "glace", 1, 1000);
  await page.evaluate(() => (window.__noerSeekLog.length = 0));
  for (let i = 50; i >= 0; i--) await scrollToProgress(page, "glace", i / 50, 30);
  await sleep(1200);
  let f = (await sections(page)).find((s) => s.id === "glace").frame;
  check("Glace reverse scrub lands on frame 0", f === 0, { frame: f });
  const rev = await page.evaluate(() => window.__noerSeekLog.map((e) => e.ms));
  report.seek.glaceReverse = { n: rev.length, median: pct(rev, 0.5), p95: pct(rev, 0.95), max: pct(rev, 1) };

  await page.evaluate(() => (window.__noerSeekLog.length = 0));
  const zigzag = [0.1, 0.8, 0.2, 0.95, 0.05, 0.6, 0.3, 0.9, 0.4, 0.55];
  for (const p of zigzag) await scrollToProgress(page, "glace", p, 60);
  await sleep(1400);
  f = (await sections(page)).find((s) => s.id === "glace").frame;
  check("Fast direction changes settle on the final target frame", f === Math.round(0.55 * 191), {
    frame: f,
    expected: Math.round(0.55 * 191),
  });
  const zz = await page.evaluate(() => window.__noerSeekLog.map((e) => e.ms));
  report.seek.glaceZigzag = { n: zz.length, median: pct(zz, 0.5), p95: pct(zz, 0.95), max: pct(zz, 1) };

  // Mouse-wheel scrub through Aure, forward then back, at a steady pace.
  await scrollToProgress(page, "aure", 0, 800);
  await page.evaluate(() => (window.__noerSeekLog.length = 0));
  await page.mouse.move(900, 450);
  const frameGaps = await page.evaluate(() => {
    window.__gaps = [];
    let last = performance.now();
    const tick = (t) => {
      window.__gaps.push(t - last);
      last = t;
      if (window.__gaps.length < 100000) window.__raf = requestAnimationFrame(tick);
    };
    window.__raf = requestAnimationFrame(tick);
    return true;
  });
  for (let i = 0; i < 45; i++) {
    await page.mouse.wheel(0, 120);
    await sleep(35);
  }
  for (let i = 0; i < 45; i++) {
    await page.mouse.wheel(0, -120);
    await sleep(35);
  }
  await sleep(1200);
  const gaps = await page.evaluate(() => {
    cancelAnimationFrame(window.__raf);
    return window.__gaps.slice(2);
  });
  const wheel = await page.evaluate(() => window.__noerSeekLog.filter((e) => e.src.includes("aure")).map((e) => e.ms));
  report.seek.aureWheel = { n: wheel.length, median: pct(wheel, 0.5), p95: pct(wheel, 0.95), max: pct(wheel, 1) };
  report.frames = {
    note: "requestAnimationFrame intervals during wheel scrub in headless Chromium (software rendering, no GPU); indicative only",
    samples: gaps.length,
    medianMs: pct(gaps, 0.5),
    p95Ms: pct(gaps, 0.95),
    over33ms: gaps.filter((g) => g > 33.4).length,
  };
  void frameGaps;

  // Header state on Soie (light theme).
  await scrollToProgress(page, "soie", 0.5, 900);
  const header = await page.evaluate(() => ({
    theme: document.querySelector(".site-header").dataset.theme,
    current: document.querySelector(".chapter-index [aria-current]")?.getAttribute("aria-label"),
  }));
  check("Header adapts to Soie light theme with aria-current", header.theme === "light" && /Soie/.test(header.current || ""), header);

  // Collection and footer.
  await page.evaluate(() => document.getElementById("collection").scrollIntoView({ behavior: "instant" }));
  await sleep(1400);
  await page.screenshot({ path: path.join(OUT, "desktop-1440-collection.png") });
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, "desktop-1440-footer.png") });

  // Explore the collection → focus on the product list.
  await page.evaluate(() => document.getElementById("collection").scrollIntoView({ behavior: "instant" }));
  await sleep(600);
  await page.getByRole("button", { name: "Explore the collection" }).click();
  await sleep(900);
  const focusList = await page.evaluate(() => document.activeElement?.id);
  check("'Explore the collection' moves focus to the product list", focusList === "collection-list", { focus: focusList });

  // Product dialog from a collection cell.
  await page.getByRole("button", { name: /Glace Cooling Concentrate, 50 mL, \$96/ }).click();
  await sleep(800);
  const dlg = await page.evaluate(() => {
    const d = document.querySelector(".product-dialog");
    return {
      open: d.open,
      title: d.querySelector("h2")?.textContent,
      locked: document.documentElement.classList.contains("is-scroll-locked"),
      focusInside: d.contains(document.activeElement),
    };
  });
  check("Product details open as modal with scroll lock and focus inside", dlg.open && dlg.locked && dlg.focusInside, dlg);
  await page.screenshot({ path: path.join(OUT, "desktop-1440-dialog-glace.png") });
  await page.getByRole("button", { name: /Next product/ }).click();
  await sleep(500);
  const nextTitle = await page.evaluate(() => document.querySelector(".product-dialog h2")?.textContent);
  check("Dialog pager moves to the next product", nextTitle === "Soie Silk Moisturizer", { nextTitle });
  await page.screenshot({ path: path.join(OUT, "desktop-1440-dialog-soie.png") });
  await page.keyboard.press("Escape");
  await sleep(600);
  const afterClose = await page.evaluate(() => ({
    open: document.querySelector(".product-dialog").open,
    locked: document.documentElement.classList.contains("is-scroll-locked"),
    focus: document.activeElement?.getAttribute("aria-label"),
  }));
  check(
    "Escape closes dialog, unlocks scroll, restores focus to trigger",
    !afterClose.open && !afterClose.locked && /Glace/.test(afterClose.focus || ""),
    afterClose,
  );

  // Discover from within a chapter.
  await scrollToProgress(page, "encre", 0.6, 1000);
  await page.getByRole("button", { name: "Discover Encre" }).click();
  await sleep(700);
  const encreDlg = await page.evaluate(() => document.querySelector(".product-dialog h2")?.textContent);
  check("Discover opens the matching product", encreDlg === "Encre Volume Mascara", { encreDlg });
  await page.screenshot({ path: path.join(OUT, "desktop-1440-dialog-encre.png") });
  await page.getByRole("button", { name: "Close product details" }).click();
  await sleep(500);

  // Menu: open, focus, Escape, focus restore.
  await page.getByRole("button", { name: "Menu" }).click();
  await sleep(700);
  const menu = await page.evaluate(() => ({
    open: document.getElementById("site-menu").open,
    locked: document.documentElement.classList.contains("is-scroll-locked"),
    focus: document.activeElement?.textContent?.trim(),
    expanded: document.querySelector(".site-header .menu-button").getAttribute("aria-expanded"),
  }));
  check("Menu opens as modal, locks scroll, focuses Close", menu.open && menu.locked && /Close/.test(menu.focus || ""), menu);
  await page.screenshot({ path: path.join(OUT, "desktop-1440-menu.png") });
  await page.keyboard.press("Escape");
  await sleep(600);
  const menuClosed = await page.evaluate(() => ({
    open: document.getElementById("site-menu").open,
    locked: document.documentElement.classList.contains("is-scroll-locked"),
    focus: document.activeElement?.classList.contains("menu-button"),
  }));
  check("Escape closes menu, unlocks scroll, returns focus to Menu", !menuClosed.open && !menuClosed.locked && menuClosed.focus, menuClosed);

  // Menu navigation jump (long distance → cut).
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await sleep(600);
  await page.getByRole("button", { name: "Menu" }).click();
  await sleep(600);
  await page.locator(".site-menu__link", { hasText: "Encre Volume Mascara" }).click();
  await sleep(1400);
  const jump = await page.evaluate(() => {
    const s = document.getElementById("encre");
    return {
      delta: Math.round(s.getBoundingClientRect().top),
      focus: document.activeElement?.id,
      hash: location.hash,
      cutting: document.documentElement.classList.contains("is-cutting"),
    };
  });
  check("Menu link jumps to chapter start, focuses it, updates hash", Math.abs(jump.delta) <= 2 && jump.focus === "encre" && jump.hash === "#encre" && !jump.cutting, jump);
  await waitFilm(page, "encre");
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, "desktop-1440-jump-encre.png") });

  // Header index link.
  await page.locator('.chapter-index a[href="#glace"]').click();
  await sleep(1400);
  const hjump = await page.evaluate(() => Math.round(document.getElementById("glace").getBoundingClientRect().top));
  check("Header chapter link navigates to chapter", Math.abs(hjump) <= 2, { delta: hjump });

  // Intro panel click.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await sleep(700);
  await page.locator('.intro__panel-link[href="#soie"]').click();
  await sleep(1500);
  const pjump = await page.evaluate(() => Math.round(document.getElementById("soie").getBoundingClientRect().top));
  check("Intro panel navigates to its chapter", Math.abs(pjump) <= 2, { delta: pjump });

  // Keyboard tab order from the top.
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(1500);
  const tabs = [];
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    tabs.push(
      await page.evaluate(() => {
        const a = document.activeElement;
        return (a.getAttribute("aria-label") || a.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
      }),
    );
  }
  report.notes.push({ tabOrder: tabs });
  check("Keyboard order starts with skip link, wordmark, chapter index, menu", /Skip/.test(tabs[0]) && /NOÉR/.test(tabs[1]) && /Menu/.test(tabs[7]), tabs);
  check("Tab continues from the intro into the first chapter's Discover control", tabs.includes("Discover Aure"), tabs.slice(12));
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, "desktop-1440-focus-visible.png") });

  // Resize mid-chapter.
  await scrollToProgress(page, "glace", 0.5, 300);
  await waitFilm(page, "glace");
  await sleep(800);
  await page.setViewportSize({ width: 1100, height: 760 });
  await sleep(1500);
  secs = await sections(page);
  const glace = secs.find((s) => s.id === "glace");
  const prog = await page.evaluate(() => {
    const s = document.getElementById("glace");
    const r = s.getBoundingClientRect();
    return Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
  });
  check("Resize mid-chapter keeps pin geometry and frame in sync", Math.abs(glace.height - 760 * 3) < 4 && Math.abs(glace.frame - Math.round(prog * 191)) <= 2, {
    height: glace.height,
    frame: glace.frame,
    expected: Math.round(prog * 191),
  });
  check("No horizontal overflow (desktop)", (await overflowX(page)) <= 0);
  check("No console errors (desktop suite)", errors.length === 0, errors.slice(0, 5));
  check("All same-origin requests succeed and stay under the base path (desktop suite)", badRequests.length === 0, badRequests.slice(0, 10));
  const reqList = [...requested];
  const needed = [
    ...["aure", "glace", "soie", "encre"].flatMap((s) => [`media/${s}/scrub.mp4`, `media/${s}/video-poster.webp`, `media/${s}/end.webp`]),
    ...["aure", "glace", "soie", "encre"].map((s) => `media/masters/${s}-master.webp`),
    "media/masters/model-eyes-open.webp",
  ];
  // Ritual frames load only when a dialog opens; this run opens Glace, Soie and Encre.
  const missing = needed.filter((n) => n !== "media/aure/end.webp" && !reqList.includes(`${BASE_PREFIX}${n}`));
  check("Films, posters, masters and opened ritual frames were requested under the base path", missing.length === 0, {
    missing,
    fonts: reqList.filter((r) => r.endsWith(".woff2")).length,
    css: reqList.filter((r) => r.endsWith(".css")).length,
    js: reqList.filter((r) => r.endsWith(".js")).length,
  });
  report.requested = reqList.sort();

  // Every runtime asset must be served from the export under the base path.
  const status = await page.evaluate(
    async ([prefix, files]) =>
      Promise.all(
        files.map(async (f) => {
          const r = await fetch(prefix + f, { method: "HEAD" });
          return [f, r.status, r.headers.get("content-type")];
        }),
      ),
    [BASE_PREFIX, [...needed, "media/masters/model-master.webp"]],
  );
  const notOk = status.filter(([, code]) => code !== 200);
  check("All 18 runtime media files are served under the base path", notOk.length === 0 && status.length === 18, {
    checked: status.length,
    notOk,
    types: [...new Set(status.map(([, , t]) => t))],
  });
  report.seek.allDesktop = await page.evaluate(() => window.__noerSeekLog.length);
  await context.close();
}

async function viewportSuite(browser, name, viewport, opts = {}) {
  const { context, page, errors, badRequests } = await newPage(browser, viewport, opts);
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(3000);
  await page.screenshot({ path: path.join(OUT, `${name}-00-intro.png`) });
  const intro = await page.evaluate(() => {
    const panels = [...document.querySelectorAll(".intro__panel-frame")].map((p) => p.getBoundingClientRect());
    const cue = document.querySelector(".intro__cue").getBoundingClientRect();
    const support = document.querySelector(".intro__support").getBoundingClientRect();
    const cueHidden = cue.height === 0;
    return { panelsFit: panels.every((r) => r.left >= 0 && r.right <= innerWidth), cueClear: cueHidden || cue.top >= support.bottom, cueHidden };
  });
  check(`${name}: intro panels fit and scroll cue clears copy`, intro.panelsFit && intro.cueClear, intro);

  for (const id of ["aure", "soie", "encre"]) {
    await scrollToProgress(page, id, 0, 200);
    await waitFilm(page, id);
    await scrollToProgress(page, id, 0.55, 1200);
    const fit = await page.evaluate((sid) => {
      const s = document.getElementById(sid);
      const stage = s.querySelector(".chapter__stage").getBoundingClientRect();
      const c = s.querySelector(".chapter__content");
      const btn = c.querySelector(".button").getBoundingClientRect();
      const title = c.querySelector("h2");
      return {
        buttonInside: btn.bottom <= stage.bottom + 1 && btn.top >= stage.top,
        titlePx: parseFloat(getComputedStyle(title).fontSize),
      };
    }, id);
    check(`${name}: ${id} copy fits inside pinned stage`, fit.buttonInside, fit);
    await page.screenshot({ path: path.join(OUT, `${name}-${id}-055.png`) });
  }
  await page.evaluate(() => document.getElementById("collection").scrollIntoView({ behavior: "instant" }));
  await sleep(1400);
  await page.screenshot({ path: path.join(OUT, `${name}-collection.png`) });
  await page.evaluate(() => document.getElementById("collection-list").scrollIntoView({ behavior: "instant" }));
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, `${name}-collection-grid.png`) });
  const ox = await overflowX(page);
  check(`${name}: no horizontal overflow`, ox <= 0, { overflow: ox });
  if (viewport.width < 900) {
    await page.getByRole("button", { name: /Aure Radiance Serum, 30 mL/ }).click();
    await sleep(800);
    await page.screenshot({ path: path.join(OUT, `${name}-dialog.png`) });
    await page.keyboard.press("Escape");
    await sleep(400);
    await page.getByRole("button", { name: "Menu" }).click();
    await sleep(700);
    await page.screenshot({ path: path.join(OUT, `${name}-menu.png`) });
    await page.keyboard.press("Escape");
  }
  check(`${name}: no console errors`, errors.length === 0, errors.slice(0, 5));
  check(`${name}: no failed or out-of-base-path requests`, badRequests.length === 0, badRequests.slice(0, 10));
  await context.close();
}

async function reducedMotionSuite(browser) {
  const { context, page, errors } = await newPage(browser, { width: 1440, height: 900 }, { reducedMotion: "reduce" });
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, "reduced-motion-intro.png") });
  const secs = await sections(page);
  const state = await page.evaluate(() => ({
    pinSpacers: document.querySelectorAll(".pin-spacer").length,
    videoSources: [...document.querySelectorAll("video")].filter((v) => v.currentSrc || v.getAttribute("src")).length,
    h1Visible: getComputedStyle(document.querySelector("[data-intro-line]")).transform,
  }));
  check(
    "Reduced motion: no pinning, no film loads, static posters in document flow",
    state.pinSpacers === 0 && state.videoSources === 0 && secs.filter((s) => s.motion === "static").length === 4 && secs.find((s) => s.id === "aure").height === 900,
    { ...state, heights: secs.map((s) => `${s.id}:${s.height}`) },
  );
  await page.evaluate(() => document.getElementById("glace").scrollIntoView({ behavior: "instant" }));
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, "reduced-motion-glace.png") });
  check("Reduced motion: no console errors", errors.length === 0, errors.slice(0, 5));
  await context.close();
}

async function mediaFailureSuite(browser) {
  const { context, page, errors } = await newPage(browser, { width: 1440, height: 900 });
  await page.route("**/*.mp4", (route) => route.abort("failed"));
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(1200);
  await scrollToProgress(page, "aure", 0.5, 2500);
  const s = (await sections(page)).find((x) => x.id === "aure");
  const poster = await page.evaluate(() => {
    const img = document.querySelector("#aure .chapter__poster");
    const v = document.querySelector("#aure .chapter__video");
    return { posterLoaded: img.complete && img.naturalWidth > 0, videoHidden: getComputedStyle(v).display === "none" };
  });
  check("Film failure: poster remains, chapter usable, error state set", s.film === "error" && poster.posterLoaded && poster.videoHidden, { film: s.film, ...poster });
  await page.screenshot({ path: path.join(OUT, "media-failure-aure.png") });
  const unexpected = errors.filter((e) => !/Failed to load resource|ERR_FAILED/.test(e));
  check("Film failure: no unexpected script errors", unexpected.length === 0, unexpected.slice(0, 5));
  await context.close();
}

async function noScriptSuite(browser) {
  const { context, page } = await newPage(browser, { width: 1440, height: 900 }, { javaScriptEnabled: false });
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(500);
  await page.screenshot({ path: path.join(OUT, "no-js-intro.png") });
  const vis = await page.evaluate(() => ({
    h1: document.querySelector("h1").getBoundingClientRect().height > 0,
    frames: getComputedStyle(document.querySelector(".intro__panel-frame")).opacity,
    chapters: document.querySelectorAll(".chapter").length,
  }));
  check("Without JavaScript: intro and chapters render in final state", vis.h1 && vis.frames === "1" && vis.chapters === 4, vis);
  await context.close();
}

async function slowNetworkSuite(browser) {
  const { context, page, errors } = await newPage(browser, { width: 1440, height: 900 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  // ~ "Fast 3G": 1.6 Mbps down, 150 ms RTT.
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load", timeout: 120000 });
  const loadMs = Date.now() - t0;
  const lcp = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let v = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) v = e.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => resolve(v), 1500);
      }),
  );
  await scrollToProgress(page, "aure", 0.4, 400);
  const early = (await sections(page)).find((s) => s.id === "aure");
  const posterShown = await page.evaluate(() => document.querySelector("#aure .chapter__poster").complete);
  await page.screenshot({ path: path.join(OUT, "slow-network-aure-early.png") });
  await waitFilm(page, "aure", 60000);
  const late = (await sections(page)).find((s) => s.id === "aure");
  report.slowNetwork = { loadMs, lcpMs: Math.round(lcp), earlyFilm: early.film, lateFilm: late.film, lateFrame: late.frame };
  check("Slow network: poster shown while film loads, film then scrubs", posterShown && late.film === "ready", report.slowNetwork);
  check("Slow network: no console errors", errors.length === 0, errors.slice(0, 5));
  await context.close();
}

async function cwvSuite(browser) {
  const { context, page } = await newPage(browser, { width: 1440, height: 900 });
  await page.goto(BASE, { waitUntil: "load" });
  const vitals = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let lcp = 0;
        let cls = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) lcp = e.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value;
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => resolve({ lcp: Math.round(lcp), cls: +cls.toFixed(4) }), 3500);
      }),
  );
  report.vitalsLocal = { ...vitals, note: "Local production server, unthrottled, headless Chromium. Not a field measurement." };
  console.log("vitals", vitals);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await desktopSuite(browser);
    await viewportSuite(browser, "w1920", { width: 1920, height: 1080 });
    await viewportSuite(browser, "w768", { width: 768, height: 1024 });
    await viewportSuite(browser, "w390", { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
    await viewportSuite(browser, "w360", { width: 360, height: 640 }, { isMobile: true, hasTouch: true });
    await viewportSuite(browser, "landscape844", { width: 844, height: 390 }, { isMobile: true, hasTouch: true });
    await reducedMotionSuite(browser);
    await mediaFailureSuite(browser);
    await noScriptSuite(browser);
    await slowNetworkSuite(browser);
    await cwvSuite(browser);
  } catch (e) {
    report.fatal = String(e && e.stack ? e.stack : e);
    console.error(e);
  } finally {
    await browser.close();
    report.finishedAt = new Date().toISOString();
    report.summary = {
      passed: report.checks.filter((c) => c.pass).length,
      failed: report.checks.filter((c) => !c.pass).length,
    };
    fs.writeFileSync(path.join(OUT, "qa-report.json"), JSON.stringify(report, null, 2));
    console.log("seek", JSON.stringify(report.seek));
    console.log("frames", JSON.stringify(report.frames));
    console.log("summary", JSON.stringify(report.summary));
  }
})();

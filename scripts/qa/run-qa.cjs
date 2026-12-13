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
const sharp = require("sharp");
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
  // Masters and ritual frames arrive as responsive derivatives (media/_r/...-<w>.webp).
  const wasRequested = (n) =>
    reqList.some((r) => r === `${BASE_PREFIX}${n}` || r.startsWith(`${BASE_PREFIX}media/_r/${n.slice(6).replace(/\.webp$/, "")}-`));
  const needed = [
    ...["aure", "glace", "soie", "encre"].flatMap((s) => [`media/${s}/scrub.mp4`, `media/${s}/video-poster.webp`, `media/${s}/end.webp`]),
    ...["aure", "glace", "soie", "encre"].map((s) => `media/masters/${s}-master.webp`),
    "media/masters/model-eyes-open.webp",
  ];
  // Ritual frames load only when a dialog opens; this run opens Glace, Soie and Encre.
  const missing = needed.filter((n) => n !== "media/aure/end.webp" && !wasRequested(n));
  check("Films, posters, masters and opened ritual frames were requested under the base path", missing.length === 0, {
    missing,
    fonts: reqList.filter((r) => r.endsWith(".woff2")).length,
    css: reqList.filter((r) => r.endsWith(".css")).length,
    js: reqList.filter((r) => r.endsWith(".js")).length,
  });
  report.requested = reqList.sort();
  const mobileOnDesktop = reqList.filter((r) => /mobile-(scrub|poster)/.test(r));
  check("Desktop never requests the portrait films or posters", mobileOnDesktop.length === 0, mobileOnDesktop);

  // Every runtime asset must be served from the export under the base path.
  const status = await page.evaluate(
    async ([prefix, files]) =>
      Promise.all(
        files.map(async (f) => {
          const r = await fetch(prefix + f, { method: "HEAD" });
          return [f, r.status, r.headers.get("content-type")];
        }),
      ),
    [
      BASE_PREFIX,
      [
        ...needed,
        "media/masters/model-master.webp",
        ...["aure", "glace", "soie", "encre"].flatMap((s) => [`media/${s}/mobile-scrub.mp4`, `media/${s}/mobile-poster.webp`]),
      ],
    ],
  );
  const notOk = status.filter(([, code]) => code !== 200);
  check("All 26 runtime media files are served under the base path", notOk.length === 0 && status.length === 26, {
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

/** Relative luminance of an sRGB triplet (WCAG 2.x). */
const luminance = ([r, g, b]) => {
  const c = [r, g, b].map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * Worst-case contrast of each overlay text element against the film and scrim
 * actually behind it: the text is hidden, the region behind each element is
 * captured, and the 98th-percentile least favourable background pixel is
 * compared with the element's computed text colour.
 */
async function overlayContrast(page, id) {
  const targets = await page.evaluate((sid) => {
    const s = document.getElementById(sid);
    const pick = (sel, large) => {
      const el = s.querySelector(sel);
      const r = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const t = range.getBoundingClientRect();
      const rgb = getComputedStyle(el).color.match(/[\d.]+/g).slice(0, 3).map(Number);
      return { sel, large, rgb, x: Math.max(0, t.left), y: Math.max(0, t.top), w: Math.min(t.width, innerWidth - t.left), h: t.height, boxTop: r.top };
    };
    return [
      pick(".chapter__eyebrow", false),
      pick(".chapter__title", true),
      pick(".chapter__tagline", true),
      pick(".spec dd", false),
      pick(".button__label, .chapter .button", false),
    ];
  }, id);
  // Hide the text only: the overlay's own scrim (::before) must stay in place.
  await page.addStyleTag({ content: ".chapter__content>*{visibility:hidden!important}" }).then((h) => h.evaluate((el) => (el.id = "qa-hide")));
  const out = [];
  for (const t of targets) {
    const clip = { x: Math.round(t.x), y: Math.round(t.y), width: Math.max(1, Math.round(t.w)), height: Math.max(1, Math.round(t.h)) };
    const buf = await page.screenshot({ clip });
    const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const ratios = [];
    for (let i = 0; i < data.length; i += info.channels) ratios.push(contrast(t.rgb, [data[i], data[i + 1], data[i + 2]]));
    ratios.sort((a, b) => a - b);
    const worst = ratios[Math.floor(ratios.length * 0.02)];
    out.push({ el: t.sel.split(",")[0], large: t.large, ratio: +worst.toFixed(2), need: t.large ? 3 : 4.5 });
  }
  await page.evaluate(() => document.getElementById("qa-hide")?.remove());
  return out;
}

/**
 * A finger drag of `distance` px (positive scrolls down), as raw touch events.
 * Headless Chromium ignores Input.synthesizeScrollGesture for touch, but
 * dispatched touch sequences scroll natively, including fling momentum.
 */
async function touchScroll(cdp, distance) {
  const steps = 12;
  const x = 160;
  const y0 = distance > 0 ? 640 : 200;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 - (distance * i) / steps }] });
    await sleep(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(120);
}

async function mobileSuite(browser, name, viewport, { deep = false } = {}) {
  const { context, page, errors, badRequests, requested } = await newPage(browser, viewport, { isMobile: true, hasTouch: true });
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, `${name}-00-intro.png`) });

  const head = await page.evaluate(() => {
    const h = document.querySelector(".site-header").getBoundingClientRect();
    const label = document.querySelector(".menu-button__label");
    const meta = document.querySelector('meta[name="viewport"]').content;
    return {
      headerH: Math.round(h.height),
      segments: document.querySelectorAll(".chapter-index__segment").length,
      menuLabelVisible: label.getBoundingClientRect().width > 2,
      viewportFitCover: /viewport-fit=cover/.test(meta),
    };
  });
  check(`${name}: slim 56px header, five progress segments, viewport-fit=cover`, head.headerH === 56 && head.segments === 5 && head.viewportFitCover, head);
  if (viewport.width < 375) check(`${name}: Menu label visually hidden, accessible name kept`, !head.menuLabelVisible && (await page.getByRole("button", { name: "Menu" }).count()) === 1, head);

  const secs = await sections(page);
  check(
    `${name}: portrait chapters pinned with 160vh travel (section = 260vh)`,
    secs.filter((s) => ["aure", "glace", "soie", "encre"].includes(s.id)).every((s) => Math.abs(s.height - viewport.height * 2.6) < 4),
    secs.map((s) => `${s.id}:${s.height}`),
  );

  const loaded = [];
  for (const id of ["aure", "glace", "soie", "encre"]) {
    await scrollToProgress(page, id, 0, 200);
    await waitFilm(page, id, 20000);
    for (const p of [0, 0.5, 1]) {
      await scrollToProgress(page, id, p, 1100);
      const st = await page.evaluate((sid) => {
        const s = document.getElementById(sid);
        const c = s.querySelector(".chapter__content").getBoundingClientRect();
        const b = s.querySelector(".chapter .button").getBoundingClientRect();
        const title = s.querySelector(".chapter__title");
        return {
          variant: s.dataset.filmVariant,
          frame: Number(s.dataset.frameIndex),
          poster: s.querySelector(".chapter__poster").currentSrc.split("/").pop(),
          copyHidden: getComputedStyle(s.querySelector(".chapter__copy")).display === "none",
          overlayTopPct: Math.round((c.top / innerHeight) * 100),
          overlayInside: c.bottom <= innerHeight && c.left >= 0 && c.right <= innerWidth,
          buttonH: Math.round(b.height),
          buttonInside: b.right <= innerWidth && b.bottom <= innerHeight,
          titlePx: parseFloat(getComputedStyle(title).fontSize),
          videos: [...document.querySelectorAll("video")].filter((v) => v.getAttribute("src")).length,
        };
      }, id);
      loaded.push(st.videos);
      const expected = Math.round(p * 191);
      check(`${name}: ${id} p${p} portrait film frame ${expected}, overlay intact`, st.variant === "portrait" && st.frame === expected && st.poster === "mobile-poster.webp" && st.copyHidden && st.overlayInside && st.buttonInside && st.buttonH >= 44 && st.titlePx >= 32 && st.titlePx <= 48, st);
      const tag = String(p * 100).padStart(3, "0");
      await page.screenshot({ path: path.join(OUT, `${name}-${id}-${tag}.png`) });
      if (deep || p === 0.5) {
        const c = await overlayContrast(page, id);
        report.contrast = report.contrast || {};
        report.contrast[`${name}-${id}-${tag}`] = c;
        const failing = c.filter((x) => x.ratio < x.need);
        check(`${name}: ${id} p${p} overlay text contrast (98% of background)`, failing.length === 0, c.map((x) => `${x.el}:${x.ratio}`));
      }
    }
  }
  check(`${name}: at most three films resident (active + adjacent)`, Math.max(...loaded) <= 3, { maxResident: Math.max(...loaded) });

  const reqList = [...requested];
  const desktopFilms = reqList.filter((r) => /\/(scrub\.mp4|video-poster\.webp)$/.test(r));
  const mobileFilms = reqList.filter((r) => r.endsWith("/mobile-scrub.mp4"));
  check(`${name}: only portrait films and posters requested (no desktop media)`, desktopFilms.length === 0 && mobileFilms.length === 4, { desktopFilms, mobileFilms: mobileFilms.length });

  if (deep) {
    const cdp = await context.newCDPSession(page);
    // Touch-gesture scrub through Aure: forward, then back to the start.
    await scrollToProgress(page, "aure", 0, 300);
    await waitFilm(page, "aure", 20000);
    await page.evaluate(() => (window.__noerSeekLog.length = 0));
    const travel = viewport.height * 1.6;
    for (let i = 0; i < 5; i++) await touchScroll(cdp, Math.min(travel / 6, viewport.height * 0.5));
    await sleep(1200);
    const fwd = (await sections(page)).find((s) => s.id === "aure");
    const fwdProg = await page.evaluate(() => {
      const r = document.getElementById("aure").getBoundingClientRect();
      return Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
    });
    check(`${name}: touch scrub forward follows the gesture`, Math.abs(fwd.frame - Math.round(fwdProg * 191)) <= 2 && fwd.frame > 60, { frame: fwd.frame, progress: +fwdProg.toFixed(3) });
    for (let i = 0; i < 14; i++) await touchScroll(cdp, -Math.min(travel / 6, viewport.height * 0.5));
    await sleep(1200);
    const back = (await sections(page)).find((s) => s.id === "aure");
    check(`${name}: touch scrub reverse returns to frame 0`, back.frame === 0, { frame: back.frame });
    const tseek = await page.evaluate(() => window.__noerSeekLog.filter((e) => e.src.includes("mobile-scrub")).map((e) => e.ms));
    report.seek[`${name}-touch`] = { n: tseek.length, median: pct(tseek, 0.5), p95: pct(tseek, 0.95), max: pct(tseek, 1) };

    // Rapid, erratic jumps settle on the last target.
    await page.evaluate(() => (window.__noerSeekLog.length = 0));
    for (const p of [0.9, 0.1, 0.7, 0.05, 1, 0.2, 0.85, 0.4, 0.95, 0.3]) await scrollToProgress(page, "aure", p, 40);
    await sleep(1400);
    const rapid = (await sections(page)).find((s) => s.id === "aure");
    check(`${name}: rapid direction changes settle on the final frame`, rapid.frame === Math.round(0.3 * 191), { frame: rapid.frame, expected: Math.round(0.3 * 191) });
    const rseek = await page.evaluate(() => window.__noerSeekLog.map((e) => e.ms));
    report.seek[`${name}-rapid`] = { n: rseek.length, median: pct(rseek, 0.5), p95: pct(rseek, 0.95), max: pct(rseek, 1) };

    // Discover dialog carries the long description.
    await scrollToProgress(page, "glace", 0.5, 900);
    await page.getByRole("button", { name: "Discover Glace" }).click();
    await sleep(800);
    const dlg = await page.evaluate(() => {
      const d = document.querySelector("dialog[open]");
      const lock = document.documentElement.classList.contains("is-scroll-locked");
      const r = d.getBoundingClientRect();
      return { open: !!d, lock, text: /Cooling|stillness/i.test(d.textContent), fits: r.left >= 0 && r.right <= innerWidth };
    });
    await page.screenshot({ path: path.join(OUT, `${name}-dialog-glace.png`) });
    await page.keyboard.press("Escape");
    await sleep(500);
    const focusBack = await page.evaluate(() => document.activeElement?.textContent?.trim());
    check(`${name}: Discover opens details with copy, locks scroll, focus returns`, dlg.open && dlg.lock && dlg.text && dlg.fits && /Discover Glace/.test(focusBack || ""), { ...dlg, focusBack });

    // Menu navigation on a phone.
    await page.getByRole("button", { name: "Menu" }).click();
    await sleep(700);
    await page.screenshot({ path: path.join(OUT, `${name}-menu.png`) });
    await page.locator(".site-menu__link", { hasText: "Soie Silk Moisturizer" }).click();
    await sleep(1500);
    const nav = await page.evaluate(() => ({ delta: Math.round(document.getElementById("soie").getBoundingClientRect().top), theme: document.querySelector(".site-header").dataset.theme }));
    check(`${name}: menu jumps to Soie; header switches to light`, Math.abs(nav.delta) <= 2 && nav.theme === "light", nav);

    // Orientation change mid-chapter: portrait → landscape → portrait.
    await scrollToProgress(page, "soie", 0.5, 200);
    await waitFilm(page, "soie", 20000);
    const before = [...requested].length;
    await page.setViewportSize({ width: viewport.height, height: viewport.width });
    await sleep(2500);
    await waitFilm(page, "soie", 20000);
    const land = await page.evaluate(() => {
      const s = document.getElementById("soie");
      const r = s.getBoundingClientRect();
      const progress = +Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))).toFixed(3);
      return { variant: s.dataset.filmVariant, film: s.dataset.film, frame: Number(s.dataset.frameIndex), progress, poster: s.querySelector(".chapter__poster").currentSrc.split("/").pop() };
    });
    await page.screenshot({ path: path.join(OUT, `${name}-landscape-soie.png`) });
    await page.setViewportSize(viewport);
    await sleep(2500);
    await waitFilm(page, "soie", 20000);
    const port = await page.evaluate(() => {
      const s = document.getElementById("soie");
      const r = s.getBoundingClientRect();
      const prog = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
      return { variant: s.dataset.filmVariant, film: s.dataset.film, frame: Number(s.dataset.frameIndex), progress: +prog.toFixed(3), expected: Math.round(prog * 191), height: Math.round(r.height) };
    });
    check(
      `${name}: rotation keeps the reader mid-Soie, swaps film variant, frame in sync`,
      land.variant === "landscape" && land.film === "ready" && land.poster === "video-poster.webp" && Math.abs(land.progress - 0.5) < 0.04 &&
        port.variant === "portrait" && port.film === "ready" && Math.abs(port.progress - 0.5) < 0.04 && Math.abs(port.frame - port.expected) <= 2 && Math.abs(port.height - viewport.height * 2.6) < 4,
      { land, port },
    );
    report.notes.push({ orientationRequests: [...requested].slice(before) });
    await page.screenshot({ path: path.join(OUT, `${name}-soie-after-rotate.png`) });
  }

  check(`${name}: no horizontal overflow`, (await overflowX(page)) <= 0);
  check(`${name}: no console errors`, errors.length === 0, errors.slice(0, 5));
  check(`${name}: no failed or out-of-base-path requests`, badRequests.length === 0, badRequests.slice(0, 10));
  await context.close();
}

async function mobileReducedSuite(browser) {
  const { context, page, errors, requested } = await newPage(browser, { width: 390, height: 844 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(1500);
  await page.evaluate(() => document.getElementById("glace").scrollIntoView({ behavior: "instant" }));
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, "mobile-reduced-glace.png") });
  const st = await page.evaluate(() => ({
    pinSpacers: document.querySelectorAll(".pin-spacer").length,
    heights: [...document.querySelectorAll(".chapter")].map((s) => Math.round(s.getBoundingClientRect().height)),
    posters: [...document.querySelectorAll(".chapter__poster")].map((i) => i.currentSrc.split("/").pop()),
  }));
  const mp4 = [...requested].filter((r) => r.endsWith(".mp4"));
  check("Mobile reduced motion: static portrait posters in document flow, no films", st.pinSpacers === 0 && mp4.length === 0 && st.heights.every((h) => h === 844) && st.posters.every((p) => p === "mobile-poster.webp"), { ...st, mp4 });
  check("Mobile reduced motion: no console errors", errors.length === 0, errors.slice(0, 5));
  await context.close();
}

async function saveDataSuite(browser) {
  const { context, page, errors, requested } = await newPage(browser, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { configurable: true, get: () => ({ saveData: true, effectiveType: "3g" }) });
  });
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(1200);
  await scrollToProgress(page, "aure", 0.5, 1500);
  const st = await page.evaluate(() => ({
    motion: [...document.querySelectorAll(".chapter")].map((s) => s.dataset.motion || null),
    poster: document.querySelector("#aure .chapter__poster").currentSrc.split("/").pop(),
  }));
  const mp4 = [...requested].filter((r) => r.endsWith(".mp4"));
  check("Save-Data: films skipped, portrait posters shown, chapters static", mp4.length === 0 && st.motion.every((m) => m === "static") && st.poster === "mobile-poster.webp", { ...st, mp4 });
  check("Save-Data: no console errors", errors.length === 0, errors.slice(0, 5));
  await context.close();
}

async function mobileSlowSuite(browser) {
  const { context, page, errors, requested } = await newPage(browser, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "load", timeout: 120000 });
  const loadMs = Date.now() - t0;
  const lcp = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let v = 0;
        let el = "";
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) {
            v = e.startTime;
            el = e.element ? e.element.className || e.element.tagName : e.url;
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => resolve({ v, el }), 1500);
      }),
  );
  const bytes = await page.evaluate(() => performance.getEntriesByType("resource").reduce((n, e) => n + (e.transferSize || 0), 0));
  await scrollToProgress(page, "aure", 0.4, 400);
  const early = (await sections(page)).find((s) => s.id === "aure");
  const posterShown = await page.evaluate(() => {
    const i = document.querySelector("#aure .chapter__poster");
    return i.complete && i.naturalWidth > 0;
  });
  await page.screenshot({ path: path.join(OUT, "mobile-slow-aure-early.png") });
  await waitFilm(page, "aure", 90000);
  const late = (await sections(page)).find((s) => s.id === "aure");
  report.mobileSlowNetwork = { loadMs, lcpMs: Math.round(lcp.v), lcpElement: lcp.el, initialTransferKB: Math.round(bytes / 1024), earlyFilm: early.film, lateFilm: late.film, lateFrame: late.frame, filmsRequested: [...requested].filter((r) => r.endsWith(".mp4")) };
  check("Mobile slow network: poster first, then the portrait film scrubs", posterShown && late.film === "ready", report.mobileSlowNetwork);
  check("Mobile slow network: no console errors", errors.length === 0, errors.slice(0, 5));
  await context.close();
}

async function mobileFailureSuite(browser) {
  const { context, page, errors } = await newPage(browser, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.route("**/*.mp4", (route) => route.abort("failed"));
  await page.goto(BASE, { waitUntil: "load" });
  await sleep(1000);
  await scrollToProgress(page, "encre", 0.5, 2500);
  const st = await page.evaluate(() => {
    const s = document.getElementById("encre");
    const i = s.querySelector(".chapter__poster");
    return { film: s.dataset.film, poster: i.currentSrc.split("/").pop(), loaded: i.complete && i.naturalWidth > 0, videoHidden: getComputedStyle(s.querySelector("video")).display === "none" };
  });
  await page.screenshot({ path: path.join(OUT, "mobile-media-failure-encre.png") });
  check("Mobile film failure: portrait poster stays, overlay usable", st.film === "error" && st.loaded && st.poster === "mobile-poster.webp" && st.videoHidden, st);
  const unexpected = errors.filter((e) => !/Failed to load resource|ERR_FAILED/.test(e));
  check("Mobile film failure: no unexpected script errors", unexpected.length === 0, unexpected.slice(0, 5));
  await context.close();
}

async function mobileVitalsSuite(browser) {
  const { context, page } = await newPage(browser, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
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
  const imgs = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((e) => /\.webp$/.test(e.name))
      .map((e) => ({ file: e.name.split("/NOER-Beauty/")[1], kb: Math.round(e.encodedBodySize / 1024) })),
  );
  report.vitalsMobileLocal = { ...vitals, images: imgs, note: "390×844 emulation, local server, unthrottled headless Chromium. Not a field measurement." };
  console.log("mobile vitals", vitals);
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
  // QA_ONLY=mobile runs the phone suites alone (quicker iteration).
  const mobileOnly = process.env.QA_ONLY === "mobile";
  try {
    if (mobileOnly) {
      await mobileSuite(browser, "m390", { width: 390, height: 844 }, { deep: true });
      await mobileSuite(browser, "m320", { width: 320, height: 568 }, { deep: true });
      await mobileSuite(browser, "m360", { width: 360, height: 640 });
      await mobileSuite(browser, "m430", { width: 430, height: 932 });
      await mobileSuite(browser, "m375", { width: 375, height: 667 });
      return;
    }
    await desktopSuite(browser);
    await viewportSuite(browser, "w1920", { width: 1920, height: 1080 });
    await viewportSuite(browser, "w768", { width: 768, height: 1024 });
    await mobileSuite(browser, "m390", { width: 390, height: 844 }, { deep: true });
    await mobileSuite(browser, "m320", { width: 320, height: 568 }, { deep: true });
    await mobileSuite(browser, "m360", { width: 360, height: 640 });
    await mobileSuite(browser, "m430", { width: 430, height: 932 });
    await mobileSuite(browser, "m375", { width: 375, height: 667 });
    await viewportSuite(browser, "landscape844", { width: 844, height: 390 }, { isMobile: true, hasTouch: true });
    await reducedMotionSuite(browser);
    await mediaFailureSuite(browser);
    await noScriptSuite(browser);
    await slowNetworkSuite(browser);
    await cwvSuite(browser);
    await mobileReducedSuite(browser);
    await saveDataSuite(browser);
    await mobileSlowSuite(browser);
    await mobileFailureSuite(browser);
    await mobileVitalsSuite(browser);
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

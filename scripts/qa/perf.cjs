/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Load-performance snapshot of a running export, for before/after comparison.
 *
 *   node scripts/qa/perf.cjs <url> [label]
 *
 * For a phone (390×844, DPR 3) and a desktop (1440×900, DPR 1) profile, each
 * unthrottled and on emulated Fast 3G (1.6 Mbps, 150 ms RTT): LCP, CLS, bytes
 * transferred until the page settles (by type), and the films requested.
 * Headless Chromium on a local server: indicative lab numbers, not field data.
 */
const { chromium } = require("playwright");

const url = process.argv[2] || "http://localhost:3100/NOER-Beauty/";
const label = process.argv[3] || url;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PROFILES = [
  { name: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  { name: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
];

async function run(browser, profile, throttle) {
  const { name, ...ctx } = profile;
  const context = await browser.newContext(ctx);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (throttle) {
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  }
  const reqs = new Map();
  cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, { url: e.response.url, type: e.type, bytes: 0 }));
  cdp.on("Network.loadingFinished", (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.bytes = e.encodedDataLength;
  });
  await page.goto(url, { waitUntil: "load", timeout: 180000 });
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
        setTimeout(() => resolve({ lcp: Math.round(lcp), cls: +cls.toFixed(4) }), 3000);
      }),
  );
  await sleep(throttle ? 4000 : 1500);
  const all = [...reqs.values()].filter((r) => !r.url.startsWith("data:"));
  const kb = (f) => Math.round(all.filter(f).reduce((n, r) => n + r.bytes, 0) / 1024);
  const out = {
    profile: name,
    network: throttle ? "fast-3g" : "unthrottled",
    lcpMs: vitals.lcp,
    cls: vitals.cls,
    totalKB: kb(() => true),
    imagesKB: kb((r) => /\.(webp|png|jpe?g|avif)(\?|$)/.test(r.url)),
    filmsKB: kb((r) => /\.mp4(\?|$)/.test(r.url)),
    scriptKB: kb((r) => /\.js(\?|$)/.test(r.url)),
    films: all.filter((r) => /\.mp4/.test(r.url)).map((r) => r.url.split("/media/")[1]),
  };
  await context.close();
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const rows = [];
  for (const p of PROFILES) for (const t of [false, true]) rows.push(await run(browser, p, t));
  await browser.close();
  console.log(JSON.stringify({ label, rows }, null, 1));
})();

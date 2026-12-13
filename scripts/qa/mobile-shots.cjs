/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Mobile capture: each portrait chapter at progress 0 / 0.5 / 1, plus intro,
 * header, dialog, menu and collection, at the given phone sizes.
 *
 *   node scripts/qa/mobile-shots.cjs <dir> [width x height ...]
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.QA_URL || "http://localhost:3100/NOER-Beauty/";
const SCALE = Number(process.env.QA_SCALE || 2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const sizes = (process.argv.slice(3).length ? process.argv.slice(3) : ["390x844"]).map((s) => {
  const [width, height] = s.split("x").map(Number);
  return { width, height };
});

async function toProgress(page, id, p) {
  await page.evaluate(
    ([sid, pr]) => {
      const s = document.getElementById(sid);
      const r = s.getBoundingClientRect();
      window.scrollTo({ top: r.top + scrollY + pr * (r.height - innerHeight), behavior: "instant" });
    },
    [id, p],
  );
}

(async () => {
  const dir = path.resolve(process.argv[2] || "qa-output/mobile");
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  for (const vp of sizes) {
    const context = await browser.newContext({
      viewport: vp,
      deviceScaleFactor: SCALE,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const tag = `${vp.width}x${vp.height}`;
    const shot = (name) => page.screenshot({ path: path.join(dir, `${tag}-${name}.png`) });
    await page.goto(BASE, { waitUntil: "load" });
    await sleep(3000);
    await shot("00-intro");
    for (const id of ["aure", "glace", "soie", "encre"]) {
      await toProgress(page, id, 0);
      await page
        .waitForFunction((sid) => document.getElementById(sid)?.dataset.frame === "ready", id, { timeout: 20000 })
        .catch(() => console.warn(`${tag} ${id}: frame not ready`));
      for (const p of [0, 0.5, 1]) {
        await toProgress(page, id, p);
        await sleep(1200);
        await shot(`${id}-${String(p * 100).padStart(3, "0")}`);
      }
    }
    await toProgress(page, "aure", 0.5);
    await sleep(800);
    await page.getByRole("button", { name: "Discover Aure" }).click();
    await sleep(900);
    await shot("dialog-aure");
    await page.keyboard.press("Escape");
    await sleep(400);
    await page.getByRole("button", { name: "Menu" }).click();
    await sleep(900);
    await shot("menu");
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.getElementById("collection").scrollIntoView({ behavior: "instant" }));
    await sleep(1500);
    await shot("collection");
    await context.close();
  }
  await browser.close();
  console.log(`captured to ${dir}`);
})();

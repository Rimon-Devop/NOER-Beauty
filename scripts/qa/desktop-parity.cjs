/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Desktop visual-regression check.
 *
 *   capture:  node scripts/qa/desktop-parity.cjs capture <dir>
 *   compare:  node scripts/qa/desktop-parity.cjs compare <beforeDir> <afterDir> <diffDir>
 *
 * Capture takes the same fixed set of desktop states (1440×900 and 1920×1080)
 * from a running export (QA_URL, default http://localhost:3100/NOER-Beauty/).
 * Compare uses ImageMagick `compare` with a small fuzz factor and reports the
 * share of differing pixels per state, writing diff images to <diffDir>.
 */
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const BASE = process.env.QA_URL || "http://localhost:3100/NOER-Beauty/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "1920", width: 1920, height: 1080 },
];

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

async function capture(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "load" });
    await sleep(3500);
    const shot = (name) => page.screenshot({ path: path.join(dir, `${vp.name}-${name}.png`) });
    await shot("00-intro");
    for (const id of ["aure", "glace", "soie", "encre"]) {
      await toProgress(page, id, 0);
      await page
        .waitForFunction((sid) => document.getElementById(sid)?.dataset.frame === "ready", id, { timeout: 20000 })
        .catch(() => {});
      for (const p of [0, 0.5, 1]) {
        await toProgress(page, id, p);
        await sleep(1300);
        await shot(`${id}-${String(p * 100).padStart(3, "0")}`);
      }
    }
    await page.evaluate(() => document.getElementById("collection").scrollIntoView({ behavior: "instant" }));
    await sleep(1600);
    await shot("collection");
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await sleep(1000);
    await shot("footer");
    await page.evaluate(() => document.getElementById("collection").scrollIntoView({ behavior: "instant" }));
    await sleep(600);
    await page.getByRole("button", { name: /Aure Radiance Serum, 30 mL/ }).click();
    await sleep(1000);
    await shot("dialog-aure");
    await page.keyboard.press("Escape");
    await sleep(500);
    await page.getByRole("button", { name: "Menu" }).click();
    await sleep(1000);
    await shot("menu");
    await context.close();
  }
  await browser.close();
  console.log(`captured to ${dir}`);
}

function compare(before, after, diffDir) {
  fs.mkdirSync(diffDir, { recursive: true });
  const rows = [];
  for (const file of fs.readdirSync(before).filter((f) => f.endsWith(".png")).sort()) {
    const a = path.join(before, file);
    const b = path.join(after, file);
    if (!fs.existsSync(b)) {
      rows.push({ file, error: "missing after" });
      continue;
    }
    let out = "";
    try {
      execFileSync("compare", ["-metric", "AE", "-fuzz", "6%", a, b, path.join(diffDir, file)], { stdio: "pipe" });
      out = "0";
    } catch (e) {
      out = String(e.stderr || e.stdout || "").trim();
    }
    const differing = parseFloat(out.split(" ")[0]);
    const dims = execFileSync("identify", ["-format", "%w %h", a]).toString().split(" ").map(Number);
    rows.push({ file, differingPixels: differing, percent: +((differing / (dims[0] * dims[1])) * 100).toFixed(3) });
  }
  fs.writeFileSync(path.join(diffDir, "parity.json"), JSON.stringify(rows, null, 2));
  for (const r of rows) console.log(r.error ? `${r.file}: ${r.error}` : `${r.file.padEnd(28)} ${String(r.percent).padStart(7)}%`);
}

const [, , mode, ...args] = process.argv;
if (mode === "capture") capture(path.resolve(args[0] || "qa-output/parity/before"));
else if (mode === "compare") compare(...args.map((a) => path.resolve(a)));
else console.error("usage: desktop-parity.cjs capture <dir> | compare <before> <after> <diff>");

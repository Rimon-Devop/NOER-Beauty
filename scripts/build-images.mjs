/**
 * Generates the responsive WebP derivatives listed in
 * src/lib/image-derivatives.json into public/media/_r (git-ignored).
 * Runs before dev and build; files that are already newer than their source
 * are skipped. Downscale only: no derivative is wider than its source.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(root, "src/lib/image-derivatives.json"), "utf8"));
const pub = path.join(root, "public");

let made = 0;
let kept = 0;
for (const [src, sourceWidth] of Object.entries(config.sources)) {
  const input = path.join(pub, src);
  const stat = fs.statSync(input);
  const actual = (await sharp(input).metadata()).width;
  if (actual !== sourceWidth) throw new Error(`${src}: expected width ${sourceWidth}, found ${actual}`);
  for (const width of config.widths) {
    if (width >= sourceWidth) continue;
    const rel = `${config.outDir}${src.slice("/media".length).replace(/\.webp$/, "")}-${width}.webp`;
    const output = path.join(pub, rel);
    if (fs.existsSync(output) && fs.statSync(output).mtimeMs >= stat.mtimeMs) {
      kept++;
      continue;
    }
    fs.mkdirSync(path.dirname(output), { recursive: true });
    await sharp(input).resize({ width, kernel: "lanczos3" }).webp({ quality: 82, effort: 5, smartSubsample: true }).toFile(output);
    made++;
  }
}
console.log(`image derivatives: ${made} written, ${kept} up to date`);

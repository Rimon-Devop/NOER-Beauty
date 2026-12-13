/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Serve the static export (./out) the way GitHub Pages does: under the
 * repository base path, with directory index.html resolution, the custom
 * 404.html, byte-range support for video, and a 404 for anything outside the
 * base path (so root-relative asset bugs surface locally).
 *
 *   npm run build && npm run preview
 *   open http://localhost:3100/NOER-Beauty/
 *
 * Env: PORT (default 3100), BASE_PATH (default /NOER-Beauty), OUT_DIR (default out).
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 3100);
const BASE = (process.env.BASE_PATH ?? "/NOER-Beauty").replace(/\/$/, "");
const ROOT = path.resolve(process.env.OUT_DIR || "out");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

if (!fs.existsSync(path.join(ROOT, "index.html"))) {
  console.error(`No export found at ${ROOT}/index.html. Run "npm run build" first.`);
  process.exit(1);
}

function send404(res) {
  const page = path.join(ROOT, "404.html");
  res.statusCode = 404;
  res.setHeader("Content-Type", TYPES[".html"]);
  if (fs.existsSync(page)) fs.createReadStream(page).pipe(res);
  else res.end("Not found");
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    let pathname = decodeURIComponent(url.pathname);

    if (BASE && pathname === BASE) {
      res.writeHead(301, { Location: `${BASE}/` });
      return res.end();
    }
    if (BASE && !pathname.startsWith(`${BASE}/`)) return send404(res);
    pathname = pathname.slice(BASE.length) || "/";

    let file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT)) return send404(res);
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) return send404(res);

    const stat = fs.statSync(file);
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    res.setHeader("Content-Type", type);
    res.setHeader("Accept-Ranges", "bytes");

    const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    if (range) {
      const start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
      const end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
      if (start >= stat.size || end >= stat.size || start > end) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
        return res.end();
      }
      res.writeHead(206, { "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.setHeader("Content-Length", stat.size);
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, () => console.log(`Serving ${ROOT} at http://localhost:${PORT}${BASE}/`));

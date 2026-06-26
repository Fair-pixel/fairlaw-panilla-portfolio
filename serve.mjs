import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

// Tiny static server for the portfolio. Serves this folder (where this file
// lives) on PORT. Used by the Playwright config's webServer and for local dev.
const port = process.env.PORT ? Number(process.env.PORT) : 5599;
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};
createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/" || p === "") p = "/index.html";
    const ext = p.slice(p.lastIndexOf("."));
    const buf = await readFile(new URL("." + p, import.meta.url));
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    res.end(buf);
  } catch (e) {
    res.writeHead(404);
    res.end(String(e));
  }
}).listen(port, () => console.log("portfolio on http://localhost:" + port));

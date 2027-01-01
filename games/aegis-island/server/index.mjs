import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { attachHub } from "./hub.mjs";
import { WS_PATH } from "./protocol.mjs";

const ROOT = path.resolve(import.meta.dirname, "../dist");
const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number(process.env.PORT ?? 5190);
const TYPES = /** @type {Record<string, string>} */ ({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".wasm": "application/wasm",
  ".ktx2": "image/ktx2",
});

/** Serves the production build and the multiplayer hub on one origin. */
const server = http.createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405).end();
    return;
  }
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/play") {
      res.writeHead(301, { location: `/play/${url.search}` }).end();
      return;
    }
    let file = path.resolve(ROOT, `.${decodeURIComponent(url.pathname)}`);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) throw new Error("outside root");
    if (file === ROOT || url.pathname.endsWith("/")) file = path.join(file, "index.html");
    const info = await stat(file);
    if (!info.isFile()) throw new Error("not a file");
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
      "content-length": info.size,
      "cache-control": file.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  }
});
attachHub(server);
server.on("upgrade", (req, socket) => {
  if ((req.url ?? "").split("?")[0] !== WS_PATH) socket.destroy();
});
server.listen(PORT, HOST, () => console.log(`Isle of Aegis on http://${HOST}:${PORT}`));

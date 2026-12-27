import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { gameShowcasePages } from "@demos/showcase-ui/vite";
import { defineConfig, type Plugin } from "vite";

const WASM = path.join(path.dirname(createRequire(import.meta.url).resolve("@mediapipe/tasks-vision")), "wasm");
const FILES = ["vision_wasm_internal.js", "vision_wasm_internal.wasm"];

/** Serves the hand model's runtime from this game's own server, so that nothing is fetched from anyone else's. */
const mediapipe = (): Plugin => ({
  name: "mediapipe-wasm",
  configureServer(server) {
    server.middlewares.use("/mediapipe/wasm", (req, res, next) => {
      const name = FILES.find((f) => req.url?.split("?")[0] === `/${f}`);
      if (!name) return next();
      res.setHeader("Content-Type", name.endsWith(".js") ? "text/javascript" : "application/wasm");
      res.end(readFileSync(path.join(WASM, name)));
    });
  },
  generateBundle() {
    for (const f of FILES) this.emitFile({ type: "asset", fileName: `mediapipe/wasm/${f}`, source: readFileSync(path.join(WASM, f)) });
  },
});

/** Hot reload in development needs a socket back to the dev server. */
const socket = (): Plugin => ({
  name: "dev-socket",
  apply: "serve",
  transformIndexHtml: (html) => html.replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*"),
});

export default defineConfig({
  base: "./",
  plugins: [mediapipe(), socket(), gameShowcasePages(import.meta.dirname)],
  server: { host: "127.0.0.1", port: 5204 },
  preview: { host: "127.0.0.1", port: 5205 },
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        showcase: path.join(import.meta.dirname, "index.html"),
        play: path.join(import.meta.dirname, "play/index.html"),
      },
    },
  },
  test: { testTimeout: 60000 },
} as Parameters<typeof defineConfig>[0]);

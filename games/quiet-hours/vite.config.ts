import path from "node:path";
import { gameShowcasePages } from "@demos/showcase-ui/vite";
import { defineConfig, type Plugin } from "vite";

/** Hot reload in development needs a socket back to the local dev server only. */
const devSocket = (): Plugin => ({
  name: "dev-socket",
  apply: "serve",
  transformIndexHtml: (html) => html.replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*"),
});

export default defineConfig({
  base: "./",
  plugins: [devSocket(), gameShowcasePages(import.meta.dirname)],
  server: { host: "127.0.0.1", port: 5206 },
  preview: { host: "127.0.0.1", port: 5207 },
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        showcase: path.join(import.meta.dirname, "index.html"),
        play: path.join(import.meta.dirname, "play/index.html"),
      },
    },
  },
  test: { testTimeout: 60000 },
} as Parameters<typeof defineConfig>[0]);

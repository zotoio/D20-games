import path from "node:path";
import { gameShowcasePages } from "@demos/showcase-ui/vite";
import { defineConfig, type Plugin } from "vite";

/** Hot reload in development needs a socket back to the dev server. */
const socket = (): Plugin => ({
  name: "dev-socket",
  apply: "serve",
  transformIndexHtml: (html) => html.replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*"),
});

export default defineConfig({
  base: "./",
  plugins: [socket(), gameShowcasePages(import.meta.dirname)],
  server: { host: "127.0.0.1", port: 5210 },
  preview: { host: "127.0.0.1", port: 5211 },
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        showcase: path.join(import.meta.dirname, "index.html"),
        play: path.join(import.meta.dirname, "play/index.html"),
      },
    },
  },
  test: { testTimeout: 30000 },
} as Parameters<typeof defineConfig>[0]);

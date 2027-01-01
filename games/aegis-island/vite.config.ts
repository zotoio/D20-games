import type { Server } from "node:http";
import path from "node:path";
import { gameShowcasePages } from "@demos/showcase-ui/vite";
import { defineConfig, type Plugin } from "vite";
import { attachHub } from "./server/hub.mjs";

/** Serves the multiplayer hub from the dev server, on the same origin and path as production. */
function multiplayer(): Plugin {
  return {
    name: "aegis-multiplayer",
    configureServer(server) {
      if (server.httpServer) attachHub(server.httpServer as Server);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [multiplayer(), gameShowcasePages(import.meta.dirname)],
  resolve: { dedupe: ["three"] },
  server: { host: "127.0.0.1", port: 5188, strictPort: false },
  preview: { host: "127.0.0.1", port: 5188 },
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 1600,
    assetsInlineLimit: 2048,
    rollupOptions: {
      input: {
        showcase: path.join(import.meta.dirname, "index.html"),
        play: path.join(import.meta.dirname, "play/index.html"),
      },
    },
  },
  test: { testTimeout: 60000 },
} as Parameters<typeof defineConfig>[0]);

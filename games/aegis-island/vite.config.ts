import type { Server } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { gameShowcasePages } from "@demos/showcase-ui/vite";
import { defineConfig, type Plugin } from "vite";
import { attachHub } from "./server/hub.mjs";

const require = createRequire(import.meta.url);
const ezRoot = path.join(path.dirname(require.resolve("@dgreenheck/ez-tree")), "../src/lib");

/** Uses EZ-Tree's source modules so the 4 MB of textures inlined in its bundle never ship. */
function ezTreeLite(): Plugin {
  return {
    name: "ez-tree-lite",
    enforce: "pre",
    resolveId(id, importer) {
      if (id === "ez-tree-core") return path.join(ezRoot, "tree.js");
      if (id.startsWith("ez-tree-assets/")) return path.join(ezRoot, "assets", id.slice("ez-tree-assets/".length));
      if (id === "./textures" && importer?.startsWith(ezRoot)) return path.resolve(import.meta.dirname, "src/render/ez-textures-stub.js");
      return null;
    },
  };
}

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
  plugins: [ezTreeLite(), multiplayer(), gameShowcasePages(import.meta.dirname)],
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

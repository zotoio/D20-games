import path from "node:path";
import { gameShowcasePages } from "@demos/showcase-ui/vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [gameShowcasePages(import.meta.dirname)],
  server: { host: "127.0.0.1", port: 5208 },
  preview: { host: "127.0.0.1", port: 5209 },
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
});

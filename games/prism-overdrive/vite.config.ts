import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1", port: 5204 },
  preview: { host: "127.0.0.1", port: 5205 },
  build: { target: "es2023", chunkSizeWarningLimit: 1000 },
});

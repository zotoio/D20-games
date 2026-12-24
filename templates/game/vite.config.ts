import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1", port: __PORT__ },
  preview: { host: "127.0.0.1", port: __START_PORT__ },
  build: { target: "es2023", chunkSizeWarningLimit: 1000 },
});

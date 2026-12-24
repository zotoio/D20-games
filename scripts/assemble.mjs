#!/usr/bin/env node
// Copies one game's production build to the root dist/ folder, which is what hosts serve.
import { cp, rm, access } from "node:fs/promises";
import path from "node:path";

const slug = process.argv[2];
if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
  console.error("Usage: node scripts/assemble.mjs <game-slug>");
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, "..");
const from = path.join(root, "games", slug, "dist");
const to = path.join(root, "dist");
await access(path.join(from, "index.html"));
await rm(to, { recursive: true, force: true });
await cp(from, to, { recursive: true });
console.log(`assembled ${slug} -> dist/`);

#!/usr/bin/env node
// Captures desktop + mobile screenshots of the D20 guide and each game showcase landing page.
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(root, "games/aegis-island/package.json"));
const { chromium, devices } = require("playwright");

const outDir = process.env.SCREENSHOT_OUT_DIR
  ? path.resolve(process.env.SCREENSHOT_OUT_DIR)
  : path.join(root, "artifacts/showcase-screenshots");
const port = Number(process.env.HOST_PORT ?? "5190");
const pages = [
  { name: "d20-guide", url: `http://d20.localhost:${port}/`, label: "D20 main guide" },
  {
    name: "aegis-island-showcase",
    url: `http://aegis-island.localhost:${port}/`,
    label: "Isle of Aegis showcase",
  },
  {
    name: "helios-drift-showcase",
    url: `http://helios-drift.localhost:${port}/`,
    label: "Helios Drift showcase",
  },
  {
    name: "prism-overdrive-showcase",
    url: `http://prism-overdrive.localhost:${port}/`,
    label: "Prism Overdrive showcase",
  },
];

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();

async function shot(url, name, label, tag, viewport) {
  const ctx = await browser.newContext({
    viewport,
    ...(tag === "mobile" ? devices["iPhone 13"] : {}),
  });
  const tab = await ctx.newPage();
  await tab.goto(url, { waitUntil: "networkidle" });
  await tab.waitForTimeout(1200);
  const file = path.join(outDir, `${name}-${tag}.png`);
  await tab.screenshot({ path: file, fullPage: true });
  console.log(`Wrote ${path.relative(root, file)} (${label}, ${tag})`);
  await ctx.close();
}

for (const page of pages) {
  await shot(page.url, page.name, page.label, "desktop", { width: 1280, height: 900 });
  await shot(page.url, page.name, page.label, "mobile", devices["iPhone 13"].viewport);
}

await browser.close();
console.log(`Screenshots in ${outDir}`);

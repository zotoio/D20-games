// One fps + screenshot sample per device class. No video, no traces, no recapture loop.
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const game = process.argv[2];
if (!game) throw new Error("usage: node scripts/adaptive-qa-once.mjs <game>");
const root = path.resolve(import.meta.dirname, "..", "games", game);
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require("playwright");
const { preview } = require("vite");
const outDir = path.join(root, "artifacts/qa/adaptive");
await mkdir(outDir, { recursive: true });
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const base = server.resolvedUrls.local[0].replace(/\/$/, "");

const profiles = [
  { id: "desktop-gpu", viewport: { width: 1920, height: 1080 }, dpr: 1, gpu: true, query: "", throttle: 1, mobile: false },
  { id: "igpu-uhd630-4k", viewport: { width: 3840, height: 2160 }, dpr: 1, gpu: false, query: "&qaGpu=Intel%20UHD%20Graphics%20630", throttle: 4, mobile: false },
  { id: "mobile-390x844", viewport: { width: 390, height: 844 }, dpr: 3, gpu: true, query: "", throttle: 4, mobile: true },
];

async function launch(gpu) {
  return chromium.launch({
    headless: true,
    args: gpu
      ? ["--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--disable-focus-on-load"]
      : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-focus-on-load"],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
}

async function sample(page) {
  return page.evaluate(async () => {
    const times = [];
    let last = performance.now();
    await new Promise((resolve) => {
      const tick = (now) => {
        times.push(now - last);
        last = now;
        if (times.length >= 90) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    times.shift();
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const canvas = document.querySelector("canvas");
    const quality = window.__ADAPTIVE_QUALITY__ ?? {};
    return {
      fps: Number((1000 / avg).toFixed(1)),
      startPreset: quality.startPreset ?? quality.preset ?? null,
      settledPreset: quality.preset ?? null,
      pixelBudget: quality.pixelBudget ?? null,
      drawingPixels: quality.drawingPixels ?? (canvas ? canvas.width * canvas.height : 0),
      targetFps: quality.targetFps ?? null,
      pixelRatio: quality.pixelRatio ?? null,
    };
  });
}

const rows = [];
for (const profile of profiles) {
  const browser = await launch(profile.gpu);
  const context = await browser.newContext({
    viewport: profile.viewport,
    deviceScaleFactor: profile.dpr,
    hasTouch: profile.mobile,
    isMobile: profile.mobile,
  });
  const page = await context.newPage();
  if (profile.throttle > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.throttle });
  }
  await page.goto(`${base}/play/?qa=1&seed=1977${profile.query}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__ || window.__ADAPTIVE_QUALITY__), null, { timeout: 30000 });
  await page.waitForTimeout(6000);
  const metrics = await sample(page);
  const shot = path.join(outDir, `${profile.id}.jpg`);
  await page.screenshot({ path: shot, type: "jpeg", quality: 72 });
  rows.push({ game, profile: profile.id, ...metrics, screenshot: shot });
  await browser.close();
}

await writeFile(path.join(outDir, "matrix.json"), JSON.stringify(rows, null, 2));
console.log(JSON.stringify(rows, null, 2));
await server.close();

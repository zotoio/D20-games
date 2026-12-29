// Desktop + mobile QA matrix, plus capability GPU overrides. Headless, no focus steal.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "artifacts/qa/matrix");
await mkdir(outDir, { recursive: true });
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  headless: true,
  args: ["--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--disable-focus-on-load"],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");
const rows = [];

async function sample(label, viewport, query, mobile) {
  const page = await browser.newPage({ viewport, hasTouch: mobile, deviceScaleFactor: mobile ? 3 : 1 });
  await page.goto(`${baseUrl}/play/?qa=1&seed=1977${query}`);
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.manual(false);
    window.__GAME_TEST_HOOKS__.start();
    window.__GAME_TEST_HOOKS__.forceChapter(6);
    window.__GAME_TEST_HOOKS__.paintWell();
  });
  if (mobile) {
    await page.waitForFunction(() => {
      const diag = window.__GAME_TEST_HOOKS__.getDiagnostics();
      if (diag.targetFps !== 30 && diag.targetFps !== 40) return false;
      const budgetMs = 1000 / diag.targetFps;
      return diag.frameP90Ms >= budgetMs * 0.9 && diag.frameP90Ms <= budgetMs * 1.1 && diag.stepIndex === 0;
    }, null, { timeout: 14000 });
  } else {
    await page.waitForTimeout(2800);
  }
  const timing = await page.evaluate(async () => {
    const times = [];
    let last = performance.now();
    await new Promise((resolve) => {
      const tick = (now) => {
        times.push(now - last);
        last = now;
        if (times.length >= 120) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    times.shift();
    const sorted = [...times].sort((a, b) => a - b);
    const avg = times.reduce((sum, value) => sum + value, 0) / times.length;
    return {
      frames: times.length,
      avgMs: Number(avg.toFixed(2)),
      p90Ms: Number(sorted[Math.floor(sorted.length * 0.9)].toFixed(2)),
      fps: Number((1000 / avg).toFixed(1)),
    };
  });
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.manual(true);
    window.__GAME_TEST_HOOKS__.step(0.05, true);
  });
  const diag = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  const quality = await page.evaluate(() => window.__ADAPTIVE_QUALITY__ ?? null);
  if (label === "desktop-ultra") {
    if (diag.quality !== "ultra" || diag.targetFps !== 60) {
      throw new Error(`desktop Ultra lost 60 fps lock: ${diag.quality} @ ${diag.targetFps}`);
    }
    if (timing.p90Ms > 16.67 * 1.1) throw new Error(`desktop Ultra p90 ${timing.p90Ms}ms exceeds 60 fps by more than 10%`);
  }
  if (mobile) {
    if (diag.quality !== diag.startQuality || diag.stepIndex !== 0) {
      throw new Error(`${label}: quality dropped below the starting tier`);
    }
    const budgetMs = 1000 / diag.targetFps;
    if (
      (diag.targetFps !== 30 && diag.targetFps !== 40) ||
      diag.frameP90Ms < budgetMs * 0.9 ||
      diag.frameP90Ms > budgetMs * 1.1
    ) {
      throw new Error(`${label}: mobile pace ${diag.targetFps} fps p90 ${diag.frameP90Ms}`);
    }
  }
  await page.screenshot({ path: path.join(outDir, `${label}.png`) });
  rows.push({ label, viewport, timing, diag, quality });
  await page.close();
}

await sample("desktop-ultra", { width: 1280, height: 720 }, "&qaGpu=NVIDIA%20GeForce%20RTX%204090", false);
await sample("laptop-uhd630", { width: 1920, height: 1080 }, "&qaGpu=Intel%20UHD%20Graphics%20630", false);
await sample("laptop-uhd630-4k", { width: 3840, height: 2160 }, "&qaGpu=Intel%20UHD%20Graphics%20630", false);
await sample("phone-portrait", { width: 390, height: 844 }, "", true);
await sample("phone-landscape", { width: 844, height: 390 }, "", true);
await writeFile(path.join(outDir, "matrix.json"), `${JSON.stringify(rows, null, 2)}\n`);
console.log(JSON.stringify(rows, null, 2));
await browser.close();
await server.close();

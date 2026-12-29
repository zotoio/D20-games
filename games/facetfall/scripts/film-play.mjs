// 30s gameplay capture with adaptive audio. Loopback only.
import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const frames = path.join(root, "artifacts/play-frames");
const outDir = path.join(root, "docs/qa");
await mkdir(frames, { recursive: true });
await mkdir(outDir, { recursive: true });
for (const name of await readdir(frames)) {
  if (name.endsWith(".png") || name.endsWith(".webm")) {
    await (await import("node:fs/promises")).unlink(path.join(frames, name));
  }
}
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  headless: true,
  args: ["--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--disable-focus-on-load"],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: frames, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");
await page.goto(`${baseUrl}/play/?qa=1&seed=1977&qaGpu=NVIDIA%20GeForce%20RTX%204090`);
await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
await page.evaluate(() => {
  window.__GAME_TEST_HOOKS__.manual(true);
  window.__GAME_TEST_HOOKS__.start();
  window.__GAME_TEST_HOOKS__.paintWell();
});
const total = 30 * 30;
for (let i = 0; i < total; i++) {
  if (i === 40) await page.keyboard.press("ArrowRight");
  if (i === 80) await page.keyboard.press("ArrowUp");
  if (i === 120) await page.evaluate(() => window.__GAME_TEST_HOOKS__.hardDrop());
  if (i === 180) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(2);
      window.__GAME_TEST_HOOKS__.paintWell();
      window.__GAME_TEST_HOOKS__.rotateCube(1);
    });
  }
  if (i === 300) await page.evaluate(() => window.__GAME_TEST_HOOKS__.hardDrop());
  if (i === 420) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(4);
      window.__GAME_TEST_HOOKS__.paintWell();
    });
  }
  if (i === 540) await page.evaluate(() => window.__GAME_TEST_HOOKS__.fillAndClear());
  if (i === 660) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(6);
      window.__GAME_TEST_HOOKS__.paintWell();
      window.__GAME_TEST_HOOKS__.rotateCube(1);
    });
  }
  if (i === 780) await page.evaluate(() => window.__GAME_TEST_HOOKS__.setFocus("dusk"));
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(1 / 30, true));
  await page.waitForTimeout(33);
  if (i % 30 === 0) console.log(`play frame ${i}/${total}`);
}
const wavB64 = await page.evaluate(() => window.__GAME_TEST_HOOKS__.renderIntroAudio(30));
const video = page.video();
await context.close();
await browser.close();
await server.close();
const webm = video ? await video.path() : "";
if (!webm) throw new Error("playwright did not record a gameplay video");
const wav = path.join(root, "artifacts/play.wav");
await writeFile(wav, Buffer.from(wavB64, "base64"));
const mp4 = path.join(outDir, "facetfall-play.mp4");
const ogsFfmpeg =
  "/home/andrewv/.local/share/ogs-local-gpu/venvs/trellis2/lib/python3.10/site-packages/imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v9.0.2";
const FFMPEG = process.env.FFMPEG ?? (existsSync(ogsFfmpeg) ? ogsFfmpeg : "ffmpeg");
const enc = spawnSync(
  FFMPEG,
  [
    "-y",
    "-i",
    webm,
    "-i",
    wav,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "20",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-shortest",
    "-movflags",
    "+faststart",
    mp4,
  ],
  { stdio: "inherit" },
);
if (enc.status !== 0) process.exit(enc.status ?? 1);
console.log(`wrote ${mp4}`);

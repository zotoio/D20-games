// Captures a GPU intro of Facetfall. Headless Chromium, no splash, no focus steal.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const frames = path.join(root, "artifacts/intro-frames");
await mkdir(frames, { recursive: true });
await mkdir(path.join(root, "media"), { recursive: true });
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  headless: true,
  args: ["--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--disable-focus-on-load"],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");
await page.goto(`${baseUrl}/play/?qa=1&film=1&seed=1977`);
await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
await page.evaluate(() => {
  window.__GAME_TEST_HOOKS__.manual(true);
  window.__GAME_TEST_HOOKS__.start();
  window.__GAME_TEST_HOOKS__.paintWell();
});
const total = 18 * 30;
for (let i = 0; i < total; i++) {
  if (i === 36) await page.evaluate(() => window.__GAME_TEST_HOOKS__.hardDrop());
  if (i === 80) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(3);
      window.__GAME_TEST_HOOKS__.paintWell();
    });
  }
  if (i === 120) await page.evaluate(() => window.__GAME_TEST_HOOKS__.rotateCube(1));
  if (i === 170) await page.evaluate(() => window.__GAME_TEST_HOOKS__.hardDrop());
  if (i === 230) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(6);
      window.__GAME_TEST_HOOKS__.paintWell();
    });
  }
  if (i === 280) await page.evaluate(() => window.__GAME_TEST_HOOKS__.rotateCube(1));
  if (i === 340) await page.evaluate(() => window.__GAME_TEST_HOOKS__.rotateCube(1));
  if (i === 400) await page.evaluate(() => window.__GAME_TEST_HOOKS__.rotateCube(-1));
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(1 / 30, true));
  await page.screenshot({ path: path.join(frames, `f${String(i).padStart(4, "0")}.png`) });
}
const wavB64 = await page.evaluate(() => window.__GAME_TEST_HOOKS__.renderIntroAudio());
await page.screenshot({ path: path.join(root, "media/facetfall-poster.png") });
await browser.close();
await server.close();

const wav = path.join(root, "artifacts/intro.wav");
await writeFile(wav, Buffer.from(wavB64, "base64"));
const mp4 = path.join(root, "media/facetfall-intro.mp4");
const localFfmpeg = path.join(root, "artifacts/tmp/bin/ffmpeg");
const ogsFfmpeg =
  "/home/andrewv/.local/share/ogs-local-gpu/venvs/trellis2/lib/python3.10/site-packages/imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v9.0.2";
const FFMPEG = process.env.FFMPEG ?? (existsSync(localFfmpeg) ? localFfmpeg : existsSync(ogsFfmpeg) ? ogsFfmpeg : "ffmpeg");
const enc = spawnSync(
  FFMPEG,
  [
    "-y",
    "-framerate",
    "30",
    "-i",
    path.join(frames, "f%04d.png"),
    "-i",
    wav,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-af",
    "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-shortest",
    "-movflags",
    "+faststart",
    mp4,
  ],
  { stdio: "inherit" },
);
if (enc.error) console.error(enc.error);
if (enc.status !== 0) process.exit(enc.status ?? 1);
spawnSync(FFMPEG, ["-y", "-ss", "00:00:06", "-i", mp4, "-frames:v", "1", "-q:v", "2", path.join(root, "media/facetfall-poster.png")], {
  stdio: "inherit",
});
console.log(`wrote ${mp4}`);

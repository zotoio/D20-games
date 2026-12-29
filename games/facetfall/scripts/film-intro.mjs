// Cinematic Facetfall intro: authored camera, no HUD, RTX GPU capture.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";

async function grab(page, file) {
  const data = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    return canvas ? canvas.toDataURL("image/png") : "";
  });
  if (!data.startsWith("data:image/png")) throw new Error(`empty canvas capture for ${file}`);
  await writeFile(file, Buffer.from(data.split(",")[1], "base64"));
}
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const frames = path.join(root, "artifacts/intro-frames");
await mkdir(frames, { recursive: true });
const resume = process.env.FILM_RESUME === "1";
if (!resume) {
  for (const name of await (await import("node:fs/promises")).readdir(frames)) {
    if (name.endsWith(".png")) await (await import("node:fs/promises")).unlink(path.join(frames, name));
  }
}
await mkdir(path.join(root, "media"), { recursive: true });
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  headless: true,
  args: ["--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--disable-focus-on-load"],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");
await page.goto(`${baseUrl}/play/?qa=1&film=1&cinematic=1&seed=1977&qaGpu=NVIDIA%20GeForce%20RTX%204090`);
await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
await page.evaluate(() => {
  window.__GAME_TEST_HOOKS__.manual(true);
  window.__GAME_TEST_HOOKS__.start();
  window.__GAME_TEST_HOOKS__.setFilmCard("title");
});
const seconds = 36;
const fps = 30;
const total = seconds * fps;
for (let i = 0; i < total; i++) {
  const t = i / fps;
  if (i === 90) await page.evaluate(() => window.__GAME_TEST_HOOKS__.setFilmCard(null));
  if (i === 120) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(2);
      window.__GAME_TEST_HOOKS__.paintWell();
    });
  }
  if (i === 240) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(3);
      window.__GAME_TEST_HOOKS__.paintWell();
      window.__GAME_TEST_HOOKS__.rotateCube(1);
    });
  }
  if (i === 360) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(4);
      window.__GAME_TEST_HOOKS__.paintWell();
    });
  }
  if (i === 480) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(5);
      window.__GAME_TEST_HOOKS__.paintWell();
      window.__GAME_TEST_HOOKS__.rotateCube(1);
    });
  }
  if (i === 600) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.forceChapter(6);
      window.__GAME_TEST_HOOKS__.paintWell();
    });
  }
  if (i === 720) await page.evaluate(() => window.__GAME_TEST_HOOKS__.hardDrop());
  if (i === 840) await page.evaluate(() => window.__GAME_TEST_HOOKS__.rotateCube(-1));
  if (i === 960) await page.evaluate(() => window.__GAME_TEST_HOOKS__.setFilmCard("end"));
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(1 / 30, true));
  const framePath = path.join(frames, `f${String(i).padStart(4, "0")}.png`);
  if (!(resume && existsSync(framePath))) await grab(page, framePath);
  if (i % 30 === 0) console.log(`frame ${i}/${total} t=${t.toFixed(1)}`);
}
const wavB64 = await page.evaluate(() => window.__GAME_TEST_HOOKS__.renderIntroAudio(36));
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
    "-crf",
    "18",
    "-preset",
    "medium",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-af",
    "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-vf",
    "drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='FACETFALL':fontsize=92:fontcolor=white:x=(w-text_w)/2:y=h*0.16:enable='lt(t,3)',drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='Six wells. One lit face.':fontsize=28:fontcolor=0xd7e6f5:x=(w-text_w)/2:y=h*0.78:enable='lt(t,3)',drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='FACETFALL':fontsize=84:fontcolor=white:x=(w-text_w)/2:y=h*0.18:enable='gte(t,32)',drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='Look back at the cube you held.':fontsize=28:fontcolor=0xd7e6f5:x=(w-text_w)/2:y=h*0.78:enable='gte(t,32)'",
    "-shortest",
    "-movflags",
    "+faststart",
    mp4,
  ],
  { stdio: "inherit" },
);
if (enc.error) console.error(enc.error);
if (enc.status !== 0) process.exit(enc.status ?? 1);
spawnSync(FFMPEG, ["-y", "-ss", "00:00:08", "-i", mp4, "-frames:v", "1", "-q:v", "2", path.join(root, "media/facetfall-poster.png")], {
  stdio: "inherit",
});
console.log(`wrote ${mp4}`);

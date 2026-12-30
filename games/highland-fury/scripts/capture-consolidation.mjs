// GPU capture for Highland Fury consolidation: stills, gameplay clip, intro film.
import { existsSync } from "node:fs";
import { mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import { preview } from "vite";

const root = "/home/andrewv/git/D20-games-cow-consolidation/games/highland-fury";
const shotDir = path.join(root, "artifacts/qa");
const mediaDir = path.join(root, "media");
const publicMedia = path.join(root, "public/media");
const framesDir = path.join(root, "artifacts/intro-frames");
const clipFrames = path.join(root, "artifacts/gameplay-frames");
const FFMPEG =
  process.env.FFMPEG ??
  "/home/andrewv/git/helios-drift-film/games/helios-drift/artifacts/tmp/bin/ffmpeg";

await mkdir(shotDir, { recursive: true });
await mkdir(mediaDir, { recursive: true });
await mkdir(publicMedia, { recursive: true });
await mkdir(framesDir, { recursive: true });
await mkdir(clipFrames, { recursive: true });

const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");

function chromePath() {
  for (const candidate of [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
  ]) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return undefined;
}

const executablePath = chromePath();
const browser = await chromium.launch({
  headless: true,
  args: [
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--use-angle=vulkan",
    "--disable-focus-on-load",
    "--disable-backgrounding-occluded-windows",
  ],
  ...(executablePath ? { executablePath } : {}),
});

async function grab(page, file) {
  await page.screenshot({ path: file, fullPage: false });
}

async function skipGuides(page) {
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    for (let i = 0; i < 24; i++) {
      if (!h.guidanceSkip()) break;
    }
    h.guidanceCloseCodex();
  });
}

async function boot(page) {
  await page.goto(`${baseUrl}/play/?qa=1&seed=1977`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.waitForAssets());
}

const desktop = await browser.newPage({ viewport: { width: 1280, height: 720 } });
desktop.setDefaultTimeout(120000);
await boot(desktop);

const renderer = await desktop.evaluate(() => {
  const canvas = document.querySelector("canvas");
  const gl = canvas?.getContext("webgl2") || canvas?.getContext("webgl");
  if (!gl) return "none";
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
});
console.log("GPU renderer:", renderer);
if (/swiftshader|llvmpipe|software/i.test(String(renderer))) {
  throw new Error(`Software GPU renderer: ${renderer}`);
}

await desktop.screenshot({ path: path.join(shotDir, "stage-select-title.png") });
await desktop.click(".btn-primary");
await desktop.evaluate(() => {
  window.__GAME_TEST_HOOKS__.manual(true);
  window.__GAME_TEST_HOOKS__.step(0.2, true);
});
await skipGuides(desktop);

await desktop.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  const cow = sim.cows[0];
  cow.x = -2.2;
  cow.z = -34.0;
  cow.yaw = 0.42;
  cow.groomed = 0.94;
  cow.glamourTier = "crown";
  cow.headTilt = 0.12;
  if (sim.cows[1]) {
    sim.cows[1].x = -5.2;
    sim.cows[1].z = -35.6;
    sim.cows[1].yaw = 0.55;
    sim.cows[1].groomed = 0.74;
    sim.cows[1].glamourTier = "shades";
  }
  sim.player.x = -0.85;
  sim.player.z = -31.1;
  sim.player.yaw = Math.atan2(cow.x - sim.player.x, cow.z - sim.player.z);
  sim.player.pitch = -0.12;
  h.setShowLineage(false);
  h.app.renderFrame();
});
await desktop.screenshot({ path: path.join(shotDir, "glamour-crown-closeup.png") });
await desktop.screenshot({ path: path.join(shotDir, "highland-cow-closeup.png") });

await desktop.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.startStage("fair_championship", 1977);
  h.manual(true);
  const sim = h.app.sim;
  sim.player.x = 0;
  sim.player.z = -10.4;
  sim.player.yaw = Math.PI;
  sim.player.pitch = 0.04;
  if (sim.cows[0]) {
    sim.cows[0].x = -1.4;
    sim.cows[0].z = -13.2;
    sim.cows[0].groomed = 0.93;
    sim.cows[0].glamourTier = "crown";
  }
  h.step(0.15, true);
});
await skipGuides(desktop);
await desktop.screenshot({ path: path.join(shotDir, "fair-arch-glamour.png") });

await desktop.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.startStage("coastal_pasture", 1977);
  h.manual(true);
  h.app.sim.player.anger = 80;
  h.app.sim.player.puffScale = 1.22;
  for (const cow of h.app.sim.cows) cow.puffScale = 1.16;
  h.step(0.2, true);
});
await skipGuides(desktop);
await desktop.screenshot({ path: path.join(shotDir, "fluff-puff-anger.png") });

const mobile = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
});
await boot(mobile);
await mobile.screenshot({ path: path.join(shotDir, "mobile-title.png") });
await mobile.locator(".btn-primary").tap();
await mobile.evaluate(() => {
  window.__GAME_TEST_HOOKS__.manual(true);
  window.__GAME_TEST_HOOKS__.step(0.25, true);
});
await skipGuides(mobile);
await mobile.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  if (sim.cows[0]) {
    sim.cows[0].groomed = 0.91;
    sim.cows[0].glamourTier = "crown";
  }
  h.app.renderFrame();
});
await mobile.screenshot({ path: path.join(shotDir, "mobile-play.png") });
await mobile.close();

// Short gameplay clip: 10s at 30 fps, 1280x720
const clipFps = 30;
const clipSeconds = 10;
await desktop.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.startStage("croft_dawn", 1977);
  h.manual(true);
  h.step(0.1, true);
});
await skipGuides(desktop);
for (let i = 0; i < clipSeconds * clipFps; i++) {
  const t = i / clipFps;
  await desktop.evaluate(({ time, fps }) => {
    const h = window.__GAME_TEST_HOOKS__;
    const sim = h.app.sim;
    const cow = sim.cows[0];
    if (cow) {
      sim.player.x = cow.x + 1.1;
      sim.player.z = cow.z + 2.4;
      sim.player.yaw = Math.atan2(cow.x - sim.player.x, cow.z - sim.player.z);
      sim.player.pitch = -0.1;
      if (time > 1.2 && time < 4.5 && Math.floor(time * 4) !== Math.floor((time - 1 / fps) * 4)) {
        sim.brushCowById(cow.id);
      }
      cow.groomed = Math.min(0.96, cow.groomed + 0.012);
      cow.glamourTier = cow.groomed >= 0.9 ? "crown" : cow.groomed >= 0.65 ? "shades" : "none";
    }
    if (time > 6) {
      sim.player.anger = Math.min(100, sim.player.anger + 1.4);
    }
    h.step(1 / fps, true);
  }, { time: t, fps: clipFps });
  await desktop.screenshot({
    path: path.join(clipFrames, `f${String(i).padStart(4, "0")}.png`),
    fullPage: false,
  });
  if (i % 30 === 0) console.log(`clip frame ${i}/${clipSeconds * clipFps}`);
}

// Intro film: 16s at 60 fps, 1920x1080
await desktop.setViewportSize({ width: 1920, height: 1080 });
const introFps = 60;
const introSeconds = 16;
await desktop.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.startStage("croft_dawn", 1977);
  h.manual(true);
  h.step(0.1, true);
});
await skipGuides(desktop);
for (let i = 0; i < introSeconds * introFps; i++) {
  const t = i / introFps;
  await desktop.evaluate(({ time, fps }) => {
    const h = window.__GAME_TEST_HOOKS__;
    const sim = h.app.sim;
    if (time < 4) {
      const cow = sim.cows[0];
      if (cow) {
        cow.x = -2.1;
        cow.z = -34.0;
        cow.yaw = 0.35;
        cow.groomed = Math.min(0.95, 0.2 + time * 0.2);
        cow.glamourTier = cow.groomed >= 0.9 ? "crown" : cow.groomed >= 0.65 ? "shades" : "none";
        sim.player.x = -0.7;
        sim.player.z = -31.2;
        sim.player.yaw = Math.atan2(cow.x - sim.player.x, cow.z - sim.player.z);
        sim.player.pitch = -0.12;
      }
    } else if (time < 8) {
      if (sim.stageId !== "coastal_pasture") {
        h.startStage("coastal_pasture", 1977);
        h.manual(true);
      }
      sim.player.anger = 40 + (time - 4) * 12;
      sim.player.puffScale = 1.08 + (time - 4) * 0.03;
      sim.player.x = 0.4;
      sim.player.z = -8.5;
      sim.player.yaw = 0.2;
      sim.player.pitch = -0.06;
    } else if (time < 12) {
      if (sim.stageId !== "tidal_beach") {
        h.startStage("tidal_beach", 1977);
        h.manual(true);
      }
      sim.player.x = 1.2;
      sim.player.z = 8.4;
      sim.player.yaw = 0.1;
      sim.player.pitch = -0.04;
      for (const cow of sim.cows) {
        cow.groomed = 0.92;
        cow.glamourTier = "crown";
      }
    } else {
      if (sim.stageId !== "fair_championship") {
        h.startStage("fair_championship", 1977);
        h.manual(true);
      }
      sim.player.x = 0;
      sim.player.z = -10.2;
      sim.player.yaw = Math.PI;
      sim.player.pitch = 0.05;
      if (sim.cows[0]) {
        sim.cows[0].x = -1.2;
        sim.cows[0].z = -13.1;
        sim.cows[0].groomed = 0.94;
        sim.cows[0].glamourTier = "crown";
      }
    }
    h.manual(true);
    h.step(1 / fps, true);
  }, { time: t, fps: introFps });
  await grab(desktop, path.join(framesDir, `f${String(i).padStart(4, "0")}.png`));
  if (i % 60 === 0) console.log(`intro frame ${i}/${introSeconds * introFps} t=${t.toFixed(1)}`);
}

await desktop.close();
await browser.close();
await server.close();

function encode(framesPattern, fps, audio, out, extra = []) {
  const args = [
    "-y",
    "-framerate",
    String(fps),
    "-i",
    framesPattern,
    ...(audio ? ["-i", audio] : []),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "18",
    "-preset",
    "medium",
    ...(audio
      ? ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest"]
      : ["-an"]),
    "-movflags",
    "+faststart",
    ...extra,
    out,
  ];
  const result = spawnSync(FFMPEG, args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`ffmpeg failed for ${out}: ${result.stderr?.slice(-800)}`);
  }
}

const music = path.join(root, "public/assets/audio/intro-music-bed.ogg");
const clipOut = path.join(mediaDir, "highland-fury-gameplay.mp4");
encode(path.join(clipFrames, "f%04d.png"), clipFps, existsSync(music) ? music : null, clipOut);

const introTmp = path.join(root, "artifacts/intro-raw.mp4");
encode(path.join(framesDir, "f%04d.png"), introFps, existsSync(music) ? music : null, introTmp);

const introPublic = path.join(publicMedia, "intro.mp4");
const introShowcase = path.join(mediaDir, "highland-fury-intro.mp4");
await copyFile(introTmp, introPublic);
await copyFile(introTmp, introShowcase);

const posterPublic = path.join(publicMedia, "intro-poster.png");
const posterShowcase = path.join(mediaDir, "highland-fury-poster.png");
await copyFile(path.join(framesDir, "f0120.png"), posterPublic);
await copyFile(posterPublic, posterShowcase);

console.log("capture complete");
console.log(JSON.stringify({ renderer, clipOut, introPublic, introShowcase }, null, 2));

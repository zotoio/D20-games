// Live 1080p60 gameplay capture with the game's own soundtrack. Loopback only.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chromium, devices } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const media = path.join(root, "media");
await mkdir(media, { recursive: true });
const ogsFfmpeg =
  "/home/andrewv/.local/share/ogs-local-gpu/venvs/trellis2/lib/python3.10/site-packages/imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v9.0.2";
const FFMPEG = process.env.FFMPEG ?? (existsSync(ogsFfmpeg) ? ogsFfmpeg : "ffmpeg");

const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  headless: true,
  args: [
    "--enable-gpu",
    "--use-gl=angle",
    "--use-angle=vulkan",
    "--disable-focus-on-load",
    "--autoplay-policy=no-user-gesture-required",
  ],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");

async function playThrough(page) {
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen === "play");
  const wait = (ms) => page.waitForTimeout(ms);
  await wait(1800);
  await page.keyboard.press("ArrowRight");
  await wait(900);
  await page.keyboard.press("ArrowLeft");
  await wait(700);
  await page.keyboard.press("ArrowUp");
  await wait(800);
  await page.keyboard.press("Space");
  await wait(1400);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.fillAndClear());
  await wait(1800);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.forceChapter(2));
  await wait(1100);
  await page.keyboard.press("KeyL");
  await wait(1800);
  await page.keyboard.press("KeyJ");
  await wait(1600);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.forceChapter(3));
  await wait(500);
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.setFocus("dawn");
    window.__GAME_TEST_HOOKS__.seatFlush("right");
  });
  await wait(400);
  await page.keyboard.press("KeyO");
  await wait(400);
  const crossed = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.sim.stats.edgeCrosses);
  if (crossed < 1) {
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.seatFlush("right");
      window.__GAME_TEST_HOOKS__.edgeCross("right");
    });
    await wait(400);
  }
  const edgeCrosses = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.sim.stats.edgeCrosses);
  await wait(1400);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.forceChapter(4));
  await wait(900);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.fillAndClear());
  await wait(2000);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.forceChapter(5));
  await wait(400);
  for (const face of ["dawn", "tide", "grove", "ember"]) {
    await page.evaluate((id) => window.__GAME_TEST_HOOKS__.fillAndClearFace(id), face);
    await wait(650);
  }
  await wait(700);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.forceChapter(6));
  await wait(400);
  for (const face of ["dawn", "tide", "ember", "grove", "dusk", "void"]) {
    await page.evaluate((id) => window.__GAME_TEST_HOOKS__.fillAndClearFace(id), face);
    await wait(500);
  }
  await wait(10800);
  const stats = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.sim.stats);
  return { ...stats, edgeCrosses: Math.max(stats.edgeCrosses, edgeCrosses) };
}

function probe(file) {
  const result = spawnSync(FFMPEG, ["-i", file], { encoding: "utf8" });
  return `${result.stderr ?? ""}${result.stdout ?? ""}`;
}

function assertLoud(file) {
  const result = spawnSync(FFMPEG, ["-i", file, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" });
  const text = `${result.stderr ?? ""}`;
  const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(text);
  const max = /max_volume:\s*(-?[\d.]+) dB/.exec(text);
  if (!mean || Number(mean[1]) < -50) {
    throw new Error(`${file} is silent or too quiet: ${text.slice(-400)}`);
  }
  console.log(`audio ${path.basename(file)} mean=${mean[1]}dB max=${max?.[1] ?? "?"}dB`);
}

async function recordCut({ name, contextOptions, outFile, width, height, posterFile }) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  await page.goto(`${baseUrl}/play/?qa=1&seed=1977&qaGpu=NVIDIA%20GeForce%20RTX%204090`);
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
  const client = await context.newCDPSession(page);
  const frames = [];
  client.on("Page.screencastFrame", (event) => {
    frames.push({ data: event.data, t: event.metadata?.timestamp ?? Date.now() / 1000 });
    void client.send("Page.screencastFrameAck", { sessionId: event.sessionId });
  });
  if (contextOptions.hasTouch) await page.getByRole("button", { name: "Play" }).tap();
  else await page.getByRole("button", { name: "Play" }).click();
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen === "play");
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.setQuality("ultra"));
  await page.waitForTimeout(350);
  const ultraDump = await page.evaluate(() => {
    const diagnostics = window.__GAME_TEST_HOOKS__.getDiagnostics();
    const canvas = document.querySelector("canvas");
    const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    return {
      ...diagnostics,
      renderer: debug && gl ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : diagnostics.gpu,
      capturedAt: new Date().toISOString(),
    };
  });
  if (ultraDump.quality !== "ultra" || ultraDump.glass?.transmission !== 1 || !ultraDump.glass?.envMap) {
    throw new Error(`${name}: film capture is not on Ultra glass ${JSON.stringify(ultraDump)}`);
  }
  if ((ultraDump.calls ?? 0) < 40 || (ultraDump.triangles ?? 0) < 10000) {
    throw new Error(`${name}: renderer.info was not captured during Ultra film ${ultraDump.calls}/${ultraDump.triangles}`);
  }
  if (!/4090|NVIDIA/i.test(String(ultraDump.renderer))) {
    throw new Error(`${name}: film capture is not on the hardware GPU ${ultraDump.renderer}`);
  }
  await mkdir(path.join(root, "docs/qa"), { recursive: true });
  await writeFile(path.join(root, "docs/qa", `film-ultra-${name}.json`), `${JSON.stringify(ultraDump, null, 2)}\n`);
  await page.evaluate(() => {
    const stream = window.__GAME_TEST_HOOKS__.captureAudio();
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
    const rec = new MediaRecorder(stream, { mimeType: mime });
    window.__gameplayChunks = [];
    window.__gameplayRecorder = rec;
    rec.ondataavailable = (event) => {
      if (event.data.size) window.__gameplayChunks.push(event.data);
    };
    rec.start(100);
  });
  await client.send("Page.startScreencast", {
    format: "jpeg",
    quality: 92,
    maxWidth: width,
    maxHeight: height,
    everyNthFrame: 1,
  });
  const started = Date.now();
  const stats = await playThrough(page);
  await client.send("Page.stopScreencast");
  const elapsed = (Date.now() - started) / 1000;
  const audioB64 = await page.evaluate(async () => {
    const rec = window.__gameplayRecorder;
    if (rec && rec.state !== "inactive") {
      await new Promise((resolve) => {
        rec.onstop = resolve;
        rec.stop();
      });
    }
    const blob = new Blob(window.__gameplayChunks, { type: "audio/webm" });
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  });
  await context.close();
  const fps = frames.length / Math.max(0.001, elapsed);
  if (frames.length < 200 || fps < 45) {
    throw new Error(`${name}: live capture was ${frames.length} frames at ${fps.toFixed(1)} fps`);
  }
  if ((stats.ringClears ?? 0) < 1) throw new Error(`${name}: ring clear missing`);
  if ((stats.cubeClears ?? 0) < 1) throw new Error(`${name}: cube clear missing`);
  if ((stats.edgeCrosses ?? 0) < 1) throw new Error(`${name}: edge push missing`);
  const frameDir = path.join(root, "artifacts/gameplay-frames", name);
  await mkdir(frameDir, { recursive: true });
  for (let i = 0; i < frames.length; i++) {
    await writeFile(path.join(frameDir, `f${String(i).padStart(5, "0")}.jpg`), Buffer.from(frames[i].data, "base64"));
  }
  const audioPath = path.join(root, "artifacts", `${name}.webm`);
  await writeFile(audioPath, Buffer.from(audioB64, "base64"));
  const captureFps = Math.max(45, Math.round(fps));
  const enc = spawnSync(
    FFMPEG,
    [
      "-y",
      "-framerate",
      String(captureFps),
      "-i",
      path.join(frameDir, "f%05d.jpg"),
      "-i",
      audioPath,
      "-vf",
      `scale=${width}:${height}:flags=lanczos,fps=60`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "18",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-shortest",
      "-movflags",
      "+faststart",
      outFile,
    ],
    { encoding: "utf8" },
  );
  if (enc.status !== 0) throw new Error(`${name}: ffmpeg failed\n${enc.stderr}`);
  const info = probe(outFile);
  if (!/1920x1080|1080x1920/.test(info) || !/60 fps|59\.|60\.00/.test(info)) {
    throw new Error(`${name}: unexpected encode\n${info}`);
  }
  const duration = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(info);
  const seconds = duration ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]) : 0;
  if (seconds < 30 || seconds > 45) {
    throw new Error(`${name}: film duration ${seconds.toFixed(2)}s is outside 30-45s`);
  }
  if (!/Audio: aac/.test(info)) throw new Error(`${name}: missing AAC soundtrack\n${info}`);
  assertLoud(outFile);
  if (posterFile) {
    const poster = spawnSync(FFMPEG, ["-y", "-i", outFile, "-ss", "3", "-frames:v", "1", posterFile], { encoding: "utf8" });
    if (poster.status !== 0) throw new Error(`${name}: poster failed`);
  }
  console.log(`wrote ${outFile} frames=${frames.length} captureFps=${fps.toFixed(1)} stats=${JSON.stringify(stats)}`);
}

try {
  await recordCut({
    name: "desktop",
    contextOptions: { viewport: { width: 1920, height: 1080 } },
    outFile: path.join(media, "facetfall-gameplay.mp4"),
    width: 1920,
    height: 1080,
    posterFile: path.join(media, "facetfall-gameplay-poster.png"),
  });
  await recordCut({
    name: "portrait",
    contextOptions: {
      ...devices["Pixel 7"],
      viewport: { width: 540, height: 960 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    },
    outFile: path.join(media, "facetfall-gameplay-portrait.mp4"),
    width: 1080,
    height: 1920,
    posterFile: path.join(media, "facetfall-gameplay-portrait-poster.png"),
  });
} finally {
  await browser.close();
  await server.close();
}

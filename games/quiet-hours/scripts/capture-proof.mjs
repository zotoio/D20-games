#!/usr/bin/env node
/**
 * Quiet Hours v2 proof captures:
 * - one frame per stage with the goal line visible
 * - 1080p60 desktop playthrough with audio
 * - portrait playthrough
 * - 60 s audio capture
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { BASE_URL, CHROME_ARGS, ROOT, findChrome, startPreviewServer } from "./lib.mjs";

const FFMPEG = process.env.FFMPEG ?? "/tmp/ffmpeg-static/ffmpeg-7.0.2-amd64-static/ffmpeg";
const MEDIA = path.join(ROOT, "artifacts", "media");
const QA = path.join(ROOT, "artifacts", "qa");
const STAGES = [
  ["unquiet_bed", "Follow the breeze to the window."],
  ["crowded_table", "Set down what can wait."],
  ["dark_hall", "Light a window for someone awake."],
  ["storm_pane", "Breathe, and let the rain ease."],
  ["open_door", "Walk into the morning."],
];
const STAGE_ACTIONS = {
  unquiet_bed: ["arrive_window", "breathe", "breathe", "breathe"],
  crowded_table: ["place_0", "place_1", "place_2", "place_3"],
  dark_hall: ["light_0", "light_1", "light_2"],
  storm_pane: ["breathe", "breathe", "breathe", "breathe"],
  open_door: ["walk_out"],
};

fs.mkdirSync(MEDIA, { recursive: true });
fs.mkdirSync(QA, { recursive: true });

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: "inherit" });
    proc.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

function writeBase64(b64, dest) {
  if (!b64 || b64.length < 32) throw new Error(`capture payload too small for ${dest}: ${b64?.length ?? 0}`);
  fs.writeFileSync(dest, Buffer.from(b64, "base64"));
}

async function clickAction(page, actionId, touch) {
  const pt = await page.evaluate(
    (aid) => window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("action", undefined, aid),
    actionId,
  );
  if (!pt) throw new Error(`missing action ${actionId}`);
  if (touch) await page.touchscreen.tap(pt.x, pt.y);
  else await page.mouse.click(pt.x, pt.y);
}

async function playStage(page, id, touch = false) {
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.setDrawProgress(1);
    window.__GAME_TEST_HOOKS__.app.engine.dismissHelpIntro();
  });
  await page.waitForFunction((sceneId) => window.__GAME_TEST_HOOKS__.getDiagnostics().sceneId === sceneId, id, {
    timeout: 8000,
  });
  await page.waitForTimeout(700);
  for (const actionId of STAGE_ACTIONS[id]) {
    await clickAction(page, actionId, touch);
    await page.waitForTimeout(280);
  }
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.engine.snapshot().chapterComplete, null, {
    timeout: 8000,
  });
  await page.waitForTimeout(1300);
}

async function startCanvasCapture(page, width, height) {
  await page.evaluate(
    ({ width: w, height: h }) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      const paper = document.getElementById("paper-gl");
      const ink = document.getElementById("scene-ink");
      let live = true;
      const draw = () => {
        if (!live || !ctx) return;
        ctx.fillStyle = "#f2ece1";
        ctx.fillRect(0, 0, w, h);
        if (paper) ctx.drawImage(paper, 0, 0, w, h);
        if (ink) ctx.drawImage(ink, 0, 0, w, h);
        const title = document.querySelector(".scene-whisper-title")?.textContent ?? "";
        const goal = document.querySelector(".stage-goal-line")?.textContent ?? "";
        ctx.fillStyle = "rgba(242,236,225,0.72)";
        ctx.fillRect(24, 20, Math.min(w - 48, 720), 78);
        ctx.fillStyle = "#2a241c";
        ctx.font = "700 28px sans-serif";
        ctx.fillText(title, 40, 52);
        ctx.font = "500 22px sans-serif";
        ctx.fillText(goal, 40, 82);
        requestAnimationFrame(draw);
      };
      draw();
      const stream = canvas.captureStream(60);
      const audio = window.__GAME_TEST_HOOKS__.app.audio.getCaptureStream();
      if (audio) {
        for (const track of audio.getAudioTracks()) stream.addTrack(track);
      }
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : "video/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
      const chunks = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      window.__QH_CAPTURE__ = {
        stop: () =>
          new Promise((resolve, reject) => {
            live = false;
            rec.onerror = () => reject(new Error("capture failed"));
            rec.onstop = async () => {
              const blob = new Blob(chunks, { type: mime });
              const buf = new Uint8Array(await blob.arrayBuffer());
              let binary = "";
              const step = 0x8000;
              for (let i = 0; i < buf.length; i += step) {
                binary += String.fromCharCode(...buf.subarray(i, i + step));
              }
              resolve(btoa(binary));
            };
            rec.stop();
          }),
      };
      rec.start(250);
    },
    { width, height },
  );
}

async function stopCanvasCapture(page) {
  return page.evaluate(() => window.__QH_CAPTURE__.stop());
}

async function main() {
  const server = await startPreviewServer();
  const executablePath = findChrome();
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [...CHROME_ARGS, "--autoplay-policy=no-user-gesture-required", "--use-angle=vulkan", "--enable-gpu"],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    await page.mouse.click(40, 40);
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.manual(false);
    });

    for (const [id, goal] of STAGES) {
      await page.evaluate((sceneId) => {
        window.__GAME_TEST_HOOKS__.jumpToScene(sceneId);
        window.__GAME_TEST_HOOKS__.setDrawProgress(1);
        window.__GAME_TEST_HOOKS__.step(0.2, true);
        window.__GAME_TEST_HOOKS__.app.engine.dismissHelpIntro();
      }, id);
      await page.waitForTimeout(400);
      const shown = await page.evaluate(() => document.querySelector(".stage-goal-line")?.textContent ?? "");
      if (shown !== goal) throw new Error(`Stage ${id} goal was "${shown}"`);
      const frame = path.join(MEDIA, `stage-${id}.png`);
      await page.screenshot({ path: frame });
      fs.copyFileSync(frame, path.join(QA, `stage-${id}.png`));
    }

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.manual(false);
    });
    await page.waitForTimeout(600);
    await startCanvasCapture(page, 1920, 1080);
    const audioPromise = page.evaluate(() => window.__GAME_TEST_HOOKS__.captureAudio(60));
    for (const [id] of STAGES) {
      await playStage(page, id, false);
    }
    await page.waitForTimeout(800);
    const desktopData = await stopCanvasCapture(page);
    const desktopWebm = path.join(QA, "playthrough-1080.webm");
    writeBase64(desktopData, desktopWebm);
    const audioData = await audioPromise;
    const audioWebm = path.join(QA, "quiet-hours-60s.webm");
    writeBase64(audioData, audioWebm);

    const desktopMp4 = path.join(MEDIA, "quiet-hours-playthrough-1080p60.mp4");
    await run(FFMPEG, [
      "-y",
      "-i",
      desktopWebm,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "60",
      "-c:a",
      "aac",
      desktopMp4,
    ]);
    await run(FFMPEG, ["-y", "-i", audioWebm, "-t", "60", path.join(MEDIA, "quiet-hours-audio-60s.wav")]);
    await context.close();

    const portrait = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const ppage = await portrait.newPage();
    await ppage.goto(BASE_URL, { waitUntil: "networkidle" });
    await ppage.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    await ppage.touchscreen.tap(30, 30);
    await ppage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.manual(false);
    });
    await ppage.waitForTimeout(600);
    await startCanvasCapture(ppage, 390, 844);
    for (const [id] of STAGES) {
      await playStage(ppage, id, true);
    }
    const portraitData = await stopCanvasCapture(ppage);
    writeBase64(portraitData, path.join(MEDIA, "quiet-hours-playthrough-portrait.webm"));
    await portrait.close();

    console.log(
      JSON.stringify(
        {
          frames: STAGES.map(([id]) => `artifacts/media/stage-${id}.png`),
          desktop: "artifacts/media/quiet-hours-playthrough-1080p60.mp4",
          portrait: "artifacts/media/quiet-hours-playthrough-portrait.webm",
          audio: "artifacts/media/quiet-hours-audio-60s.wav",
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    await server.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

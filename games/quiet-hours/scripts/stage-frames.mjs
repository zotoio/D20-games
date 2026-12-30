#!/usr/bin/env node
/**
 * Per-stage proof frames at desktop (1920x1080) and portrait (390x844).
 * - `entry`: the room as you walk in, line work drawing itself with no wash yet.
 * - `resolved`: the sketch completed, washes settled.
 * Desktop resolved frames replace artifacts/media/stage-<id>.png; everything else goes to artifacts/qa.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { BASE_URL, CHROME_ARGS, ROOT, findChrome, startPreviewServer } from "./lib.mjs";

const MEDIA = path.join(ROOT, "artifacts", "media");
const QA = path.join(ROOT, "artifacts", "qa");
const STAGES = [
  ["unquiet_bed", "Follow the breeze to the window."],
  ["crowded_table", "Set down what can wait."],
  ["dark_hall", "Light a window for someone awake."],
  ["storm_pane", "Breathe, and let the rain ease."],
  ["open_door", "Walk into the morning."],
];
const SIZES = [
  { name: "1920x1080", viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, touch: false },
  { name: "390x844", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, touch: true },
];

fs.mkdirSync(MEDIA, { recursive: true });
fs.mkdirSync(QA, { recursive: true });

async function jumpToStage(page, id) {
  await page.evaluate((sceneId) => {
    const hooks = window.__GAME_TEST_HOOKS__;
    hooks.jumpToScene(sceneId);
    hooks.step(0.2, true);
    hooks.app.engine.dismissHelpIntro();
  }, id);
}

async function shoot(page, file) {
  await page.screenshot({ path: file });
}

async function captureSize(browser, size) {
  const context = await browser.newContext({
    viewport: size.viewport,
    deviceScaleFactor: size.deviceScaleFactor,
    isMobile: size.touch,
    hasTouch: size.touch,
  });
  const page = await context.newPage();
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
  if (size.touch) await page.touchscreen.tap(30, 30);
  else await page.mouse.click(40, 40);
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
    window.__GAME_TEST_HOOKS__.manual(false);
  });

  for (const [id, goal] of STAGES) {
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.setDrawProgress(null));
    await jumpToStage(page, id);
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.renderer.fpRig?.usingGlb?.() === true, null, {
      timeout: 15_000,
    });
    await page.waitForTimeout(1500);
    const shown = await page.evaluate(() => document.querySelector(".stage-goal-line")?.textContent ?? "");
    if (shown !== goal) throw new Error(`Stage ${id} goal line was "${shown}" at ${size.name}`);
    const entryFile = path.join(QA, `stage-${id}-${size.name}-entry.png`);
    await shoot(page, entryFile);

    await page.evaluate(() => window.__GAME_TEST_HOOKS__.setDrawProgress(1));
    await page.waitForTimeout(400);
    const resolvedFile =
      size.name === "1920x1080"
        ? path.join(MEDIA, `stage-${id}.png`)
        : path.join(QA, `stage-${id}-${size.name}-resolved.png`);
    await shoot(page, resolvedFile);
    console.log(`captured ${id} ${size.name}`);
  }
  await context.close();
}

async function main() {
  const server = await startPreviewServer();
  const browser = await chromium.launch({
    headless: true,
    executablePath: findChrome(),
    args: [...CHROME_ARGS, "--autoplay-policy=no-user-gesture-required", "--use-angle=vulkan", "--enable-gpu"],
  });
  try {
    for (const size of SIZES) {
      await captureSize(browser, size);
    }
  } finally {
    await browser.close();
    await server.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

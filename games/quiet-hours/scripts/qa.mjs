#!/usr/bin/env node
/**
 * Playwright QA for Quiet Hours v2: boot, five stages, dawn, GPU leak, mobile thumbstick.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { BASE_URL, CHROME_ARGS, HOST, ROOT, findChrome, startPreviewServer } from "./lib.mjs";

const QA_DIR = path.join(ROOT, "artifacts", "qa");
const MEDIA_DIR = path.join(ROOT, "artifacts", "media");
fs.mkdirSync(QA_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

const STAGES = ["unquiet_bed", "crowded_table", "dark_hall", "storm_pane", "open_door"];

async function run() {
  const server = await startPreviewServer();
  const executablePath = findChrome();
  const browser = await chromium.launch({ headless: true, executablePath, args: CHROME_ARGS });
  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("request", (req) => {
      const url = req.url();
      if (!url.startsWith(`http://${HOST}`) && !url.startsWith("data:") && !url.startsWith("blob:")) {
        externalRequests.push(url);
      }
    });

    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.manual(true);
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });

    const initial = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(initial.graphicsQuality, "ultra");
    assert.equal(initial.gpu.webglActive, true);
    await page.screenshot({ path: path.join(QA_DIR, "01-title.png") });

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.setDrawProgress(null);
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });

    for (const id of STAGES) {
      await page.evaluate((sceneId) => {
        window.__GAME_TEST_HOOKS__.jumpToScene(sceneId);
        window.__GAME_TEST_HOOKS__.setDrawProgress(1);
        window.__GAME_TEST_HOOKS__.step(1.2, true);
      }, id);
      const goal = await page.evaluate(() => document.querySelector(".stage-goal-line")?.textContent ?? "");
      assert.ok(goal.length > 8, `Stage ${id} missing goal line`);
      await page.screenshot({ path: path.join(QA_DIR, `stage-${id}.png`) });
      fs.copyFileSync(path.join(QA_DIR, `stage-${id}.png`), path.join(MEDIA_DIR, `stage-${id}.png`));
    }

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.playFullBranch();
      window.__GAME_TEST_HOOKS__.step(0.8, true);
    });
    const ending = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(ending.activeEnding, "dawn");
    await page.screenshot({ path: path.join(QA_DIR, "07-ending-dawn.png") });

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("unquiet_bed");
      window.__GAME_TEST_HOOKS__.app.engine.openModal("journal");
    });
    const journalText = await page.evaluate(() => document.querySelector(".modal-card")?.textContent ?? "");
    assert.ok(journalText.includes("Why this chapter"));

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.openModal("none");
      window.__GAME_TEST_HOOKS__.jumpToScene("unquiet_bed");
      window.__GAME_TEST_HOOKS__.recreateRenderer();
      window.__GAME_TEST_HOOKS__.step(0.4, true);
    });
    const gpuBefore = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().gpu);
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.recreateRenderer();
        window.__GAME_TEST_HOOKS__.step(0.4, true);
      });
    }
    const gpuAfter = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().gpu);
    assert.deepEqual(gpuAfter, gpuBefore);

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("crowded_table");
      window.__GAME_TEST_HOOKS__.completeCurrentStage();
      window.__GAME_TEST_HOOKS__.commitChoice("continue");
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    await page.evaluate(() => localStorage.setItem("quiet-hours/save-v2", "{bad-json!!!"));
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    assert.equal(await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().sceneId), "unquiet_bed");
    await context.close();

    const touchCtx = await browser.newContext({
      viewport: { width: 390, height: 780 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const tpage = await touchCtx.newPage();
    tpage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`[touch] ${msg.text()}`);
    });
    tpage.on("pageerror", (err) => pageErrors.push(`[touch] ${String(err)}`));
    await tpage.goto(BASE_URL, { waitUntil: "networkidle" });
    await tpage.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.manual(true);
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.step(1.3, true);
    });
    assert.equal(await tpage.locator(".fp-thumbstick").isVisible(), true);
    await tpage.screenshot({ path: path.join(QA_DIR, "11-mobile-viewport.png") });
    await touchCtx.close();

    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(externalRequests, [], `External requests: ${externalRequests.join("; ")}`);
    console.log("[qa] Quiet Hours v2 QA PASSED");
  } finally {
    await browser.close();
    await server.stop();
  }
}

run().catch((err) => {
  console.error("[qa] FAILED:", err);
  process.exitCode = 1;
});

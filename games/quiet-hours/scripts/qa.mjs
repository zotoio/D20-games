#!/usr/bin/env node
/**
 * Playwright WebGL QA & showcase screenshot runner for Quiet Hours.
 * Verifies:
 *  - Clean boot on 127.0.0.1:5207 with zero console/page errors & zero external network requests
 *  - Ultra graphics quality default & live WebGL cotton-paper + gouache + charcoal ink rendering
 *  - Visual fidelity across all 4 emotional states (overbooked, dissociated, unspoken_storm, grounded)
 *  - Borrowed Hours Nora rewind memory mutation in live UI
 *  - All 4 distinct endings reachable end-to-end
 *  - localStorage save/resume across page reload + corrupted storage resilience
 *  - Accessibility toggles (Dyslexia font, High-Contrast Ink, Reduced Motion) + 390x780 mobile fit
 *  - GPU resource leak check across renderer dispose/recreate cycles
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

async function readCompositeStats(page) {
  return page.evaluate(() => {
    const glCanvas = document.querySelector("#paper-gl");
    const inkCanvas = document.querySelector("#scene-ink");
    if (!glCanvas || !inkCanvas) return null;
    const probe = document.createElement("canvas");
    probe.width = 160;
    probe.height = 100;
    const ctx = probe.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(glCanvas, 0, 0, 160, 100);
    ctx.drawImage(inkCanvas, 0, 0, 160, 100);
    const { data } = ctx.getImageData(0, 0, 160, 100);
    let sum = 0;
    let sumSq = 0;
    let nonZero = 0;
    for (let i = 0; i < data.length; i += 4) {
      const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      sum += lum;
      sumSq += lum * lum;
      if (lum > 0.02) nonZero++;
    }
    const n = data.length / 4;
    const mean = sum / n;
    const variance = Math.max(0, sumSq / n - mean * mean);
    return { mean, stdDev: Math.sqrt(variance), coverage: nonZero / n };
  });
}

async function run() {
  const server = await startPreviewServer();
  const executablePath = findChrome();
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: CHROME_ARGS,
  });

  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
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
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 15_000 });

    // Switch to manual deterministic stepping for crisp QA frames
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.manual(true);
      window.__GAME_TEST_HOOKS__.step(0.6, true);
    });

    const initial = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(initial.graphicsQuality, "ultra", "Default graphics quality must be ultra");
    assert.equal(initial.textDensity, "minimal", "Default textDensity must be minimal");
    assert.ok(
      initial.stageCoverage.stageHeightRatio >= 0.65,
      `Minimal layout must give >=65% viewport height to canvas, got ${initial.stageCoverage.stageHeightRatio}`,
    );
    assert.equal(initial.gpu.webglActive, true, "WebGL cotton-paper shader must be active");
    assert.equal(initial.gpu.programs, 1, "Expected 1 WebGL program");
    assert.ok(initial.audio.reactivity.breath > 0, "Pre-unlock synthetic coastal breath must stay alive");

    // 1. Title screen screenshot + welcoming entry, care note & canvas touch-action verification
    await page.mouse.move(480, 320);
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.2, true));
    await page.screenshot({ path: path.join(QA_DIR, "01-title.png") });
    const titleStats = await readCompositeStats(page);
    assert.ok(titleStats && titleStats.coverage > 0.9 && titleStats.stdDev > 0.015, `Title canvas looked blank: ${JSON.stringify(titleStats)}`);
    const titleUx = await page.evaluate(() => ({
      touchAction: getComputedStyle(document.querySelector("#scene-ink")).touchAction,
      hasCareNote: Boolean(document.querySelector(".care-note")),
    }));
    assert.equal(titleUx.touchAction, "none", "Interactive ink canvas must set touch-action: none for mobile");
    assert.equal(titleUx.hasCareNote, true, "Title screen must show the gentle care & support note");

    // Click "Step inside" to unlock live WebAudio AnalyserNode & enter Act I smoothly
    await page.click(".enter-btn");
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.invokeAction("toggle_selected");
      window.__GAME_TEST_HOOKS__.step(0.8, true);
    });

    // Verify live WebAudio AnalyserNode reactivity & emotive music bus
    const afterStart = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(afterStart.audioRunning, true, "WebAudio must unlock on Step inside click");
    assert.equal(afterStart.audio.analyserAttached, true, "Live WebAudio AnalyserNode must be attached to master bus");
    assert.equal(afterStart.audio.musicBusActive, true, "Emotive music bus must be active after unlock");
    assert.ok(afterStart.audio.activeKey.length > 0, "Adaptive harmonic key must be active");
    assert.ok(
      afterStart.audio.reactivity.bass >= 0 && afterStart.audio.reactivity.bass <= 1 && afterStart.audio.reactivity.breath > 0,
      `AudioReactivityFrame out of bounds: ${JSON.stringify(afterStart.audio.reactivity)}`,
    );

    // Verify unobtrusive corner glyph opens soft feathered mist menu with Text Density & quiet note
    await page.click(".corner-menu-btn");
    await page.click('[data-density-opt="balanced"]');
    assert.equal(await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().textDensity), "balanced");
    await page.click('[data-density-opt="full"]');
    assert.equal(await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().textDensity), "full");
    await page.click('[data-density-opt="minimal"]');
    assert.equal(await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().textDensity), "minimal");
    const menuHasCare = await page.evaluate(() => Boolean(document.querySelector(".mist-menu .care-note")));
    assert.equal(menuHasCare, true, "Corner mist menu must preserve A quiet note");
    await page.click(".corner-menu-btn");

    // Test "Read more" inline expand toggle in minimal mode, then collapse back
    const hasReadMore = await page.evaluate(() => Boolean(document.querySelector(".read-more-btn")));
    assert.equal(hasReadMore, true, "Minimal mode must expose subtle Read more toggle");
    await page.click(".read-more-btn");
    const expandedDensity = await page.evaluate(() => document.querySelector(".desk")?.getAttribute("data-density"));
    assert.equal(expandedDensity, "full", "Clicking Read more must expand beat to full prose");
    await page.click(".read-more-btn");
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.2, true));

    // Gentle analogue mouse glide + off-target open-paper click (spawns guiding charcoal filament + musical nudge)
    await page.mouse.move(420, 320);
    await page.mouse.click(96, 130);
    await page.mouse.move(620, 360, { steps: 5 });
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.18, true));

    // 2. Act I · Overbooked (The Booked Floor — expanded charcoal sketchbook + sleek minimal strip)
    const act1Stats = await readCompositeStats(page);
    assert.ok(act1Stats && act1Stats.mean > 0.08 && act1Stats.stdDev > 0.03, `Act 1 frame stats weak: ${JSON.stringify(act1Stats)}`);
    await page.screenshot({ path: path.join(QA_DIR, "02-act1-booked-floor.png") });
    fs.copyFileSync(path.join(QA_DIR, "02-act1-booked-floor.png"), path.join(MEDIA_DIR, "act1-booked-floor.png"));

    // 3. Act III · Dissociated (Switchboard City — cross-wired protective detours)
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("switchboard_city", "dissociated");
      window.__GAME_TEST_HOOKS__.invokeAction("wire_detour");
      window.__GAME_TEST_HOOKS__.step(0.6, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "03-act2-switchboard-city.png") });
    fs.copyFileSync(path.join(QA_DIR, "03-act2-switchboard-city.png"), path.join(MEDIA_DIR, "act2-switchboard-city.png"));

    // 4. Act IV · Unspoken Storm (The Unreliable Lighthouse volumetric Fresnel beam)
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("unreliable_lighthouse", "unspoken_storm");
      window.__GAME_TEST_HOOKS__.step(0.6, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "04-act3-unreliable-lighthouse.png") });
    fs.copyFileSync(path.join(QA_DIR, "04-act3-unreliable-lighthouse.png"), path.join(MEDIA_DIR, "act3-unreliable-lighthouse.png"));

    // 5. Act IV · Echo Cartographer glowing multi-ring contours in Unspoken Storm
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("echo_cartographer", "unspoken_storm");
      window.__GAME_TEST_HOOKS__.invokeAction("shout");
      window.__GAME_TEST_HOOKS__.step(0.35, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "05-act4-echo-cartographer.png") });
    fs.copyFileSync(path.join(QA_DIR, "05-act4-echo-cartographer.png"), path.join(MEDIA_DIR, "act4-echo-cartographer.png"));

    // 6. Act V · Borrowed Hours — verify Nora remembers Mara's rewind live
    const borrowedCheck = await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("borrowed_hours");
      window.__GAME_TEST_HOOKS__.step(0.4, true);
      const before = window.__GAME_TEST_HOOKS__.app.engine.snapshot().liveDialogue.find((d) => d.speaker === "nora")?.text;
      window.__GAME_TEST_HOOKS__.invokeAction("rewind_15m");
      window.__GAME_TEST_HOOKS__.step(0.4, true);
      const after = window.__GAME_TEST_HOOKS__.app.engine.snapshot().liveDialogue.find((d) => d.speaker === "nora")?.text;
      return { before, after, diag: window.__GAME_TEST_HOOKS__.getDiagnostics() };
    });
    assert.ok(borrowedCheck.before && borrowedCheck.after && borrowedCheck.before !== borrowedCheck.after, "Nora's line must mutate after rewind");
    assert.equal(borrowedCheck.diag.noraRewinds, 1, "Nora rewind counter must increment");
    await page.screenshot({ path: path.join(QA_DIR, "06-act5-borrowed-hours.png") });
    fs.copyFileSync(path.join(QA_DIR, "06-act5-borrowed-hours.png"), path.join(MEDIA_DIR, "act5-borrowed-hours.png"));

    // 7. Full playthroughs for ALL 4 endings
    const endingResults = {};
    for (const branch of ["borrowed_loop", "quiet_fracture", "honest_morning", "shared_harbour"]) {
      const diag = await page.evaluate((b) => {
        window.__GAME_TEST_HOOKS__.playFullBranch(b);
        window.__GAME_TEST_HOOKS__.step(0.5, true);
        return window.__GAME_TEST_HOOKS__.getDiagnostics();
      }, branch);
      assert.equal(diag.activeEnding, branch, `In-browser branch ${branch} resolved to ${diag.activeEnding}`);
      assert.equal(diag.audio.activeEmotion, "grounded", `Ending ${branch} must resolve audio to gentle grounded bed`);
      endingResults[branch] = {
        truths: diag.truthsSpoken,
        debts: diag.debtsSettled,
        borrowed: diag.hoursBorrowed,
        reunited: diag.halvesReunited,
      };
    }

    // 8. Ending screen screenshot (Grounded Sage/Ochre — The Shared Harbour) + care note check
    const endingHasCareNote = await page.evaluate(() => Boolean(document.querySelector(".care-note")));
    assert.equal(endingHasCareNote, true, "Ending screen must display the gentle care & support note");
    await page.screenshot({ path: path.join(QA_DIR, "07-ending-shared-harbour.png") });
    fs.copyFileSync(path.join(QA_DIR, "07-ending-shared-harbour.png"), path.join(MEDIA_DIR, "ending-shared-harbour.png"));

    // 9. Open Branching Memory Journal & Chapter Map overlays — verify zero moral-spoiling stance tags
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("symmetry_thief");
      window.__GAME_TEST_HOOKS__.step(0.3, true);
      window.__GAME_TEST_HOOKS__.app.engine.openModal("journal");
    });
    const journalText = await page.evaluate(() => document.querySelector(".modal-card")?.textContent ?? "");
    assert.ok(!/\[(HONEST|AVOIDANT|SPLIT|RECONCILED)\]/.test(journalText), `Journal leaked stance tags: ${journalText}`);
    await page.screenshot({ path: path.join(QA_DIR, "08-memory-journal.png") });

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.openModal("chapters");
    });
    const chapterText = await page.evaluate(() => document.querySelector(".modal-card")?.textContent ?? "");
    assert.ok(!/· (honest|avoidant|split|reconciled)/i.test(chapterText), `Chapter Map leaked stance tags: ${chapterText}`);
    await page.screenshot({ path: path.join(QA_DIR, "09-chapter-map.png") });

    // Verify Settings modal exposes Ambient Intensity control and gentle care note
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.openModal("settings");
    });
    const settingsCheck = await page.evaluate(() => ({
      hasAmbientSlider: Boolean(document.querySelector('input[aria-label="Ambient intensity"]')),
      hasCareNote: Boolean(document.querySelector(".mist-sheet .care-note")),
    }));
    assert.equal(settingsCheck.hasAmbientSlider, true, "Settings modal must expose Ambient intensity slider");
    assert.equal(settingsCheck.hasCareNote, true, "Settings modal must include the gentle care note");

    // 10. Accessibility mode: High-Contrast Ink + Dyslexia font + Reduced Motion
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.openModal("none");
      window.__GAME_TEST_HOOKS__.app.engine.updateSettings({
        highContrastInk: true,
        dyslexiaFont: true,
        reducedMotion: true,
      });
      window.__GAME_TEST_HOOKS__.step(0.4, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "10-accessibility-high-contrast.png") });
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.updateSettings({
        highContrastInk: false,
        dyslexiaFont: false,
        reducedMotion: false,
      });
    });

    // 11. GPU dispose() / restart memory leak check across 4 restarts
    const gpuBefore = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().gpu);
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.recreateRenderer();
        window.__GAME_TEST_HOOKS__.step(0.2, true);
      });
    }
    const gpuAfter = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().gpu);
    assert.deepEqual(gpuAfter, gpuBefore, `GPU resource drift after restarts: before=${JSON.stringify(gpuBefore)} after=${JSON.stringify(gpuAfter)}`);

    // 12. localStorage save/resume persistence across reload + corrupted save resilience
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("tide_ledger");
      window.__GAME_TEST_HOOKS__.commitChoice("settle_the_ledger");
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 25_000 });
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.manual(true));
    const resumed = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(resumed.sceneId, "unreliable_lighthouse", "Reload should resume on next scene after saved Tide Ledger");

    // Corrupt localStorage and verify clean fallback with zero errors
    await page.evaluate(() => {
      localStorage.setItem("quiet-hours/save-v1", "{corrupted-json!!!");
      localStorage.setItem("quiet-hours/settings-v1", '{"graphicsQuality":"hacked","textDensity":"verbose"}');
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 25_000 });
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.manual(true));
    const recovered = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(recovered.sceneId, "booked_floor", "Corrupted save should fall back cleanly to booked_floor");
    assert.equal(recovered.graphicsQuality, "ultra", "Corrupted settings should fall back to ultra");
    assert.equal(recovered.textDensity, "minimal", "Corrupted textDensity should fall back to minimal");

    // 13. Mobile viewport fit check (390x780)
    await page.setViewportSize({ width: 390, height: 780 });
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.manual(true);
      window.__GAME_TEST_HOOKS__.app.resize();
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.step(0.4, true);
    });
    const mobileStats = await readCompositeStats(page);
    assert.ok(mobileStats && mobileStats.mean > 0.1 && mobileStats.coverage > 0.85, `Mobile canvas rendered blank: ${JSON.stringify(mobileStats)}`);
    await page.screenshot({ path: path.join(QA_DIR, "11-mobile-viewport.png") });

    assert.deepEqual(consoleErrors, [], `Console errors detected: ${consoleErrors.join("; ")}`);
    assert.deepEqual(pageErrors, [], `Page errors detected: ${pageErrors.join("; ")}`);
    assert.deepEqual(externalRequests, [], `External network requests detected: ${externalRequests.join("; ")}`);

    console.log("[qa] Quiet Hours WebGL QA PASSED:");
    console.log("  - Ultra default WebGL renderer:", JSON.stringify(gpuAfter));
    console.log("  - 4 endings verified in-browser:", JSON.stringify(endingResults));
    console.log("  - Screenshots saved to artifacts/qa/ (11) and artifacts/media/ (6)");
  } finally {
    await browser.close();
    await server.stop();
  }
}

run().catch((err) => {
  console.error("[qa] FAILED:", err);
  process.exitCode = 1;
});

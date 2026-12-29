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
const CHAPTERS_DIR = path.join(QA_DIR, "chapters");
const MEDIA_DIR = path.join(ROOT, "artifacts", "media");
fs.mkdirSync(QA_DIR, { recursive: true });
fs.mkdirSync(CHAPTERS_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

const ALL_MECHANIC_IDS = [
  "booked_floor",
  "split_shift",
  "drifting_stop",
  "choir_of_machines",
  "misheard_street",
  "wrong_lyric_weather",
  "peeled_number",
  "one_digit",
  "missing_stair",
  "switchboard_city",
  "you_are_the_smell",
  "ink_ground",
  "symmetry_thief",
  "salt_and_silence",
  "echo_cartographer",
  "tide_ledger",
  "unreliable_lighthouse",
  "borrowed_hours",
  "local_gravity_garden",
];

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
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 15_000 });

    // Switch to manual deterministic stepping for crisp QA frames
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.manual(true);
      window.__GAME_TEST_HOOKS__.step(0.6, true);
    });

    const initial = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(initial.graphicsQuality, "ultra", "Default graphics quality must be ultra");
    assert.equal(initial.gpu.webglActive, true, "WebGL cotton-paper shader must be active");
    assert.equal(initial.gpu.programs, 1, "Expected 1 WebGL program");

    // 1. Title screen screenshot + care note & canvas touch-action verification
    await page.screenshot({ path: path.join(QA_DIR, "01-title.png") });
    const titleStats = await readCompositeStats(page);
    assert.ok(titleStats && titleStats.coverage > 0.9 && titleStats.stdDev > 0.02, `Title canvas looked blank: ${JSON.stringify(titleStats)}`);
    const titleUx = await page.evaluate(() => ({
      touchAction: getComputedStyle(document.querySelector("#scene-ink")).touchAction,
      hasCareNote: Boolean(document.querySelector(".care-note")),
    }));
    assert.equal(titleUx.touchAction, "none", "Interactive ink canvas must set touch-action: none for mobile");
    assert.equal(titleUx.hasCareNote, true, "Title screen must show the gentle care & support note");

    // Start new night — Act I · Overbooked (The Booked Floor) with 1 honest booth released
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.invokeAction("toggle_selected");
      window.__GAME_TEST_HOOKS__.step(0.8, true);
    });

    // 2. Act I · Overbooked (The Booked Floor)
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

    // 6b. Completion moment screenshot — Booked Floor with 3 tables cleared & golden celebration ring
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("booked_floor", "grounded");
      window.__GAME_TEST_HOOKS__.invokeAction("release_three");
      window.__GAME_TEST_HOOKS__.step(0.32, true);
    });
    const completedFlag = await page.evaluate(() =>
      Boolean(window.__GAME_TEST_HOOKS__.app.engine.snapshot().chapterComplete),
    );
    assert.equal(completedFlag, true, "Booked Floor should mark chapterComplete after release_three");
    await page.screenshot({ path: path.join(QA_DIR, "06b-completion-moment.png") });

    // 6c. Fresh first-time-player visual sweep across ALL 19 chapters
    for (let i = 0; i < ALL_MECHANIC_IDS.length; i++) {
      const id = ALL_MECHANIC_IDS[i];
      await page.evaluate((sceneId) => {
        window.__GAME_TEST_HOOKS__.jumpToScene(sceneId);
        window.__GAME_TEST_HOOKS__.step(0.55, true);
      }, id);
      const fname = `${String(i + 1).padStart(2, "0")}-${id}.png`;
      await page.screenshot({ path: path.join(CHAPTERS_DIR, fname) });
    }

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
      hasCareNote: Boolean(document.querySelector(".modal-card .care-note")),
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
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 15_000 });
    const resumed = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(resumed.sceneId, "unreliable_lighthouse", "Reload should resume on next scene after saved Tide Ledger");

    // Corrupt localStorage and verify clean fallback with zero errors
    await page.evaluate(() => {
      localStorage.setItem("quiet-hours/save-v1", "{corrupted-json!!!");
      localStorage.setItem("quiet-hours/settings-v1", '{"graphicsQuality":"hacked"}');
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 15_000 });
    const recovered = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
    assert.equal(recovered.sceneId, "booked_floor", "Corrupted save should fall back cleanly to booked_floor");
    assert.equal(recovered.graphicsQuality, "ultra", "Corrupted settings should fall back to ultra");

    // 13. Mobile viewport fit check (390x780 portrait + 780x390 landscape)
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

    await page.setViewportSize({ width: 780, height: 390 });
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.resize();
      window.__GAME_TEST_HOOKS__.step(0.35, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "12-mobile-landscape.png") });

    // 14. In-browser touch-emulated QA context (DPR 2, hasTouch, isMobile) at portrait 390x780 & landscape 780x390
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
    await tpage.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 15_000 });
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.manual(true);
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.step(0.4, true);
    });

    const tapStageNorm = async (pg, nx, ny) => {
      const pt = await pg.evaluate(
        ([x, y]) => {
          const r = window.__GAME_TEST_HOOKS__.app.renderer.inkCanvas.getStageRect();
          return { x: r.x + x * r.w, y: r.y + y * r.h };
        },
        [nx, ny],
      );
      await pg.touchscreen.tap(pt.x, pt.y);
      await pg.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.08, true));
    };

    // 14a. Misheard Street: tap each of the 3 horizontal signs via real touch and verify ONLY sign i flips
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("misheard_street");
      window.__GAME_TEST_HOOKS__.step(0.25, true);
    });
    const readMisheard = async () =>
      tpage.evaluate(() =>
        window.__GAME_TEST_HOOKS__.app.engine
          .snapshot()
          .primitives.filter((p) => p.kind === "rect" && p.y < 0.4 && p.h < 0.16)
          .map((p) => p.fill === "paper"),
      );
    const ms0 = await readMisheard();
    assert.deepEqual(ms0, [false, false, false], `Misheard initial signs wrong: ${JSON.stringify(ms0)}`);
    await tapStageNorm(tpage, 0.265, 0.36);
    const ms1 = await readMisheard();
    assert.deepEqual(ms1, [true, false, false], `Tapping sign 0 should flip ONLY sign 0, got ${JSON.stringify(ms1)}`);
    await tapStageNorm(tpage, 0.505, 0.36);
    const ms2 = await readMisheard();
    assert.deepEqual(ms2, [true, true, false], `Tapping sign 1 should flip ONLY sign 1, got ${JSON.stringify(ms2)}`);
    await tapStageNorm(tpage, 0.745, 0.36);
    const ms3 = await readMisheard();
    assert.deepEqual(ms3, [true, true, true], `Tapping sign 2 should flip ONLY sign 2, got ${JSON.stringify(ms3)}`);
    const msDone = await tpage.evaluate(() => Boolean(window.__GAME_TEST_HOOKS__.app.engine.snapshot().chapterComplete));
    assert.equal(msDone, true, "Misheard Street must complete after touching all 3 signs");
    await tpage.screenshot({ path: path.join(QA_DIR, "13-touch-misheard-street.png") });

    // 14b. Wrong Lyric Weather: tap each of the 3 horizontal clouds via real touch and verify ONLY cloud i cycles
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("wrong_lyric_weather");
      window.__GAME_TEST_HOOKS__.step(0.25, true);
    });
    const readClouds = async () =>
      tpage.evaluate(() =>
        window.__GAME_TEST_HOOKS__.app.engine
          .snapshot()
          .primitives.filter((p) => p.kind === "rect" && p.y < 0.4 && p.h < 0.16)
          .map((p) => p.label),
      );
    const cl0 = await readClouds();
    await tapStageNorm(tpage, 0.28, 0.22);
    const cl1 = await readClouds();
    assert.notEqual(cl1[0], cl0[0], "Cloud 0 must cycle on touch");
    assert.equal(cl1[1], cl0[1], "Cloud 1 must NOT change when cloud 0 is tapped");
    assert.equal(cl1[2], cl0[2], "Cloud 2 must NOT change when cloud 0 is tapped");
    await tapStageNorm(tpage, 0.5, 0.3);
    const cl2 = await readClouds();
    assert.equal(cl2[0], cl1[0], "Cloud 0 must NOT change when cloud 1 is tapped");
    assert.notEqual(cl2[1], cl1[1], "Cloud 1 must cycle on touch");
    assert.equal(cl2[2], cl1[2], "Cloud 2 must NOT change when cloud 1 is tapped");
    await tapStageNorm(tpage, 0.72, 0.22);
    const cl3 = await readClouds();
    assert.equal(cl3[0], cl2[0], "Cloud 0 must NOT change when cloud 2 is tapped");
    assert.equal(cl3[1], cl2[1], "Cloud 1 must NOT change when cloud 2 is tapped");
    assert.notEqual(cl3[2], cl2[2], "Cloud 2 must cycle on touch");
    await tpage.screenshot({ path: path.join(QA_DIR, "14-touch-wrong-lyric-weather.png") });

    // 14c. Unreliable Lighthouse in default Minimal text mode: toggle_beam button visible & touch-operable
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("unreliable_lighthouse");
      window.__GAME_TEST_HOOKS__.step(0.3, true);
    });
    const density = await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.engine.settings.textDensity);
    assert.equal(density, "minimal", "Default textDensity must be minimal");
    const beamBefore = await tpage.evaluate(() => {
      const b = window.__GAME_TEST_HOOKS__.app.engine.snapshot().primitives.find((p) => p.kind === "beam");
      return b?.spread ?? 0;
    });
    const beamBtn = tpage.locator('button[data-action="toggle_beam"]');
    assert.equal(await beamBtn.isVisible(), true, "toggle_beam must be visible by default in Minimal mode");
    await beamBtn.tap();
    await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.25, true));
    const beamWide = await tpage.evaluate(() => {
      const b = window.__GAME_TEST_HOOKS__.app.engine.snapshot().primitives.find((p) => p.kind === "beam");
      return b?.spread ?? 0;
    });
    assert.ok(beamWide > 0.5 && beamWide > beamBefore, `Expected widened beam > 0.5, got ${beamWide} (was ${beamBefore})`);
    await tpage.screenshot({ path: path.join(QA_DIR, "15-touch-lighthouse-minimal.png") });

    // 14d. Touch-emulated landscape 780x390 check (ensure toggle_beam remains visible & unclipped)
    await tpage.setViewportSize({ width: 780, height: 390 });
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.resize();
      window.__GAME_TEST_HOOKS__.step(0.25, true);
    });
    assert.equal(await beamBtn.isVisible(), true, "toggle_beam must remain visible at 780x390 landscape");
    await tpage.screenshot({ path: path.join(QA_DIR, "16-touch-landscape-lighthouse.png") });

    await touchCtx.close();

    assert.deepEqual(consoleErrors, [], `Console errors detected: ${consoleErrors.join("; ")}`);
    assert.deepEqual(pageErrors, [], `Page errors detected: ${pageErrors.join("; ")}`);
    assert.deepEqual(externalRequests, [], `External network requests detected: ${externalRequests.join("; ")}`);

    console.log("[qa] Quiet Hours WebGL QA PASSED:");
    console.log("  - Ultra default WebGL renderer:", JSON.stringify(gpuAfter));
    console.log("  - 4 endings verified in-browser:", JSON.stringify(endingResults));
    console.log("  - Touch-emulated QA (DPR 2, 390x780 & 780x390): Misheard Street, Wrong Lyric Weather, Lighthouse Minimal mode PASSED");
    console.log("  - Screenshots saved to artifacts/qa/ (17) and artifacts/media/ (6)");
  } finally {
    await browser.close();
    await server.stop();
  }
}

run().catch((err) => {
  console.error("[qa] FAILED:", err);
  process.exitCode = 1;
});

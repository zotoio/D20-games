#!/usr/bin/env node
/**
 * Playwright Realtime 3D First-Person WebGL QA & showcase capture runner for Quiet Hours.
 * Verifies:
 *  - Clean boot on 127.0.0.1:5207 with zero console/page errors & zero external network requests
 *  - Ultra 3D Three.js charcoal-on-cotton-paper shader rendering + self-drawing reveal progression
 *  - Real 3D raycast touchscreen.tap isolation on Misheard Street (signs 0,1,2), Wrong Lyric Weather (clouds 0,1,2),
 *    and The Unreliable Lighthouse diegetic 3D lens lever (toggle_beam) in default Minimal text mode
 *  - Completion bloom + short charcoal-drawn insight line for chapter meaning
 *  - Mobile portrait (390x780) & landscape (780x390) touch-emulated QA (DPR 2) + feathered virtual thumbstick
 *  - All 4 endings, Memory Ledger (whyMechanic/hopefulMessage), Chapter Map, Accessibility, Save/Recovery
 *  - GPU resource leak check across 4 renderer dispose/recreate cycles
 *  - Frame timing report (avgMs, fps, drawCalls, triangles) + 12s WebM/MP4 gameplay capture
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { BASE_URL, CHROME_ARGS, HOST, ROOT, findChrome, startPreviewServer } from "./lib.mjs";

const QA_DIR = path.join(ROOT, "artifacts", "qa");
const MEDIA_DIR = path.join(ROOT, "artifacts", "media");
const VIDEO_TMP_DIR = path.join(QA_DIR, "_video_tmp");
fs.mkdirSync(QA_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.rmSync(VIDEO_TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(VIDEO_TMP_DIR, { recursive: true });

async function readFrameStats(page) {
  return page.evaluate(() => {
    const gl = document.querySelector("#paper-gl");
    if (!gl) return null;
    const probe = document.createElement("canvas");
    probe.width = 160;
    probe.height = 90;
    const ctx = probe.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(gl, 0, 0, 160, 90);
    const { data } = ctx.getImageData(0, 0, 160, 90);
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
    return { mean, stdDev: Math.sqrt(Math.max(0, sumSq / n - mean * mean)), coverage: nonZero / n };
  });
}

async function run() {
  const server = await startPreviewServer();
  const executablePath = findChrome();
  const browser = await chromium.launch({ headless: true, executablePath, args: CHROME_ARGS });

  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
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
    assert.equal(initial.graphicsQuality, "ultra", "Default graphics quality must be ultra");
    assert.equal(initial.gpu.webglActive, true, "Three.js WebGL renderer must be active");

    // 1. Title screen (3D Saltmere harbour behind floating self-drawing wordmark)
    await page.screenshot({ path: path.join(QA_DIR, "01-title.png") });
    const titleStats = await readFrameStats(page);
    assert.ok(titleStats && titleStats.coverage > 0.9 && titleStats.stdDev > 0.02, `Title blank: ${JSON.stringify(titleStats)}`);

    // 2. Act I · Booked Floor — deterministic 4-frame MID-DRAW charcoal reveal sequence (lines -> hatch -> wash -> settled)
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.setDrawProgress(0.22);
      window.__GAME_TEST_HOOKS__.step(0.18, true);
    });
    const earlyStats = await readFrameStats(page);
    await page.waitForTimeout(360);
    await page.screenshot({ path: path.join(QA_DIR, "mid-draw-01-lines.png") });
    await page.screenshot({ path: path.join(QA_DIR, "02a-booked-floor-drawing.png") });

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.setDrawProgress(0.48);
      window.__GAME_TEST_HOOKS__.step(0.18, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "mid-draw-02-hatching.png") });

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.setDrawProgress(0.76);
      window.__GAME_TEST_HOOKS__.step(0.18, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "mid-draw-03-wash.png") });

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.setDrawProgress(null);
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });
    const settledStats = await readFrameStats(page);
    assert.ok(earlyStats && settledStats && (Math.abs(settledStats.mean - earlyStats.mean) > 0.0005 || Math.abs(settledStats.stdDev - earlyStats.stdDev) > 0.0005), "Expected visible self-drawing animation change");
    await page.screenshot({ path: path.join(QA_DIR, "mid-draw-04-settled.png") });
    await page.screenshot({ path: path.join(QA_DIR, "02-act1-booked-floor.png") });
    fs.copyFileSync(path.join(QA_DIR, "02-act1-booked-floor.png"), path.join(MEDIA_DIR, "act1-booked-floor.png"));

    // 2b. Completion bloom & short charcoal insight line on Booked Floor
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.invokeAction("release_three");
      window.__GAME_TEST_HOOKS__.step(0.35, true);
    });
    await page.waitForTimeout(480);
    const insight = await page.evaluate(() => document.querySelector(".completion-insight")?.textContent ?? "");
    assert.ok(insight.length > 5, `Expected short charcoal completion insight line, got: "${insight}"`);
    await page.screenshot({ path: path.join(QA_DIR, "06b-completion-moment.png") });

    // 3. Switchboard City (3D exchange board)
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("switchboard_city", "dissociated");
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "03-act2-switchboard-city.png") });
    fs.copyFileSync(path.join(QA_DIR, "03-act2-switchboard-city.png"), path.join(MEDIA_DIR, "act2-switchboard-city.png"));

    // 4. Unreliable Lighthouse (volumetric Fresnel cone + boats + lens lever)
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("unreliable_lighthouse", "unspoken_storm");
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "04-act3-unreliable-lighthouse.png") });
    fs.copyFileSync(path.join(QA_DIR, "04-act3-unreliable-lighthouse.png"), path.join(MEDIA_DIR, "act3-unreliable-lighthouse.png"));

    // 5. Echo Cartographer
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("echo_cartographer", "unspoken_storm");
      window.__GAME_TEST_HOOKS__.invokeAction("shout");
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "05-act4-echo-cartographer.png") });
    fs.copyFileSync(path.join(QA_DIR, "05-act4-echo-cartographer.png"), path.join(MEDIA_DIR, "act4-echo-cartographer.png"));

    // 6. Borrowed Hours — verify Nora remembers rewind
    const borrowedCheck = await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("borrowed_hours");
      window.__GAME_TEST_HOOKS__.step(1.2, true);
      const before = window.__GAME_TEST_HOOKS__.app.engine.snapshot().liveDialogue.find((d) => d.speaker === "nora")?.text;
      window.__GAME_TEST_HOOKS__.invokeAction("rewind_15m");
      window.__GAME_TEST_HOOKS__.step(0.4, true);
      const after = window.__GAME_TEST_HOOKS__.app.engine.snapshot().liveDialogue.find((d) => d.speaker === "nora")?.text;
      return { before, after };
    });
    assert.ok(borrowedCheck.before && borrowedCheck.after && borrowedCheck.before !== borrowedCheck.after, "Nora's line must mutate after rewind");
    await page.screenshot({ path: path.join(QA_DIR, "06-act5-borrowed-hours.png") });
    fs.copyFileSync(path.join(QA_DIR, "06-act5-borrowed-hours.png"), path.join(MEDIA_DIR, "act5-borrowed-hours.png"));

    // 7. Local Gravity Garden (dawn rooftop constellation)
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("local_gravity_garden", "grounded");
      window.__GAME_TEST_HOOKS__.invokeAction("launch_stable");
      window.__GAME_TEST_HOOKS__.invokeAction("launch_stable");
      window.__GAME_TEST_HOOKS__.step(1.6, true);
    });
    const orbitCam = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.renderer.getCameraInfo().profile);
    assert.equal(orbitCam, "fp_overlook", `Expected fp_overlook on Local Gravity Garden, got ${orbitCam}`);
    await page.screenshot({ path: path.join(QA_DIR, "06c-local-gravity-garden.png") });

    // 7b. Verify distinct environments & TRUE first-person framing across all 5 Acts
    const arcCheck = {};
    for (const [key, id, shot] of [
      ["act1", "booked_floor", null],
      ["act2", "misheard_street", "02b-act2-misheard-street-terrace.png"],
      ["act3", "ink_ground", "03b-act3-ink-ground-diorama.png"],
      ["act4", "unreliable_lighthouse", null],
      ["act5a", "borrowed_hours", null],
      ["act5b", "local_gravity_garden", null],
    ]) {
      arcCheck[key] = await page.evaluate((sceneId) => {
        window.__GAME_TEST_HOOKS__.jumpToScene(sceneId);
        window.__GAME_TEST_HOOKS__.step(1.6, true);
        const info = window.__GAME_TEST_HOOKS__.app.renderer.getCameraInfo();
        return { profile: info.profile, environment: info.environment };
      }, id);
      if (shot) {
        await page.waitForTimeout(360);
        await page.screenshot({ path: path.join(QA_DIR, shot) });
      }
    }
    assert.deepEqual(arcCheck, {
      act1: { profile: "fp_intimate", environment: "harbour_cafe" },
      act2: { profile: "fp_lookup", environment: "rainy_terrace" },
      act3: { profile: "fp_overlook", environment: "ink_archive" },
      act4: { profile: "fp_overlook", environment: "sea_headland_lighthouse" },
      act5a: { profile: "fp_seated", environment: "kitchen_interior" },
      act5b: { profile: "fp_overlook", environment: "rooftop_garden" },
    });

    // Frame timing snapshot (desktop Ultra)
    const perf = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.renderer.getPerfStats());

    // 8. Verify ALL 4 endings in-browser
    const endingResults = {};
    for (const branch of ["borrowed_loop", "quiet_fracture", "honest_morning", "shared_harbour"]) {
      const diag = await page.evaluate((b) => {
        window.__GAME_TEST_HOOKS__.playFullBranch(b);
        window.__GAME_TEST_HOOKS__.step(0.8, true);
        return window.__GAME_TEST_HOOKS__.getDiagnostics();
      }, branch);
      assert.equal(diag.activeEnding, branch, `Branch ${branch} resolved to ${diag.activeEnding}`);
      endingResults[branch] = { truths: diag.truthsSpoken, debts: diag.debtsSettled, borrowed: diag.hoursBorrowed };
    }
    await page.screenshot({ path: path.join(QA_DIR, "07-ending-shared-harbour.png") });
    fs.copyFileSync(path.join(QA_DIR, "07-ending-shared-harbour.png"), path.join(MEDIA_DIR, "ending-shared-harbour.png"));

    // 9. Memory Ledger (includes Why this chapter / hopefulMessage) & Chapter Map
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("booked_floor");
      window.__GAME_TEST_HOOKS__.step(0.3, true);
      window.__GAME_TEST_HOOKS__.app.engine.openModal("journal");
    });
    const journalText = await page.evaluate(() => document.querySelector(".modal-card")?.textContent ?? "");
    assert.ok(journalText.includes("Why this chapter"), "Memory Ledger must explain why the chapter mechanic exists");
    await page.screenshot({ path: path.join(QA_DIR, "08-memory-journal.png") });

    await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.engine.openModal("chapters"));
    await page.screenshot({ path: path.join(QA_DIR, "09-chapter-map.png") });

    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.openModal("none");
      window.__GAME_TEST_HOOKS__.app.engine.updateSettings({ highContrastInk: true, dyslexiaFont: true, reducedMotion: true });
      window.__GAME_TEST_HOOKS__.step(0.8, true);
    });
    await page.screenshot({ path: path.join(QA_DIR, "10-accessibility-high-contrast.png") });
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.updateSettings({ highContrastInk: false, dyslexiaFont: false, reducedMotion: false });
    });

    // 10. GPU leak check across 4 dispose/recreate cycles (snapshot after 1 warmup recreate so cached lines match)
    await page.evaluate(() => {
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
    assert.deepEqual(gpuAfter, gpuBefore, `GPU resource drift: before=${JSON.stringify(gpuBefore)} after=${JSON.stringify(gpuAfter)}`);

    // 11. localStorage save/resume & corrupted fallback
    await page.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("tide_ledger");
      window.__GAME_TEST_HOOKS__.commitChoice("settle_the_ledger");
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    assert.equal(await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().sceneId), "unreliable_lighthouse");
    await page.evaluate(() => localStorage.setItem("quiet-hours/save-v1", "{bad-json!!!"));
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    assert.equal(await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().sceneId), "booked_floor");
    await context.close();

    // 12. Real 3D Raycast Touch-Emulated QA (DPR 2, hasTouch, isMobile) at 390x780 & 780x390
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
    const thumbVis = await tpage.locator(".fp-thumbstick").isVisible();
    assert.equal(thumbVis, true, "Mobile virtual thumbstick must be visible on touch portrait 390x780");
    await tpage.screenshot({ path: path.join(QA_DIR, "11-mobile-viewport.png") });

    // Helper: real touchscreen.tap on exact projected 3D object center
    const tap3D = async (pg, kind, index, actionId) => {
      const pt = await pg.evaluate(
        ([k, idx, aid]) => window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint(k, idx, aid),
        [kind, index, actionId],
      );
      assert.ok(pt, `Expected visible 3D target (${kind}, idx=${index}, action=${actionId})`);
      await pg.touchscreen.tap(pt.x, pt.y);
      await pg.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.16, true));
    };

    // 12a. Misheard Street 3D raycast isolation (signs 0, 1, 2)
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("misheard_street");
      window.__GAME_TEST_HOOKS__.step(1.3, true);
    });
    const readMisheard = async () =>
      tpage.evaluate(() =>
        window.__GAME_TEST_HOOKS__.app.engine
          .snapshot()
          .primitives.filter((p) => p.kind === "rect" && p.y < 0.4 && p.h < 0.16)
          .map((p) => p.fill === "paper"),
      );
    await tap3D(tpage, "target", 0);
    assert.deepEqual(await readMisheard(), [true, false, false], "3D tap sign 0 must flip ONLY sign 0");
    await tap3D(tpage, "target", 1);
    assert.deepEqual(await readMisheard(), [true, true, false], "3D tap sign 1 must flip ONLY sign 1");
    await tap3D(tpage, "target", 2);
    assert.deepEqual(await readMisheard(), [true, true, true], "3D tap sign 2 must flip ONLY sign 2");
    await tpage.screenshot({ path: path.join(QA_DIR, "13-touch-misheard-street.png") });

    // 12b. Wrong Lyric Weather 3D raycast isolation (clouds 0, 1, 2)
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("wrong_lyric_weather");
      window.__GAME_TEST_HOOKS__.step(1.3, true);
    });
    const readClouds = async () =>
      tpage.evaluate(() =>
        window.__GAME_TEST_HOOKS__.app.engine
          .snapshot()
          .primitives.filter((p) => p.kind === "rect" && p.y < 0.4 && p.h < 0.16)
          .map((p) => p.label),
      );
    const cl0 = await readClouds();
    await tap3D(tpage, "target", 0);
    const cl1 = await readClouds();
    assert.ok(cl1[0] !== cl0[0] && cl1[1] === cl0[1] && cl1[2] === cl0[2], `Cloud 0 tap leaked: ${JSON.stringify([cl0, cl1])}`);
    await tap3D(tpage, "target", 1);
    const cl2 = await readClouds();
    assert.ok(cl2[0] === cl1[0] && cl2[1] !== cl1[1] && cl2[2] === cl1[2], `Cloud 1 tap leaked: ${JSON.stringify([cl1, cl2])}`);
    await tap3D(tpage, "target", 2);
    const cl3 = await readClouds();
    assert.ok(cl3[0] === cl2[0] && cl3[1] === cl2[1] && cl3[2] !== cl2[2], `Cloud 2 tap leaked: ${JSON.stringify([cl2, cl3])}`);
    await tpage.screenshot({ path: path.join(QA_DIR, "14-touch-wrong-lyric-weather.png") });

    // 12c. Unreliable Lighthouse Minimal mode: tap diegetic 3D lens lever (`toggle_beam`)
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("unreliable_lighthouse");
      window.__GAME_TEST_HOOKS__.step(1.3, true);
    });
    const beamBefore = await tpage.evaluate(() => {
      const b = window.__GAME_TEST_HOOKS__.app.engine.snapshot().primitives.find((p) => p.kind === "beam");
      return b?.spread ?? 0;
    });
    await tap3D(tpage, "action", undefined, "toggle_beam");
    const beamAfter = await tpage.evaluate(() => {
      const b = window.__GAME_TEST_HOOKS__.app.engine.snapshot().primitives.find((p) => p.kind === "beam");
      return b?.spread ?? 0;
    });
    assert.ok(beamAfter > 0.5 && beamAfter > beamBefore, `Expected widened beam > 0.5, got ${beamAfter} (was ${beamBefore})`);
    await tpage.screenshot({ path: path.join(QA_DIR, "15-touch-lighthouse-minimal.png") });

    // 12d. Touch landscape 780x390
    await tpage.setViewportSize({ width: 780, height: 390 });
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.resize();
      window.__GAME_TEST_HOOKS__.step(0.6, true);
    });
    await tpage.screenshot({ path: path.join(QA_DIR, "16-touch-landscape-lighthouse.png") });
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("booked_floor");
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });
    await tpage.screenshot({ path: path.join(QA_DIR, "12-mobile-landscape.png") });
    await touchCtx.close();

    // 13. Record 1080p ~12s gameplay capture via system ffmpeg (no dependency on Playwright's bundled ffmpeg)
    const framesDir = path.join(VIDEO_TMP_DIR, "frames");
    fs.rmSync(framesDir, { recursive: true, force: true });
    fs.mkdirSync(framesDir, { recursive: true });
    const vidCtx = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    const vpage = await vidCtx.newPage();
    await vpage.goto(BASE_URL, { waitUntil: "networkidle" });
    await vpage.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    await vpage.evaluate(() => window.__GAME_TEST_HOOKS__.manual(true));

    // 60 frames @ 5 fps = 12.0s crisp 1920x1080 showcase (draw-on sequence -> Booked Floor -> Misheard Street -> Sea Lighthouse -> Gravity Garden)
    let frameIdx = 0;
    const snapFrames = async (count, stepDt) => {
      for (let i = 0; i < count; i++) {
        await vpage.evaluate((d) => window.__GAME_TEST_HOOKS__.step(d, true), stepDt);
        await vpage.screenshot({ path: path.join(framesDir, `f_${String(frameIdx++).padStart(4, "0")}.png`) });
      }
    };
    await vpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.engine.startNewJourney());
    await snapFrames(14, 0.12); // 1. self-drawing charcoal reveal on Booked Floor (cafe interior)
    await vpage.evaluate(() => window.__GAME_TEST_HOOKS__.invokeAction("release_three"));
    await snapFrames(10, 0.14); // 2. completion bloom + insight line
    await vpage.evaluate(() => window.__GAME_TEST_HOOKS__.jumpToScene("misheard_street"));
    await snapFrames(12, 0.14); // 3. Misheard Street (cobblestone lane)
    await vpage.evaluate(() => window.__GAME_TEST_HOOKS__.jumpToScene("unreliable_lighthouse", "unspoken_storm"));
    await snapFrames(12, 0.14); // 4. Unreliable Lighthouse at sea (headland tower + ferries on water)
    await vpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("local_gravity_garden", "grounded");
      window.__GAME_TEST_HOOKS__.invokeAction("launch_stable");
      window.__GAME_TEST_HOOKS__.invokeAction("launch_stable");
    });
    await snapFrames(12, 0.14); // 5. Rooftop Gravity Garden dawn constellation
    await vidCtx.close();

    const mp4Dest = path.join(MEDIA_DIR, "quiet-hours-3d-fp.mp4");
    const webmDest = path.join(MEDIA_DIR, "quiet-hours-3d-fp.webm");
    execFileSync(
      "ffmpeg",
      ["-y", "-framerate", "5", "-i", path.join(framesDir, "f_%04d.png"), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "fast", "-crf", "22", "-movflags", "+faststart", mp4Dest],
      { stdio: "ignore" },
    );
    try {
      execFileSync("ffmpeg", ["-y", "-i", mp4Dest, "-c:v", "libvpx-vp9", "-crf", "34", "-b:v", "0", webmDest], { stdio: "ignore" });
    } catch {
      // Optional webm fallback if libvpx-vp9 is absent.
    }
    fs.rmSync(VIDEO_TMP_DIR, { recursive: true, force: true });

    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(externalRequests, [], `External requests: ${externalRequests.join("; ")}`);

    console.log("[qa] Quiet Hours 3D FP WebGL QA PASSED:");
    console.log("  - GPU:", JSON.stringify(gpuAfter));
    console.log("  - Software-GL Frame Perf:", JSON.stringify(perf));
    console.log("  - 4 endings verified:", JSON.stringify(endingResults));
    console.log("  - Touch 3D Raycast QA (DPR 2, 390x780 & 780x390): PASSED");
    console.log("  - Capture saved to artifacts/media/quiet-hours-3d-fp.{webm,mp4}");
  } finally {
    await browser.close();
    await server.stop();
  }
}

run().catch((err) => {
  console.error("[qa] FAILED:", err);
  process.exitCode = 1;
});

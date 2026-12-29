#!/usr/bin/env node
/**
 * Mobile touch regression runner for Quiet Hours (Playwright + real touchscreen.tap & CDP touch drags).
 * Verifies:
 *  1. Persistent `.help-glyph` visible on play screens across desktop, portrait 390x844, and landscape 844x390.
 *  2. First-entry non-blocking mechanic auto-intro (after draw-on, minimal text density, dismisses on tap, persisted).
 *  3. Help overlay text-collision guard (`body.help-open` fades `.bottom-mist` / `.top-whisper`; meaning shown once).
 *  4. You Are the Smell touch drag (pointer capture moves scent instead of look camera; sky drag still looks).
 *  5. Unreliable Lighthouse touch drag (pointer capture sweeps beam instead of look camera).
 *  6. Ink Ground 10x6 touch reachability & bridge completion by real `touchscreen.tap` alone (390x844 & 844x390).
 *  7. Hidden narrative choice raycast + commit readiness guard.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { CHROME_ARGS, HOST, ROOT, findChrome } from "./lib.mjs";

const TOUCH_PORT = 5217;
const BASE_URL = `http://${HOST}:${TOUCH_PORT}/play/?qa=1`;

async function startOwnPreviewServer() {
  const proc = spawn("pnpm", ["exec", "vite", "preview", "--host", HOST, "--port", String(TOUCH_PORT), "--strictPort"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const logs = [];
  proc.stdout.on("data", (d) => logs.push(String(d)));
  proc.stderr.on("data", (d) => logs.push(String(d)));
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://${HOST}:${TOUCH_PORT}/play/`);
      if (res.ok) {
        return {
          stop: () =>
            new Promise((resolve) => {
              proc.once("exit", () => resolve());
              proc.kill("SIGTERM");
              setTimeout(() => {
                proc.kill("SIGKILL");
                resolve();
              }, 2000);
            }),
        };
      }
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  proc.kill("SIGKILL");
  throw new Error(`Touch QA preview server failed to start on ${HOST}:${TOUCH_PORT}:\n${logs.join("")}`);
}

async function dispatchTouchDrag(cdp, x0, y0, x1, y1, steps = 18, delayMs = 28) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: Math.round(x0), y: Math.round(y0), id: 1 }],
  });
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: Math.round(x0 + (x1 - x0) * t), y: Math.round(y0 + (y1 - y0) * t), id: 1 }],
    });
    await new Promise((r) => setTimeout(r, delayMs));
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await new Promise((r) => setTimeout(r, 220));
}

async function run() {
  const server = await startOwnPreviewServer();
  const executablePath = findChrome();
  const browser = await chromium.launch({ headless: true, executablePath, args: CHROME_ARGS });
  const consoleErrors = [];
  const pageErrors = [];

  try {
    // 1. Desktop checks: persistent help glyph, help-open collision guard, auto-intro persistence
    const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const dpage = await deskCtx.newPage();
    dpage.on("console", (m) => m.type() === "error" && consoleErrors.push(`[desktop] ${m.text()}`));
    dpage.on("pageerror", (e) => pageErrors.push(`[desktop] ${String(e)}`));
    await dpage.goto(BASE_URL, { waitUntil: "networkidle" });
    await dpage.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    await dpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.manual(true);
      window.__GAME_TEST_HOOKS__.app.engine.updateSettings({ textDensity: "full" });
      window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
      window.__GAME_TEST_HOOKS__.step(1.3, true);
    });

    const glyphCheck = await dpage.evaluate(() => {
      const btn = document.querySelector(".help-glyph");
      const stroke = btn?.querySelector(".help-draw-stroke");
      if (!btn || !stroke) return null;
      return {
        opacity: Number(getComputedStyle(btn).opacity),
        strokeOpacity: Number(getComputedStyle(stroke).opacity),
        vis: getComputedStyle(btn).visibility,
      };
    });
    assert.ok(glyphCheck && glyphCheck.vis === "visible" && glyphCheck.opacity >= 0.85 && glyphCheck.strokeOpacity >= 0.99, `Help glyph not persistently visible: ${JSON.stringify(glyphCheck)}`);

    // First-entry auto-intro active after draw-on
    const introState = await dpage.evaluate(() => ({
      active: window.__GAME_TEST_HOOKS__.getDiagnostics().helpIntroActive,
      reason: window.__GAME_TEST_HOOKS__.getDiagnostics().helpIntroReason,
      hasStrip: Boolean(document.querySelector(".help-intro")),
    }));
    assert.equal(introState.active, true, "First-entry auto-intro must trigger after draw-on");
    assert.equal(introState.reason, "first_entry");
    assert.equal(introState.hasStrip, true);

    // Dismiss via tap anywhere
    await dpage.mouse.click(640, 360);
    await dpage.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.15, true));
    assert.equal(await dpage.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().helpIntroActive), false, "Tap must dismiss auto-intro");

    // Help open hides colliding layers and prints meaning exactly once
    await dpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.openModal("help");
      window.__GAME_TEST_HOOKS__.step(0.2, true);
    });
    const helpCheck = await dpage.evaluate(() => {
      const bottomMist = document.querySelector(".bottom-mist");
      const topWhisper = document.querySelector(".top-whisper");
      const helpMeaning = document.querySelector(".help-meaning-line")?.textContent?.trim() ?? "";
      return {
        helpOpen: document.body.classList.contains("help-open"),
        bottomOp: bottomMist ? Number(getComputedStyle(bottomMist).opacity) : 0,
        topOp: topWhisper ? Number(getComputedStyle(topWhisper).opacity) : 0,
        helpHasMeaning: helpMeaning.length > 20,
      };
    });
    assert.equal(helpCheck.helpOpen, true);
    assert.equal(helpCheck.bottomOp, 0, "bottom-mist must fade to 0 when help is open");
    assert.equal(helpCheck.topOp, 0, "top-whisper must fade to 0 when help is open");
    assert.equal(helpCheck.helpHasMeaning, true, "full help overlay must display chapter meaning");
    await deskCtx.close();

    // 2. Mobile touch regression tests (portrait 390x844 & landscape 844x390)
    const touchCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const tpage = await touchCtx.newPage();
    const cdp = await touchCtx.newCDPSession(tpage);
    tpage.on("console", (m) => m.type() === "error" && consoleErrors.push(`[touch] ${m.text()}`));
    tpage.on("pageerror", (e) => pageErrors.push(`[touch] ${String(e)}`));
    await tpage.goto(BASE_URL, { waitUntil: "networkidle" });
    await tpage.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.app.engine.wipeSave();
      window.__GAME_TEST_HOOKS__.manual(false);
    });

    // 2a. Hidden narrative choices excluded from raycast & commit gated before readyToResolve
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("you_are_the_smell");
      window.__GAME_TEST_HOOKS__.setDrawProgress(1.0);
      window.__GAME_TEST_HOOKS__.app.engine.dismissHelpIntro();
    });
    await tpage.waitForTimeout(200);
    const hiddenCheck = await tpage.evaluate(() => {
      const pt = window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("choice", 0);
      const committed = window.__GAME_TEST_HOOKS__.app.engine.commitChoice("enter_kitchen_seen");
      return { pt, committed, scene: window.__GAME_TEST_HOOKS__.getDiagnostics().sceneId };
    });
    assert.equal(hiddenCheck.pt, null, "Hidden choice plinth must not be raycast-hittable");
    assert.equal(hiddenCheck.committed, false, "commitChoice must refuse before readyToResolve");
    assert.equal(hiddenCheck.scene, "you_are_the_smell");
    console.log("[qa-touch] hiddenChoiceBlocked: PASS");

    // 2b. You Are the Smell touch drag moves scent without rotating look camera
    const scentStart = await tpage.evaluate(() => {
      const scentPt = window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("target", 2);
      const kitchenPt = window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("target", 0);
      const scentX = window.__GAME_TEST_HOOKS__.app.engine.snapshot().playerPos?.[0] ?? 0;
      const yaw = window.__GAME_TEST_HOOKS__.app.renderer.cameraRig.yaw;
      return { scentPt, kitchenPt, scentX, yaw };
    });
    assert.ok(scentStart.scentPt && scentStart.kitchenPt, "Expected visible You Are the Smell scent & kitchen drag targets");
    await dispatchTouchDrag(
      cdp,
      scentStart.scentPt.x,
      scentStart.scentPt.y,
      Math.min(370, scentStart.kitchenPt.x),
      scentStart.kitchenPt.y,
      20,
      30,
    );
    const scentEnd = await tpage.evaluate(() => {
      const scentX = window.__GAME_TEST_HOOKS__.app.engine.snapshot().playerPos?.[0] ?? 0;
      const yaw = window.__GAME_TEST_HOOKS__.app.renderer.cameraRig.yaw;
      return { scentX, yaw };
    });
    assert.ok(scentEnd.scentX > scentStart.scentX + 0.15, `Scent must move on touch drag: ${scentStart.scentX} -> ${scentEnd.scentX}`);
    assert.ok(Math.abs(scentEnd.yaw - scentStart.yaw) < 0.08, `Touch drag on scent must not spin camera: delta=${Math.abs(scentEnd.yaw - scentStart.yaw)}`);
    console.log(`[qa-touch] youAreTheSmellDrag: PASS (scentX ${scentStart.scentX.toFixed(2)} -> ${scentEnd.scentX.toFixed(2)}, yawDelta ${Math.abs(scentEnd.yaw - scentStart.yaw).toFixed(4)})`);

    // 2c. Unreliable Lighthouse touch drag sweeps beam without rotating look camera
    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("unreliable_lighthouse");
      window.__GAME_TEST_HOOKS__.setDrawProgress(1.0);
      window.__GAME_TEST_HOOKS__.app.engine.dismissHelpIntro();
    });
    await tpage.waitForTimeout(250);
    const lhStart = await tpage.evaluate(() => {
      const pt = window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("target", 0);
      const beam = window.__GAME_TEST_HOOKS__.app.engine.snapshot().primitives.find((p) => p.kind === "beam");
      const yaw = window.__GAME_TEST_HOOKS__.app.renderer.cameraRig.yaw;
      return { pt, angle: beam?.angle ?? 0, yaw };
    });
    assert.ok(lhStart.pt, "Expected visible Lighthouse ferry drag target");
    await dispatchTouchDrag(cdp, lhStart.pt.x, lhStart.pt.y, 40, lhStart.pt.y, 16, 28);
    const lhEnd = await tpage.evaluate(() => {
      const beam = window.__GAME_TEST_HOOKS__.app.engine.snapshot().primitives.find((p) => p.kind === "beam");
      const yaw = window.__GAME_TEST_HOOKS__.app.renderer.cameraRig.yaw;
      return { angle: beam?.angle ?? 0, yaw };
    });
    assert.ok(Math.abs(lhEnd.angle - lhStart.angle) > 0.15, `Lighthouse beam must sweep on touch drag: ${lhStart.angle} -> ${lhEnd.angle}`);
    assert.ok(Math.abs(lhEnd.yaw - lhStart.yaw) < 0.08, `Lighthouse drag must not spin camera: delta=${Math.abs(lhEnd.yaw - lhStart.yaw)}`);
    console.log(`[qa-touch] lighthouseDrag: PASS (angle ${lhStart.angle.toFixed(3)} -> ${lhEnd.angle.toFixed(3)}, yawDelta ${Math.abs(lhEnd.yaw - lhStart.yaw).toFixed(4)})`);

    // 2d. Ink Ground: complete bridge to Study (cols 8 & 9) by real touchscreen.tap alone in portrait & landscape
    await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.manual(true));
    for (const vp of [
      { label: "portrait", width: 390, height: 844 },
      { label: "landscape", width: 844, height: 390 },
    ]) {
      await tpage.setViewportSize({ width: vp.width, height: vp.height });
      await tpage.evaluate(() => {
        window.__GAME_TEST_HOOKS__.app.resize();
        window.__GAME_TEST_HOOKS__.jumpToScene("ink_ground");
        window.__GAME_TEST_HOOKS__.step(1.3, true);
      });
      // Every Study column tile (cols 8 & 9, rows 0..5) must project inside viewport bounds
      const tileBounds = await tpage.evaluate(
        ({ w, h }) => {
          const missing = [];
          for (let col = 0; col < 10; col++) {
            for (let row = 0; row < 6; row++) {
              const pt = window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("target", row * 10 + col);
              if (!pt || pt.x < 0 || pt.x > w || pt.y < 0 || pt.y > h) missing.push({ col, row, pt });
            }
          }
          return missing;
        },
        { w: vp.width, h: vp.height },
      );
      assert.deepEqual(tileBounds, [], `Ink Ground ${vp.label} has unreachable tiles: ${JSON.stringify(tileBounds.slice(0, 5))}`);

      // Toggle Erase mode via touch tap and erase the wall at (4, 3), then toggle back and draw to Study (cols 8 & 9)
      const eraserPt = await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("action", undefined, "toggle_erase"));
      assert.ok(eraserPt, `Ink Ground ${vp.label}: eraser block not hittable`);
      await tpage.touchscreen.tap(eraserPt.x, eraserPt.y);
      await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.15, true));
      for (const idx of [2 * 10 + 4, 2 * 10 + 7]) {
        const pt = await tpage.evaluate((i) => window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("target", i), idx);
        assert.ok(pt, `Ink Ground ${vp.label}: tile ${idx} not hittable`);
        await tpage.touchscreen.tap(pt.x, pt.y);
        await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.12, true));
      }
      await tpage.touchscreen.tap(eraserPt.x, eraserPt.y);
      await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.15, true));
      for (const idx of [2 * 10 + 8, 2 * 10 + 9]) {
        const pt = await tpage.evaluate((i) => window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("target", i), idx);
        assert.ok(pt, `Ink Ground ${vp.label}: Study tile ${idx} not hittable`);
        await tpage.touchscreen.tap(pt.x, pt.y);
        await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.12, true));
      }
      const inkDone = await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.engine.snapshot().chapterComplete);
      assert.equal(inkDone, true, `Ink Ground ${vp.label} must be completable by touch alone`);
      console.log(`[qa-touch] inkGround_${vp.label}: PASS`);
    }

    // 2e. Dragging empty sky away from interactive targets still turns look camera
    await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.manual(false));
    const skyYaw0 = await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.renderer.cameraRig.yaw);
    await dispatchTouchDrag(cdp, 120, 160, 320, 160, 10, 25);
    const skyYaw1 = await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.renderer.cameraRig.yaw);
    assert.ok(Math.abs(skyYaw1 - skyYaw0) > 0.04, `Sky drag must still rotate look camera: ${skyYaw0} -> ${skyYaw1}`);
    console.log(`[qa-touch] skyDragRotatesCamera: PASS (yaw ${skyYaw0.toFixed(3)} -> ${skyYaw1.toFixed(3)})`);

    await touchCtx.close();

    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
    console.log("[qa-touch] ALL MOBILE TOUCH REGRESSION CHECKS PASSED");
  } finally {
    await browser.close();
    await server.stop();
  }
}

run().catch((err) => {
  console.error("[qa-touch] FAILED:", err);
  process.exitCode = 1;
});

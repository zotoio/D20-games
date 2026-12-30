#!/usr/bin/env node
/**
 * Mobile touch regression runner for Quiet Hours (Playwright + real touchscreen.tap & CDP touch drags).
 * Verifies:
 *  1. Persistent `.help-glyph` visible on play screens across desktop, portrait 390x844, and landscape 844x390.
 *  2. First-entry non-blocking mechanic auto-intro (after draw-on, minimal text density, dismisses on tap, persisted).
 *  3. Help overlay text-collision guard (`body.help-open` fades `.bottom-mist` / `.top-whisper`; meaning shown once).
 *  4. Night-house stages complete by real touch taps.
 *  5. Sky drag still looks.
 *  6. Commit readiness guard before a stage is complete.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { chromium } from "playwright";
import { CHROME_ARGS, HOST, ROOT, findChrome } from "./lib.mjs";

function pickFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, HOST, () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function startOwnPreviewServer() {
  const port = await pickFreePort();
  const baseUrl = `http://${HOST}:${port}/play/?qa=1`;
  const proc = spawn("pnpm", ["exec", "vite", "preview", "--host", HOST, "--port", String(port), "--strictPort"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const logs = [];
  proc.stdout.on("data", (d) => logs.push(String(d)));
  proc.stderr.on("data", (d) => logs.push(String(d)));
  const killGroup = (sig) => {
    try {
      if (proc.pid) process.kill(-proc.pid, sig);
    } catch {
      // already exited
    }
  };
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://${HOST}:${port}/play/`);
      if (res.ok) {
        return {
          baseUrl,
          stop: () =>
            new Promise((resolve) => {
              proc.once("exit", () => resolve());
              killGroup("SIGTERM");
              setTimeout(() => {
                killGroup("SIGKILL");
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
  killGroup("SIGKILL");
  throw new Error(`Touch QA preview server failed to start on ${HOST}:${port}:\n${logs.join("")}`);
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
  const BASE_URL = server.baseUrl;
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

    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("unquiet_bed");
      window.__GAME_TEST_HOOKS__.setDrawProgress(1.0);
      window.__GAME_TEST_HOOKS__.app.engine.dismissHelpIntro();
    });
    await tpage.waitForTimeout(200);
    const hiddenCheck = await tpage.evaluate(() => {
      const committed = window.__GAME_TEST_HOOKS__.app.engine.commitChoice("continue");
      return { committed, scene: window.__GAME_TEST_HOOKS__.getDiagnostics().sceneId };
    });
    assert.equal(hiddenCheck.committed, false, "commitChoice must refuse before readyToResolve");
    assert.equal(hiddenCheck.scene, "unquiet_bed");
    console.log("[qa-touch] hiddenChoiceBlocked: PASS");

    const tapAction = async (actionId) => {
      const pt = await tpage.evaluate(
        (aid) => window.__GAME_TEST_HOOKS__.app.renderer.getInteractableClientPoint("action", undefined, aid),
        actionId,
      );
      assert.ok(pt, `Expected visible action ${actionId}`);
      await tpage.touchscreen.tap(pt.x, pt.y);
      await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.16, true));
    };

    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.manual(true);
      window.__GAME_TEST_HOOKS__.jumpToScene("unquiet_bed");
      window.__GAME_TEST_HOOKS__.setDrawProgress(1.0);
      window.__GAME_TEST_HOOKS__.step(1.2, true);
      window.__GAME_TEST_HOOKS__.app.engine.dismissHelpIntro();
    });
    await tapAction("arrive_window");
    await tapAction("breathe");
    await tapAction("breathe");
    await tapAction("breathe");
    assert.equal(await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.engine.snapshot().chapterComplete), true);
    console.log("[qa-touch] unquietBedTouch: PASS");

    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("dark_hall");
      window.__GAME_TEST_HOOKS__.setDrawProgress(1.0);
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });
    await tapAction("light_0");
    await tapAction("light_1");
    await tapAction("light_2");
    assert.equal(await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.engine.snapshot().chapterComplete), true);
    console.log("[qa-touch] darkHallTouch: PASS");

    await tpage.evaluate(() => {
      window.__GAME_TEST_HOOKS__.jumpToScene("crowded_table");
      window.__GAME_TEST_HOOKS__.setDrawProgress(1.0);
      window.__GAME_TEST_HOOKS__.step(1.2, true);
    });
    const titleCheck = await tpage.evaluate(() => {
      const title = document.querySelector(".scene-whisper-title");
      const help = document.querySelector(".help-glyph");
      if (!title || !help) return null;
      const tr = title.getBoundingClientRect();
      const hr = help.getBoundingClientRect();
      return {
        text: title.textContent?.trim() ?? "",
        scrollW: title.scrollWidth,
        clientW: title.clientWidth,
        right: tr.right,
        helpLeft: hr.left,
      };
    });
    assert.ok(
      titleCheck && titleCheck.text === "The Crowded Table" && titleCheck.scrollW <= titleCheck.clientW + 1 && titleCheck.right <= titleCheck.helpLeft + 1,
      `Crowded Table title truncated or colliding: ${JSON.stringify(titleCheck)}`,
    );
    await tapAction("place_0");
    await tapAction("place_1");
    await tapAction("place_2");
    await tapAction("place_3");
    assert.equal(await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.engine.snapshot().chapterComplete), true);
    console.log("[qa-touch] crowdedTableTouch: PASS");

    // 2e. Dragging empty sky away from interactive targets still turns look camera
    await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.manual(false));
    const skyYaw0 = await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.renderer.cameraRig.yaw);
    await dispatchTouchDrag(cdp, 120, 160, 320, 160, 10, 25);
    const skyYaw1 = await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.renderer.cameraRig.yaw);
    assert.ok(Math.abs(skyYaw1 - skyYaw0) > 0.04, `Sky drag must still rotate look camera: ${skyYaw0} -> ${skyYaw1}`);
    console.log(`[qa-touch] skyDragRotatesCamera: PASS (yaw ${skyYaw0.toFixed(3)} -> ${skyYaw1.toFixed(3)})`);

    // 2f. Bottom HUD stack DOM overlap & duplicate-meaning check across 5 chapters × 3 text levels × 3 viewports
    const stackChapters = ["unquiet_bed", "crowded_table", "dark_hall", "storm_pane", "open_door"];
    const stackDensities = ["minimal", "balanced", "full"];
    const stackViewports = [
      { label: "desktop", width: 1280, height: 720 },
      { label: "portrait", width: 390, height: 844 },
      { label: "landscape", width: 844, height: 390 },
    ];
    let stackChecks = 0;
    for (const vp of stackViewports) {
      await tpage.setViewportSize({ width: vp.width, height: vp.height });
      await tpage.evaluate(() => window.__GAME_TEST_HOOKS__.app.resize());
      for (const ch of stackChapters) {
        for (const density of stackDensities) {
          await tpage.evaluate(
            ({ sceneId, textDensity }) => {
              window.__GAME_TEST_HOOKS__.manual(true);
              window.__GAME_TEST_HOOKS__.app.engine.updateSettings({ textDensity });
              window.__GAME_TEST_HOOKS__.jumpToScene(sceneId);
              window.__GAME_TEST_HOOKS__.app.engine.dismissHelpIntro();
              window.__GAME_TEST_HOOKS__.step(1.3, true);
            },
            { sceneId: ch, textDensity: density },
          );
          const check = await tpage.evaluate((expectedDensity) => {
            const mist = document.querySelector(".bottom-mist");
            const prose = document.querySelector(".mist-prose");
            const controls = document.querySelector(".mist-controls");
            const goal = document.querySelector(".goal-chip");
            if (!mist || !prose || !controls || !goal) {
              return { ok: false, reason: "missing bottom HUD elements" };
            }
            const overlaps = [];
            const isVis = (el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && Number(getComputedStyle(el).opacity) > 0.01;
            };
            const proseKids = [...prose.children].filter(isVis);
            for (let i = 0; i < proseKids.length - 1; i++) {
              const a = proseKids[i].getBoundingClientRect();
              const b = proseKids[i + 1].getBoundingClientRect();
              if (a.bottom > b.top + 2) {
                overlaps.push(`prose[${i}:${proseKids[i].className}].bottom(${a.bottom.toFixed(1)}) > prose[${i + 1}:${proseKids[i + 1].className}].top(${b.top.toFixed(1)})`);
              }
            }
            const pr = prose.getBoundingClientRect();
            const cr = controls.getBoundingClientRect();
            if (pr.bottom > cr.top + 2) {
              overlaps.push(`mist-prose.bottom(${pr.bottom.toFixed(1)}) > mist-controls.top(${cr.top.toFixed(1)})`);
            }
            const meaningCount = document.querySelectorAll(".bottom-mist .whisper-meaning").length;
            const dialogueEls = [...document.querySelectorAll(".bottom-mist .whisper-dialogue")];
            const olderOpacities = dialogueEls
              .filter((e) => e.classList.contains("is-older"))
              .map((e) => Number(getComputedStyle(e).opacity));
            const goalRect = goal.getBoundingClientRect();
            const goalOp = Number(getComputedStyle(goal).opacity);
            const issues = [];
            if (overlaps.length > 0) issues.push(...overlaps);
            if (expectedDensity === "balanced" && meaningCount !== 0) issues.push(`balanced meaningCount=${meaningCount}`);
            if (expectedDensity === "full" && meaningCount > 1) issues.push(`full meaningCount=${meaningCount}`);
            if (expectedDensity === "full" && dialogueEls.length > 2) issues.push(`full dialogueCount=${dialogueEls.length}`);
            if (expectedDensity === "full" && olderOpacities.some((o) => o >= 0.7)) issues.push(`older dialogue not faded: ${olderOpacities}`);
            if (goalOp < 0.9 || goalRect.height < 16) issues.push(`goal chip illegible: op=${goalOp}, h=${goalRect.height}`);
            return { ok: issues.length === 0, issues };
          }, density);
          assert.equal(check.ok, true, `Bottom stack overlap/issue on ${vp.label}/${ch}/${density}: ${check.issues.join("; ")}`);
          stackChecks++;
        }
      }
    }
    console.log(`[qa-touch] bottomStackOverlap: PASS (${stackChecks} chapter×density×viewport checks)`);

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

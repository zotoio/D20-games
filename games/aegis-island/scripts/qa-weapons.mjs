import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { ARGS, hooks, open, serve, waitScreen } from "./lib.mjs";

/**
 * Headless Chrome GPU QA for ALL Isle of Aegis first-person viewmodels (v2):
 * - 1920x1080 Full-HD hip, ADS, and mid-reload close-ups for every weapon
 * - 390x844 mobile portrait framing check for rifle + scatter + rail + arc
 * - Rifle 4-frame reload strip (reach, grip, drop, bolt)
 * - Animated sequence frames (--clip)
 * - Real per-preset rebuilt GPU perf (ultra / high / medium / low) with console error gate
 *
 * Usage:
 *   QA_GPU=1 node scripts/qa-weapons.mjs before
 *   QA_GPU=1 node scripts/qa-weapons.mjs after [--clip]
 */
const stage = process.argv[2] === "after" ? "after" : "before";
const makeClip = process.argv.includes("--clip");
const assertCov = process.argv.includes("--assert");
const outBase = process.env.QA_OUT_DIR ?? "docs/qa/weapons-v2";
const DESK_W = Number(process.env.QA_W ?? 1920);
const DESK_H = Number(process.env.QA_H ?? 1080);
const MIN_GLOVE_PCT = 1.2;
const MIN_ADS_GLOVE_PCT = 0.45;
const MAX_MOBILE_SLEEVE_PCT = 8.0;
const HIP_COVERAGE_MIN = 10;
const HIP_COVERAGE_MAX = 18;
const CENTER_CLEAR_MIN = 70;

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, outBase, stage);
await mkdir(outDir, { recursive: true });

const port = Number(process.env.CAPTURE_PORT ?? 5495);
const server = await serve(port);
const executablePath = process.env.CHROME_PATH;
const browser = await chromium.launch({
  headless: true,
  args: [
    ...ARGS,
    ...(process.env.QA_GPU === "1" && (process.env.QA_ANGLE ?? "vulkan") === "vulkan" ? ["--enable-features=Vulkan"] : []),
    "--mute-audio",
    "--no-first-run",
    "--no-sandbox",
    "--disable-extensions",
  ],
  ...(executablePath ? { executablePath } : {}),
});

async function settle(page, seconds = 0.5) {
  await hooks(page, (h, s) => h.step(s, true), seconds);
}

async function shot(page, cdp, name) {
  await hooks(page, (h) => h.app.game.stage.render());
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
  await writeFile(path.join(outDir, `${name}.jpg`), Buffer.from(data, "base64"));
  console.log(`[${stage}] ${name}.jpg`);
}

async function measurePerf(page, quality) {
  await hooks(page, async (h, q) => {
    const sp = h.app.stage.world.spawn;
    h.settings({ quality: q, autoScale: false });
    if (h.app.stage.options?.quality !== q) {
      await h.app.regrade();
    }
    h.manual(true);
    h.app.screens.hide();
    h.app.hud.root.style.opacity = "0";
    h.app.game.sys.garage.leave();
    h.setState({ x: sp.x + 12, z: sp.z + 18, yaw: 0.45, time: 0.34, god: true });
    h.app.game.sys.arsenal.weapons.equip("rifle");
  }, quality);
  await settle(page, 0.6);
  const res = await hooks(page, (h) => {
    const gl = h.app.renderer.getContext();
    const buf = new Uint8Array(4);
    const n = 45;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      h.app.draw = true;
      h.app.frame(1 / 60);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    }
    const elapsed = performance.now() - t0;
    const info = h.app.renderer.info;
    return {
      frames: n,
      msPerFrame: Number((elapsed / n).toFixed(2)),
      fps: Number(((n * 1000) / Math.max(elapsed, 0.001)).toFixed(1)),
      calls: info.render.calls,
      triangles: info.render.triangles,
    };
  });
  console.log(`[${stage}] perf ${quality}:`, JSON.stringify(res));
  return res;
}

const report = { stage, resolution: `${DESK_W}x${DESK_H}`, mobile: "390x844", timestamp: new Date().toISOString(), gpu: "", coverage: { desktop: {}, mobile: {} }, coverageRows: [], assertions: [], perf: {}, errors: [] };

async function captureWeaponSet(page, cdp, prefix, bucket) {
  const weapons = ["rifle", "scatter", "rail", "arc"];
  for (const wId of weapons) {
    await hooks(page, (h, id) => {
      const wv = h.app.game.sys.arsenal.weapons;
      wv.equip(id);
      h.app.game.player.pitch = 0.01;
      wv.aim = 0;
      wv.reloading = 0;
    }, wId);
    await settle(page, 0.45);
    await shot(page, cdp, `${prefix}${wId}-hip`);

    const hipCov = await hooks(page, (h, lbl) => h.debugHands(true, lbl), `${prefix}${wId}-hip`);
    bucket[wId] = { hip: hipCov };
    const hipFingers = await hooks(page, (h) => h.measureFingerContacts());
    bucket[wId].hipFingers = hipFingers;
    console.log(`[${stage}] cov ${prefix}${wId}-hip: glove=${hipCov.glovePct}% (L=${hipCov.gloveLeftPct}% R=${hipCov.gloveRightPct}%) sleeve=${hipCov.sleevePct}% wpn=${hipCov.weaponPct}% cover=${hipCov.coveragePct}% clear=${hipCov.centerClearPct}% fov=${hipCov.weaponFov}`);
    await shot(page, cdp, `debug-${prefix}${wId}-hip`);
    await hooks(page, (h) => h.debugHands(false));

    // ADS close-up
    for (let k = 0; k < 22; k++) {
      await hooks(page, (h) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(1 / 30, false, true);
        wv.animate(1 / 30, 0, 0);
      });
    }
    await shot(page, cdp, `${prefix}${wId}-ads`);
    const adsCov = await hooks(page, (h, lbl) => h.debugHands(true, lbl), `${prefix}${wId}-ads`);
    bucket[wId].ads = adsCov;
    console.log(`[${stage}] cov ${prefix}${wId}-ads: glove=${adsCov.glovePct}% (L=${adsCov.gloveLeftPct}% R=${adsCov.gloveRightPct}%) sleeve=${adsCov.sleevePct}% wpn=${adsCov.weaponPct}% fov=${adsCov.weaponFov}`);
    await shot(page, cdp, `debug-${prefix}${wId}-ads`);
    await hooks(page, (h) => h.debugHands(false));

    // Reload mid-frame: support hand wrapping the seated magazine.
    await hooks(page, (h, id) => {
      const wv = h.app.game.sys.arsenal.weapons;
      wv.aim = 0;
      wv.inv.ammo[id].mag = Math.max(1, wv.inv.ammo[id].mag - 2);
      wv.reload();
    }, wId);
    const reloadFrames = await hooks(page, (h) => {
      const wv = h.app.game.sys.arsenal.weapons;
      return Math.max(18, Math.round(wv.def.reload * 0.46 * 30));
    });
    for (let k = 0; k < reloadFrames; k++) {
      await hooks(page, (h) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(1 / 30, false, false);
        wv.animate(1 / 30, 0, 0);
      });
    }
    await shot(page, cdp, `${prefix}${wId}-reload`);
    const relCov = await hooks(page, (h, lbl) => h.debugHands(true, lbl), `${prefix}${wId}-reload`);
    bucket[wId].reload = relCov;
    console.log(`[${stage}] cov ${prefix}${wId}-reload: glove=${relCov.glovePct}% (L=${relCov.gloveLeftPct}% R=${relCov.gloveRightPct}%) sleeve=${relCov.sleevePct}% wpn=${relCov.weaponPct}% fov=${relCov.weaponFov}`);
    await shot(page, cdp, `debug-${prefix}${wId}-reload`);
    await hooks(page, (h) => h.debugHands(false));
    await settle(page, 2.5);
  }
}

try {
  const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: DESK_W, height: DESK_H });
  const cdp = await page.context().newCDPSession(page);
  await waitScreen(page, "title", 180_000);
  await hooks(page, (h) => {
    h.settings({ quality: "ultra", autoScale: false, weather: "clear", shadows: true, startKit: "all", infiniteAmmo: true, grain: 0, fringe: 0, showClock: false });
    h.setSeed(1977);
  });
  await page.waitForTimeout(400);
  await waitScreen(page, null, 300_000);

  report.gpu = await hooks(page, (h) => {
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  console.log(`[${stage}] GPU: ${report.gpu}`);
  await hooks(page, (h) => h.manual(true));
  await page.waitForTimeout(800);
  await settle(page, 0.6);

  // Move to a crisp sunlit spot with raking sunlight from upper-right to carve bevels & glove detail.
  await hooks(page, (h) => {
    const sp = h.app.stage.world.spawn;
    h.app.hud.root.style.opacity = "0";
    h.app.game.sys.garage.leave();
    h.setState({ x: sp.x + 12, z: sp.z + 18, yaw: 0.45, time: 0.34, god: true });
    h.app.game.stage.showView = true;
  });
  await settle(page, 0.5);

  await captureWeaponSet(page, cdp, "", report.coverage.desktop);

  // Rifle reload strip: reach, wrap the mag, drop it, slap the bolt.
  const stripPhases = [
    { name: "rifle-reload-reach", t: 0.14 },
    { name: "rifle-reload-grip", t: 0.34 },
    { name: "rifle-reload-drop", t: 0.56 },
    { name: "rifle-reload-bolt", t: 0.84 },
  ];
  await hooks(page, (h) => {
    h.app.game.sys.arsenal.weapons.equip("rifle");
  });
  await settle(page, 0.55);
  for (const phase of stripPhases) {
    await hooks(page, (h) => {
      const wv = h.app.game.sys.arsenal.weapons;
      wv.aim = 0;
      wv.reloading = 0;
      wv.inv.ammo.rifle.mag = Math.max(1, wv.inv.ammo.rifle.mag - 2);
      wv.reload();
    });
    const frames = await hooks(page, (h, t) => {
      const wv = h.app.game.sys.arsenal.weapons;
      return Math.max(4, Math.round(wv.def.reload * t * 30));
    }, phase.t);
    for (let k = 0; k < frames; k++) {
      await hooks(page, (h) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(1 / 30, false, false);
        wv.animate(1 / 30, 0, 0);
      });
    }
    await shot(page, cdp, phase.name);
    await settle(page, 2.2);
  }

  // Full mobile portrait check (390x844) for ALL 4 weapons (hip, ads, reload + debug boxes)
  await page.setViewportSize({ width: 390, height: 844 });
  await hooks(page, (h) => {
    h.app.game.stage.resize();
  });
  await settle(page, 0.45);
  await captureWeaponSet(page, cdp, "mobile-", report.coverage.mobile);

  // Restore desktop viewport for perf & optional animated clip
  await page.setViewportSize({ width: DESK_W, height: DESK_H });
  await hooks(page, (h) => {
    h.app.game.stage.resize();
    h.app.game.sys.arsenal.weapons.equip("rifle");
  });
  await settle(page, 0.55);

  if (makeClip) {
    const framesDir = path.join(outDir, "_clip_frames");
    await mkdir(framesDir, { recursive: true });
    let frameIdx = 0;
    const grab = async () => {
      await hooks(page, (h) => h.app.game.stage.render());
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 84 });
      await writeFile(path.join(framesDir, `f_${String(frameIdx++).padStart(4, "0")}.jpg`), Buffer.from(data, "base64"));
    };
    const dt = 1 / 24;
    // 10 s proof: idle sway/breath, fire, reload with magazine interaction, recover.
    for (let i = 0; i < 72; i++) {
      await hooks(page, (h, f) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(f.dt, false, false);
        wv.animate(f.dt, Math.sin(f.i * 0.11) * 0.35, Math.cos(f.i * 0.08) * 0.18);
        h.app.game.stage.update(f.dt, 0);
      }, { dt, i });
      await grab();
    }
    for (let i = 0; i < 48; i++) {
      const fire = i >= 4 && i <= 40;
      await hooks(page, (h, f) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(f.dt, f.fire, false);
        wv.animate(f.dt, 0.04, 0.02);
        h.app.game.stage.update(f.dt, 0);
      }, { dt, fire });
      await grab();
    }
    await hooks(page, (h) => {
      const wv = h.app.game.sys.arsenal.weapons;
      wv.inv.ammo.rifle.mag = 12;
      wv.reload();
    });
    for (let i = 0; i < 72; i++) {
      await hooks(page, (h, f) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(f.dt, false, false);
        wv.animate(f.dt, 0, 0);
        h.app.game.stage.update(f.dt, 0);
      }, { dt });
      await grab();
    }
    for (let i = 0; i < 48; i++) {
      await hooks(page, (h, f) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(f.dt, false, false);
        wv.animate(f.dt, Math.sin(f.i * 0.09) * 0.22, Math.cos(f.i * 0.07) * 0.12);
        h.app.game.stage.update(f.dt, 0);
      }, { dt, i });
      await grab();
    }
    console.log(`[${stage}] captured ${frameIdx} clip frames in ${framesDir}`);
  }

  await hooks(page, (h) => {
    h.app.hud.root.style.opacity = "1";
    h.app.game.sys.arsenal.weapons.equip("rifle");
  });
  for (const q of ["ultra", "high", "medium", "low"]) {
    report.perf[q] = await measurePerf(page, q);
  }
  report.errors = errors;
  report.coverageRows = [];
  for (const wId of ["rifle", "scatter", "rail", "arc"]) {
    const desktopPoses = report.coverage.desktop[wId] ?? {};
    const mobilePoses = report.coverage.mobile[wId] ?? {};
    const deskGloves = [];
    const mobGloves = [];
    const mobSleeves = [];
    for (const pose of ["hip", "ads", "reload"]) {
      const dc = desktopPoses[pose];
      const mc = mobilePoses[pose];
      if (dc) {
        report.coverageRows.push({
          viewport: "desktop",
          resolution: `${DESK_W}x${DESK_H}`,
          weapon: wId,
          pose,
          glovePct: dc.glovePct,
          sleevePct: dc.sleevePct,
        });
        deskGloves.push(dc.glovePct);
        const minGlove = pose === "ads" ? MIN_ADS_GLOVE_PCT : MIN_GLOVE_PCT;
        if (dc.glovePct < minGlove) report.assertions.push(`FAIL desktop ${wId} ${pose}: glovePct ${dc.glovePct}% < ${minGlove}%`);
        if (pose === "hip") {
          if (dc.coveragePct < HIP_COVERAGE_MIN || dc.coveragePct > HIP_COVERAGE_MAX) {
            report.assertions.push(`FAIL desktop ${wId} hip: coveragePct ${dc.coveragePct}% outside ${HIP_COVERAGE_MIN}-${HIP_COVERAGE_MAX}%`);
          }
          if (dc.centerClearPct < CENTER_CLEAR_MIN) {
            report.assertions.push(`FAIL desktop ${wId} hip: centerClearPct ${dc.centerClearPct}% < ${CENTER_CLEAR_MIN}%`);
          }
        }
      } else {
        report.assertions.push(`FAIL desktop ${wId} ${pose}: missing coverage`);
      }
      if (mc) {
        report.coverageRows.push({
          viewport: "mobile",
          resolution: "390x844",
          weapon: wId,
          pose,
          glovePct: mc.glovePct,
          sleevePct: mc.sleevePct,
        });
        mobGloves.push(mc.glovePct);
        mobSleeves.push(mc.sleevePct);
        const minGlove = pose === "ads" ? MIN_ADS_GLOVE_PCT : MIN_GLOVE_PCT;
        if (mc.glovePct < minGlove) report.assertions.push(`FAIL mobile ${wId} ${pose}: glovePct ${mc.glovePct}% < ${minGlove}%`);
        if (mc.sleevePct > MAX_MOBILE_SLEEVE_PCT) report.assertions.push(`FAIL mobile ${wId} ${pose}: sleevePct ${mc.sleevePct}% > ${MAX_MOBILE_SLEEVE_PCT}%`);
      } else {
        report.assertions.push(`FAIL mobile ${wId} ${pose}: missing coverage`);
      }
    }
    // Shallow aliases so parsers that read coverage.desktop[weapon].glovePct still see a number.
    if (deskGloves.length) {
      desktopPoses.glovePct = Math.min(...deskGloves);
      desktopPoses.sleevePct = desktopPoses.hip?.sleevePct ?? desktopPoses.ads?.sleevePct ?? desktopPoses.reload?.sleevePct;
    }
    if (mobGloves.length) {
      mobilePoses.glovePct = Math.min(...mobGloves);
      mobilePoses.sleevePct = Math.max(...mobSleeves);
    }
  }
  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(report, null, 2));
  console.log(`[${stage}] Done. errors=${errors.length} assertionFailures=${report.assertions.length}`);
  if (errors.length) console.log(errors);
  if (report.assertions.length) {
    console.log(report.assertions.join("\n"));
    if (assertCov) process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.stop();
}

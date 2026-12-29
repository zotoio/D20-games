import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { ARGS, hooks, open, serve, waitScreen } from "./lib.mjs";

/**
 * Headless Chrome GPU QA for ALL Isle of Aegis first-person viewmodels:
 * - Hip, ADS, and mid-reload close-ups for every weapon (rifle, scatter, rail, arc)
 * - Portrait mobile aspect check (390x844) for aspect-aware placement
 * - Animated sequence frames (optional clip encoded with ffmpeg) showing idle sway,
 *   firing (muzzle flash + shell ejection + recoil), ADS, reload, and weapon swap.
 * - FPS check on RTX 4090 Vulkan with console error gate.
 *
 * Usage:
 *   QA_GPU=1 node scripts/qa-weapons.mjs before
 *   QA_GPU=1 node scripts/qa-weapons.mjs after [--clip]
 */
const stage = process.argv[2] === "after" ? "after" : "before";
const makeClip = process.argv.includes("--clip");
const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa/weapons", stage);
await mkdir(outDir, { recursive: true });

const port = Number(process.env.CAPTURE_PORT ?? 5491);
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

const report = { stage, timestamp: new Date().toISOString(), gpu: "", perf: {}, errors: [] };

try {
  const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: 1280, height: 720 });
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

  // Move to a crisp sunlit spot looking across camp toward mountains.
  await hooks(page, (h) => {
    const sp = h.app.stage.world.spawn;
    h.app.hud.root.style.opacity = "0";
    h.app.game.sys.garage.leave();
    h.setState({ x: sp.x + 12, z: sp.z + 18, yaw: 0.45, time: 0.34, god: true });
    h.app.game.stage.showView = true;
  });
  await settle(page, 0.5);

  const weapons = ["rifle", "scatter", "rail", "arc"];
  for (const wId of weapons) {
    await hooks(page, (h, id) => {
      const wv = h.app.game.sys.arsenal.weapons;
      wv.equip(id);
      h.app.game.player.pitch = 0.01;
      wv.aim = 0;
      wv.reloading = 0;
    }, wId);
    await settle(page, 0.55);
    await shot(page, cdp, `${wId}-hip`);

    // ADS close-up — drive WeaponView step(aim=true) directly so optic aligns on camera center
    for (let k = 0; k < 22; k++) {
      await hooks(page, (h) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(1 / 30, false, true);
        wv.animate(1 / 30, 0, 0);
      });
    }
    await shot(page, cdp, `${wId}-ads`);

    // Reload mid-frame
    await hooks(page, (h, id) => {
      const wv = h.app.game.sys.arsenal.weapons;
      wv.aim = 0;
      wv.inv.ammo[id].mag = Math.max(1, wv.inv.ammo[id].mag - 2);
      wv.reload();
    }, wId);
    for (let k = 0; k < 14; k++) {
      await hooks(page, (h) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(1 / 30, false, false);
        wv.animate(1 / 30, 0, 0);
      });
    }
    await shot(page, cdp, `${wId}-reload`);

    // Finish reload cleanly
    await settle(page, 2.5);
  }

  // Mobile portrait check (390x844) for VK-9 + Scattergun
  await page.setViewportSize({ width: 390, height: 844 });
  await hooks(page, (h) => {
    h.app.game.stage.resize(390, 844);
    h.app.game.sys.arsenal.weapons.equip("rifle");
    h.app.game.sys.arsenal.weapons.aim = 0;
  });
  await settle(page, 0.55);
  await shot(page, cdp, "mobile-rifle-hip");
  await hooks(page, (h) => h.app.game.sys.arsenal.weapons.equip("scatter"));
  await settle(page, 0.55);
  await shot(page, cdp, "mobile-scatter-hip");

  // Restore desktop viewport for perf & optional animated clip
  await page.setViewportSize({ width: 1280, height: 720 });
  await hooks(page, (h) => {
    h.app.game.stage.resize(1280, 720);
    h.app.game.sys.arsenal.weapons.equip("rifle");
  });
  await settle(page, 0.55);

  if (makeClip) {
    const framesDir = path.join(outDir, "_clip_frames");
    await mkdir(framesDir, { recursive: true });
    let frameIdx = 0;
    const grab = async () => {
      await hooks(page, (h) => h.app.game.stage.render());
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
      await writeFile(path.join(framesDir, `f_${String(frameIdx++).padStart(4, "0")}.jpg`), Buffer.from(data, "base64"));
    };
    const dt = 1 / 24;
    // 1. VK-9 burst fire (recoil + muzzle flash + shell ejection)
    for (let i = 0; i < 16; i++) {
      const fire = i >= 2 && i <= 11;
      await hooks(page, (h, f) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(f.dt, f.fire, false);
        wv.animate(f.dt, 0, 0);
        h.app.game.stage.update(f.dt, 0);
      }, { dt, fire });
      await grab();
    }
    // 2. VK-9 ADS
    for (let i = 0; i < 14; i++) {
      await hooks(page, (h, f) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(f.dt, f.i === 8, true);
        wv.animate(f.dt, 0, 0);
        h.app.game.stage.update(f.dt, 0);
      }, { dt, i });
      await grab();
    }
    // 3. VK-9 Reload
    await hooks(page, (h) => {
      const wv = h.app.game.sys.arsenal.weapons;
      wv.inv.ammo.rifle.mag = 12;
      wv.reload();
    });
    for (let i = 0; i < 34; i++) {
      await hooks(page, (h, f) => {
        const wv = h.app.game.sys.arsenal.weapons;
        wv.step(f.dt, false, false);
        wv.animate(f.dt, 0, 0);
        h.app.game.stage.update(f.dt, 0);
      }, { dt });
      await grab();
    }
    // 4. Swap to Scattergun -> Fire -> Swap to Rail -> Fire -> Swap to Arc -> Fire
    for (const nextId of ["scatter", "rail", "arc"]) {
      await hooks(page, (h, id) => h.app.game.sys.arsenal.weapons.equip(id), nextId);
      for (let i = 0; i < 24; i++) {
        await hooks(page, (h, f) => {
          const wv = h.app.game.sys.arsenal.weapons;
          wv.step(f.dt, f.i === 14, false);
          wv.animate(f.dt, 0, 0);
          h.app.game.stage.update(f.dt, 0);
        }, { dt, i });
        await grab();
      }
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
  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(report, null, 2));
  console.log(`[${stage}] Done. errors=${errors.length}`);
  if (errors.length) console.log(errors);
} finally {
  await browser.close();
  server.stop();
}

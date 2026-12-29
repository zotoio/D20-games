import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { ARGS, hooks, open, serve, waitScreen } from "./lib.mjs";

/**
 * Deterministic RTX GPU capture & benchmark harness for the Citadel living-city pass.
 * Usage:
 *   QA_GPU=1 node scripts/capture-city-qa.mjs before
 *   QA_GPU=1 node scripts/capture-city-qa.mjs after
 *   QA_GPU=1 QA_MOBILE=1 node scripts/capture-city-qa.mjs after
 *   QA_GPU=1 QA_RECORD=1 node scripts/capture-city-qa.mjs after
 */
const stage = process.argv[2] === "after" ? "after" : "before";
const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa", stage);
await mkdir(outDir, { recursive: true });

const port = Number(process.env.CAPTURE_PORT ?? 5289);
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

/** Local (u, v) -> world (x, z) matching citygen.ts siteFrame. */
const SHOT_DEFS = [
  { name: "01-street-level", u: -24, v: 82, h: 1.75, lu: -14, lv: 34, lh: 4.5, time: 0.38, weather: "clear", free: true },
  { name: "02-market-square", u: -31, v: 62, h: 2.2, lu: -52, lv: 44, lh: 2.2, time: 0.39, weather: "clear", free: true },
  { name: "03-shop-window", u: -54.5, v: 49.0, h: 1.8, lu: -62.5, lv: 48.5, lh: 2.0, time: 0.72, weather: "clear", free: true },
  { name: "04-fires-dusk", u: -24, v: 68, h: 1.85, lu: -46, lv: 46, lh: 2.1, time: 0.742, weather: "clear", free: true },
  { name: "05-fires-night", u: -24, v: 66, h: 1.85, lu: -44, lv: 44, lh: 2.0, time: 0.93, weather: "clear", free: true },
  { name: "06-crowd-life", u: -40, v: 56, h: 1.75, lu: -50, lv: 46, lh: 1.5, time: 0.41, weather: "clear", free: true },
  { name: "07-rooftop", u: 28, v: 86, h: 32, lu: -32, lv: 24, lh: 6, time: 0.37, weather: "clear", free: true },
  { name: "08-approach", u: -112, v: 118, h: 22, lu: -14, lv: 28, lh: 12, time: 0.38, weather: "clear", free: true },
  { name: "09-alley-life", u: -48, v: 37, h: 1.9, lu: -48, lv: 56, lh: 2.2, time: 0.735, weather: "clear", free: true },
];

async function settle(page, seconds = 1.6) {
  await hooks(
    page,
    (h, s) => {
      h.step(s, true);
    },
    seconds,
  );
}

async function applyCamera(page, def) {
  await hooks(
    page,
    (h, d) => {
      const g = h.app.game;
      const { city } = g.stage.world;
      const c = Math.cos(city.yaw);
      const s = Math.sin(city.yaw);
      const at = (u, v) => ({ x: city.x + u * c + v * s, z: city.z - u * s + v * c });
      const pos = at(d.u, d.v);
      const look = at(d.lu, d.lv);
      g.sys.garage.leave();
      g.sys.lamp.on = false;
      h.settings({ weather: d.weather, timeFlows: false });
      h.setState({ x: pos.x, y: city.y + 0.5, z: pos.z, time: d.time, god: true });
      h.app.hud.root.style.opacity = "0";
      g.stage.showView = false;
      const dx = look.x - pos.x;
      const dz = look.z - pos.z;
      const dy = city.y + d.lh - (city.y + d.h);
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      g.player.yaw = yaw;
      g.player.pitch = pitch;
      g.stage.camera.position.set(pos.x, city.y + d.h, pos.z);
      g.stage.camera.rotation.set(pitch, yaw, 0, "YXZ");
      g.stage.camera.updateMatrixWorld();
      // Step several frames so crowd, fires, sky, fog, and shadows converge without overriding free camera.
      for (let i = 0; i < 45; i++) {
        g.stage.camera.position.set(pos.x, city.y + d.h, pos.z);
        g.stage.camera.rotation.set(pitch, yaw, 0, "YXZ");
        g.stage.camera.updateMatrixWorld();
        g.stage.update(1 / 30, 0);
      }
      g.stage.camera.position.set(pos.x, city.y + d.h, pos.z);
      g.stage.camera.rotation.set(pitch, yaw, 0, "YXZ");
      g.stage.camera.updateMatrixWorld();
      g.stage.render();
    },
    def,
  );
}

async function measurePreset(page, quality, def) {
  await hooks(
    page,
    (h, q) => {
      h.settings({ quality: q, autoScale: false });
    },
    quality,
  );
  await page.waitForTimeout(400);
  await waitScreen(page, null, 240_000);
  await hooks(page, (h) => h.manual(true));
  await applyCamera(page, def);
  const res = await hooks(
    page,
    (h, d) => {
      const g = h.app.game;
      const { city } = g.stage.world;
      const c = Math.cos(city.yaw);
      const s = Math.sin(city.yaw);
      const at = (u, v) => ({ x: city.x + u * c + v * s, z: city.z - u * s + v * c });
      const pos = at(d.u, d.v);
      const look = at(d.lu, d.lv);
      const yaw = Math.atan2(-(look.x - pos.x), -(look.z - pos.z));
      const pitch = Math.atan2(d.lh - d.h, Math.hypot(look.x - pos.x, look.z - pos.z));
      const gl = h.app.renderer.getContext();
      const buf = new Uint8Array(4);
      // Warmup
      for (let i = 0; i < 6; i++) {
        g.stage.camera.position.set(pos.x, city.y + d.h, pos.z);
        g.stage.camera.rotation.set(pitch, yaw, 0, "YXZ");
        g.stage.update(1 / 60, 0);
        g.stage.render();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      }
      const n = 60;
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        g.stage.camera.position.set(pos.x, city.y + d.h, pos.z);
        g.stage.camera.rotation.set(pitch, yaw, 0, "YXZ");
        g.stage.update(1 / 60, 0);
        g.stage.render();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      }
      const elapsed = performance.now() - t0;
      const info = h.app.renderer.info;
      const prevAuto = info.autoReset;
      info.autoReset = false;
      info.reset();
      g.stage.render();
      const singleCalls = info.render.calls;
      const singleTris = info.render.triangles;
      info.autoReset = prevAuto;
      return {
        frames: n,
        msPerFrame: Number((elapsed / n).toFixed(2)),
        fps: Number(((n * 1000) / Math.max(elapsed, 0.001)).toFixed(1)),
        calls: singleCalls,
        triangles: singleTris,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        cityStats: g.stage.cityStats,
      };
    },
    def,
  );
  console.log(`[${stage}] perf ${quality}:`, JSON.stringify(res));
  return res;
}

const metrics = {
  stage,
  timestamp: new Date().toISOString(),
  gpu: "",
  viewport: { width: 1920, height: 1080 },
  shots: {},
  perf: {},
  mobile: null,
  errors: [],
};

try {
  const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: 1920, height: 1080 });
  const cdp = await page.context().newCDPSession(page);
  await waitScreen(page, "title", 180_000);
  await hooks(page, (h) => {
    h.settings({ quality: "ultra", autoScale: false, weather: "clear", shadows: true, startKit: "all", infiniteAmmo: true, grain: 0, fringe: 0.15, showClock: false, timeFlows: false });
    h.setSeed(1977);
  });
  await page.waitForTimeout(500);
  await waitScreen(page, null, 300_000);
  metrics.gpu = await hooks(page, (h) => {
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  console.log(`[${stage}] GPU: ${metrics.gpu}`);
  await hooks(page, (h) => h.manual(true));
  await page.waitForTimeout(1000);

  for (const def of SHOT_DEFS) {
    await applyCamera(page, def);
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    const fp = path.join(outDir, `${def.name}.jpg`);
    await writeFile(fp, Buffer.from(data, "base64"));
    const diag = await hooks(page, (h) => h.getDiagnostics());
    metrics.shots[def.name] = { calls: diag.calls, triangles: diag.triangles, geometries: diag.geometries, textures: diag.textures, biome: diag.game?.biome ?? null };
    console.log(`[${stage}] ${def.name}.jpg — calls=${diag.calls} tris=${diag.triangles}`);
  }

  // Also grab a player-HUD shot looking down the main market street with weapon visible
  await hooks(page, (h) => {
    const g = h.app.game;
    const { city } = g.stage.world;
    const c = Math.cos(city.yaw);
    const s = Math.sin(city.yaw);
    const at = (u, v) => ({ x: city.x + u * c + v * s, z: city.z - u * s + v * c });
    const pos = at(-24, 78);
    const look = at(-42, 42);
    g.stage.showView = true;
    h.app.hud.root.style.opacity = "1";
    g.sys.arsenal.weapons.equip("rifle");
    h.settings({ weather: "clear" });
    h.setState({ x: pos.x, y: city.y + 0.4, z: pos.z, yaw: Math.atan2(-(look.x - pos.x), -(look.z - pos.z)), pitch: 0.04, time: 0.39, god: true });
    h.step(0.4, false);
    g.stage.render();
  });
  await settle(page, 0.25);
  {
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    await writeFile(path.join(outDir, "10-hud-fps.jpg"), Buffer.from(data, "base64"));
    console.log(`[${stage}] 10-hud-fps.jpg saved`);
  }

  // Benchmark densest city view (market square looking across stalls, shops, crowd, fires & towers)
  const benchDef = SHOT_DEFS[1];
  for (const q of ["ultra", "high", "medium", "low"]) {
    metrics.perf[q] = await measurePreset(page, q, benchDef);
  }

  if (process.env.QA_MOBILE === "1") {
    const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const mPage = await mCtx.newPage();
    const mCdp = await mPage.context().newCDPSession(mPage);
    await mPage.goto(`${server.base}/play/?qa=1&seed=1977`);
    await waitScreen(mPage, "title", 180_000);
    await hooks(mPage, (h) => {
      h.settings({ quality: "medium", autoScale: false, weather: "clear", timeFlows: false });
      h.setSeed(1977);
    });
    await mPage.waitForTimeout(400);
    await waitScreen(mPage, null, 300_000);
    await hooks(mPage, (h) => h.manual(true));
    await applyCamera(mPage, SHOT_DEFS[1]);
    await hooks(mPage, (h) => {
      h.app.hud.root.style.opacity = "1";
      h.app.game.stage.showView = true;
      h.app.game.stage.render();
    });
    const { data } = await mCdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    await writeFile(path.join(outDir, "mobile-390x844.jpg"), Buffer.from(data, "base64"));
    metrics.mobile = await hooks(mPage, (h) => {
      const i = h.app.renderer.info;
      return { calls: i.render.calls, triangles: i.render.triangles, screen: h.app.screen };
    });
    console.log(`[${stage}] mobile-390x844.jpg:`, JSON.stringify(metrics.mobile));
    await mCtx.close();
  }

  // Optional 18-second walkthrough clip at 1280x720 encoded via ffmpeg
  if (process.env.QA_RECORD === "1") {
    const clipDir = path.join(outDir, "_frames");
    await mkdir(clipDir, { recursive: true });
    const rCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const rPage = await rCtx.newPage();
    const rCdp = await rPage.context().newCDPSession(rPage);
    await rPage.goto(`${server.base}/play/?qa=1&seed=1977`);
    await waitScreen(rPage, "title", 180_000);
    await hooks(rPage, (h) => {
      h.settings({ quality: "ultra", autoScale: false, weather: "clear", shadows: true, grain: 0, fringe: 0.1, showClock: false, timeFlows: false });
      h.setSeed(1977);
    });
    await rPage.waitForTimeout(400);
    await waitScreen(rPage, null, 300_000);
    await hooks(rPage, (h) => {
      h.manual(true);
      h.app.hud.root.style.opacity = "0";
      h.app.game.stage.showView = false;
    });
    // 18s at 20fps = 360 frames sweeping from approach -> street -> market -> dusk fires -> rooftop
    const totalFrames = 360;
    const keyframes = [
      { t: 0.0, u: -82, v: 92, h: 14.0, lu: -32, lv: 48, lh: 5.0, time: 0.39 },
      { t: 0.22, u: -24, v: 78, h: 2.0, lu: -40, lv: 44, lh: 2.4, time: 0.40 },
      { t: 0.44, u: -32, v: 58, h: 1.9, lu: -54, lv: 44, lh: 2.0, time: 0.42 },
      { t: 0.64, u: -44, v: 36, h: 1.9, lu: -46, lv: 52, lh: 2.0, time: 0.72 },
      { t: 0.82, u: -24, v: 64, h: 2.2, lu: -48, lv: 46, lh: 2.2, time: 0.755 },
      { t: 1.0, u: 16, v: 78, h: 24.0, lu: -34, lv: 36, lh: 4.0, time: 0.755 },
    ];
    for (let f = 0; f < totalFrames; f++) {
      const k = f / (totalFrames - 1);
      let a = keyframes[0];
      let b = keyframes[keyframes.length - 1];
      for (let i = 0; i < keyframes.length - 1; i++) {
        if (k >= keyframes[i].t && k <= keyframes[i + 1].t) {
          a = keyframes[i];
          b = keyframes[i + 1];
          break;
        }
      }
      const u = (k - a.t) / Math.max(1e-4, b.t - a.t);
      const s = u * u * (3 - 2 * u);
      const ler = (x, y) => x + (y - x) * s;
      const cur = {
        u: ler(a.u, b.u),
        v: ler(a.v, b.v),
        h: ler(a.h, b.h),
        lu: ler(a.lu, b.lu),
        lv: ler(a.lv, b.lv),
        lh: ler(a.lh, b.lh),
        time: ler(a.time, b.time),
      };
      await hooks(
        rPage,
        (h, d) => {
          const g = h.app.game;
          const { city } = g.stage.world;
          const co = Math.cos(city.yaw);
          const si = Math.sin(city.yaw);
          const at = (uu, vv) => ({ x: city.x + uu * co + vv * si, z: city.z - uu * si + vv * co });
          const pos = at(d.u, d.v);
          const look = at(d.lu, d.lv);
          g.stage.sky.time = d.time;
          const yaw = Math.atan2(-(look.x - pos.x), -(look.z - pos.z));
          const pitch = Math.atan2(d.lh - d.h, Math.hypot(look.x - pos.x, look.z - pos.z));
          g.stage.camera.position.set(pos.x, city.y + d.h, pos.z);
          g.stage.camera.rotation.set(pitch, yaw, 0, "YXZ");
          g.stage.camera.updateMatrixWorld();
          g.stage.update(1 / 20, 0);
          g.stage.camera.position.set(pos.x, city.y + d.h, pos.z);
          g.stage.camera.rotation.set(pitch, yaw, 0, "YXZ");
          g.stage.camera.updateMatrixWorld();
          g.stage.render();
        },
        cur,
      );
      const { data } = await rCdp.send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
      await writeFile(path.join(clipDir, `f_${String(f).padStart(4, "0")}.jpg`), Buffer.from(data, "base64"));
      if (f % 60 === 0) console.log(`[${stage}] walkthrough frame ${f}/${totalFrames}`);
    }
    await rCtx.close();
  }

  metrics.errors = errors;
  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(metrics, null, 2));
  console.log(`[${stage}] Done. errors=${errors.length}`);
  if (errors.length) console.log(errors);
} finally {
  await browser.close();
  server.stop();
}

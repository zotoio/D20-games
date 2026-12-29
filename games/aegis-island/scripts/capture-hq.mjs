import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { ARGS, hooks, open, serve, waitScreen } from "./lib.mjs";

/**
 * Deterministic RTX 4090 before/after visual verification capture script for Isle of Aegis.
 * Captures identical 1920x1080 viewpoints, optional mobile 390x780 check, and frame timings.
 *
 * Usage:
 *   QA_GPU=1 node scripts/capture-hq.mjs before
 *   QA_GPU=1 node scripts/capture-hq.mjs after
 *   QA_GPU=1 QA_MOBILE=1 node scripts/capture-hq.mjs after
 */
const stage = process.argv[2] === "after" ? "after" : "before";
const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "artifacts/comfy-hq", stage);
await mkdir(outDir, { recursive: true });

const port = Number(process.env.CAPTURE_PORT ?? 5281);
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

async function settle(page, seconds = 1.5) {
  await hooks(
    page,
    (h, s) => {
      h.step(s, true);
    },
    seconds,
  );
}

async function shot(page, cdp, name, setupFn, arg = null, settleSec = 1.5) {
  await hooks(page, setupFn, arg);
  await settle(page, settleSec);
  const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
  const fp = path.join(outDir, `${name}.jpg`);
  await writeFile(fp, Buffer.from(data, "base64"));
  const diag = await hooks(page, (h) => h.getDiagnostics());
  console.log(`[${stage}] ${name}.jpg — calls=${diag.calls} tris=${diag.triangles} biome=${diag.game?.biome}`);
  return {
    calls: diag.calls,
    triangles: diag.triangles,
    geometries: diag.geometries,
    textures: diag.textures,
    biome: diag.game?.biome ?? null,
    objects: diag.objects,
  };
}

async function measurePerf(page, quality) {
  await hooks(
    page,
    (h, q) => {
      h.settings({ quality: q, autoScale: false });
    },
    quality,
  );
  // Warm up shaders and chunk streaming.
  await settle(page, 1.0);
  const result = await hooks(page, (h) => {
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
  console.log(`[${stage}] perf ${quality}:`, JSON.stringify(result));
  return result;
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
    h.settings({ quality: "ultra", autoScale: false, weather: "clear", shadows: true, startKit: "all", infiniteAmmo: true, grain: 0, fringe: 0.2, showClock: false });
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

  // Wait for async GLB/PBR textures if present.
  await page.waitForTimeout(1500);
  await settle(page, 2.0);

  // 01: Coast vista looking over palms, surf, and island interior.
  metrics.shots["01-coast-vista"] = await shot(page, cdp, "01-coast-vista", (h) => {
    const sp = h.app.stage.world.spawn;
    h.settings({ weather: "clear" });
    h.app.game.sys.garage.leave();
    h.app.game.sys.arsenal.weapons.equip("rifle");
    h.app.game.player.pitch = 0.04;
    h.setState({ x: sp.x + 18, z: sp.z + 24, yaw: 0.52, time: 0.34, god: true });
  });

  // 02: Camp NPC closeup (Commander Ines Okafor + camp structures).
  metrics.shots["02-camp-npc-closeup"] = await shot(page, cdp, "02-camp-npc-closeup", (h) => {
    const n = h.app.game.sys.scenery.npcs.find((q) => q.id === "okafor") ?? h.app.game.sys.scenery.npcs[0];
    h.app.game.sys.garage.leave();
    const yaw = Math.atan2(2.6, 2.4);
    h.app.game.player.pitch = 0.02;
    h.setState({ x: n.x + 2.6, z: n.z + 2.4, yaw, time: 0.34, god: true });
  });

  // 03: City street + Citadel towers + enemies.
  metrics.shots["03-city-street"] = await shot(page, cdp, "03-city-street", (h) => {
    const g = h.app.game;
    const { city } = h.app.stage.world;
    h.settings({ weather: "clear" });
    g.sys.garage.leave();
    g.sys.arsenal.weapons.equip("rifle");
    g.player.pitch = 0.06;
    h.setState({ x: city.x + 28, z: city.z + 48, yaw: 0.45, time: 0.36, god: true });
    // Position a visible drone nearby if none are close.
    g.sys.machines.hunt("drone", { x: city.x + 16, y: city.y + 4.8, z: city.z + 34 });
  });

  // 04: Rainforest canopy + wildlife.
  metrics.shots["04-rainforest-wildlife"] = await shot(page, cdp, "04-rainforest-wildlife", (h) => {
    const g = h.app.game;
    const road = g.stage.world.roads.find((r) => r.id === "forest-trail");
    const pt = road?.points[10] ?? g.stage.world.forest;
    const nx = road?.points[14] ?? { x: pt.x + 8, z: pt.z + 8 };
    h.settings({ weather: "clear" });
    g.sys.garage.leave();
    g.player.pitch = 0.05;
    h.setState({ x: pt.x, z: pt.z, yaw: Math.atan2(-(nx.x - pt.x), -(nx.z - pt.z)), time: 0.42, god: true });
    h.spawn("moss-tapir", pt.x + 5, pt.z + 4, 2);
  });

  // 05: Rover exterior on road overlooking volcano.
  metrics.shots["05-rover-exterior"] = await shot(page, cdp, "05-rover-exterior", (h) => {
    const g = h.app.game;
    const v = g.sys.garage.vehicles.find((q) => q.id === "rover-camp") ?? g.sys.garage.vehicles[0];
    const road = g.stage.world.roads.find((r) => r.id === "camp-road");
    const pts = [...(road?.points ?? [])].reverse();
    const a = pts[5] ?? { x: v.x, z: v.z };
    const b = pts[8] ?? { x: a.x, z: a.z - 10 };
    const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    v.reset();
    v.place(a.x, g.stage.collision.groundAt(a.x, a.z, 1e4, 0), a.z, yaw, v.def.hp);
    g.sys.garage.enter(v);
    g.sys.garage.cockpit = false;
    g.player.yaw = yaw + 0.55;
    g.player.pitch = -0.14;
    h.setState({ time: 0.38, god: true });
  });

  // 06: Rover cockpit interior view.
  metrics.shots["06-rover-cockpit"] = await shot(page, cdp, "06-rover-cockpit", (h) => {
    const g = h.app.game;
    if (g.sys.garage.riding) {
      g.sys.garage.cockpit = true;
      g.player.yaw = g.sys.garage.riding.yaw;
      g.player.pitch = -0.02;
    }
  });

  // 07: Volcano dusk caldera, basalt rock, lava, Nexus relay.
  metrics.shots["07-volcano-dusk"] = await shot(page, cdp, "07-volcano-dusk", (h) => {
    const g = h.app.game;
    g.sys.garage.leave();
    g.sys.garage.cockpit = false;
    h.settings({ weather: "clear" });
    g.player.pitch = 0.04;
    h.setState({ x: -16, y: 162.5, z: 32, yaw: -0.45, time: 0.72, god: true });
  });

  // 08: Caves bioluminescence, rock shell, crystals.
  metrics.shots["08-caves-biolum"] = await shot(page, cdp, "08-caves-biolum", (h) => {
    const g = h.app.game;
    g.sys.garage.leave();
    g.sys.lamp.on = true;
    g.player.pitch = 0.02;
    h.setState({ x: -726, y: 9.2, z: 5.5, yaw: -Math.PI / 2, time: 0.5, god: true });
  });

  // 09: City rain-slicked dusk mood.
  metrics.shots["09-city-rain-dusk"] = await shot(
    page,
    cdp,
    "09-city-rain-dusk",
    (h) => {
      const g = h.app.game;
      const { city } = h.app.stage.world;
      g.sys.garage.leave();
      g.sys.lamp.on = false;
      h.settings({ weather: "rain" });
      g.player.pitch = 0.08;
      h.setState({ x: city.x + 14, z: city.z + 44, yaw: 0.28, time: 0.725, god: true });
    },
    null,
    3.0,
  );

  // 10: Weapon closeup (VK-9 Pulse Rifle).
  metrics.shots["10-weapon-closeup"] = await shot(page, cdp, "10-weapon-closeup", (h) => {
    const g = h.app.game;
    const sp = h.app.stage.world.spawn;
    h.settings({ weather: "clear" });
    g.sys.garage.leave();
    g.sys.arsenal.weapons.equip("rifle");
    g.player.pitch = 0.02;
    h.setState({ x: sp.x + 10, z: sp.z + 10, yaw: 0.8, time: 0.36, god: true });
  });

  // 11: Aerial volcano & island vista (no HUD).
  metrics.shots["11-aerial-vista"] = await shot(page, cdp, "11-aerial-vista", (h) => {
    const g = h.app.game;
    const { volcano: v } = g.stage.world;
    h.app.hud.root.style.opacity = "0";
    g.stage.showView = false;
    g.stage.camera.position.set(v.x + 150, 215, v.z + 150);
    g.stage.camera.lookAt(v.x, 145, v.z);
    g.stage.camera.updateMatrixWorld();
    h.setState({ time: 0.73, god: true });
  });

  // Restore HUD + weapon and benchmark all 4 quality tiers at coast vista.
  await hooks(page, (h) => {
    h.app.hud.root.style.opacity = "1";
    h.app.game.stage.showView = true;
    const sp = h.app.stage.world.spawn;
    h.settings({ weather: "clear" });
    h.setState({ x: sp.x + 18, z: sp.z + 24, yaw: 0.52, time: 0.34, god: true });
  });
  for (const q of ["ultra", "high", "medium", "low"]) {
    metrics.perf[q] = await measurePerf(page, q);
  }

  // Optional mobile viewport check (390x780).
  if (process.env.QA_MOBILE === "1") {
    const mCtx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    const mPage = await mCtx.newPage();
    const mCdp = await mPage.context().newCDPSession(mPage);
    await mPage.goto(`${server.base}/play/?qa=1&seed=1977`);
    await waitScreen(mPage, "title", 180_000);
    await hooks(mPage, (h) => {
      h.settings({ quality: "medium", autoScale: false, weather: "clear" });
      h.setSeed(1977);
    });
    await mPage.waitForTimeout(500);
    await waitScreen(mPage, null, 300_000);
    await hooks(mPage, (h) => h.manual(true));
    await settle(mPage, 1.5);
    const { data } = await mCdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    await writeFile(path.join(outDir, "mobile-390x780.jpg"), Buffer.from(data, "base64"));
    metrics.mobile = await hooks(mPage, (h) => {
      const i = h.app.renderer.info;
      return { calls: i.render.calls, triangles: i.render.triangles, screen: h.app.screen };
    });
    console.log(`[${stage}] mobile 390x780:`, JSON.stringify(metrics.mobile));
    await mCtx.close();
  }

  metrics.errors = errors;
  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(metrics, null, 2));
  const sz = await stat(path.join(outDir, "01-coast-vista.jpg"));
  console.log(`[${stage}] Done. Sample size=${sz.size}B errors=${errors.length}`);
  if (errors.length) console.log(errors);
} finally {
  await browser.close();
  server.stop();
}

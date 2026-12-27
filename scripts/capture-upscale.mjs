#!/usr/bin/env node
/**
 * Deterministic real-GPU (RTX 4090) headless capture for Isle of Aegis & Helios Drift.
 * Captures identical viewpoints for `before` and `after` comparisons, motion frame sequences,
 * and real-GPU performance benchmarks across quality tiers.
 *
 * Usage: node scripts/capture-upscale.mjs before|after [--aegis-only|--helios-only]
 */
import { execFile, spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const FFMPEG =
  process.env.FFMPEG_BIN ??
  "/home/andrewv/.local/share/ogs-local-gpu/venvs/trellis2/lib/python3.10/site-packages/imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v9.0.2";

async function encodeMp4(framesDir, outMp4, fps = 30) {
  await execFileAsync(FFMPEG, [
    "-y",
    "-framerate",
    String(fps),
    "-i",
    path.join(framesDir, "f-%04d.jpg"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "21",
    "-preset",
    "fast",
    "-movflags",
    "+faststart",
    outMp4,
  ]);
}

const root = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(root, "games/aegis-island/package.json"));
const { chromium } = require("playwright");
const stageArg = process.argv[2];
if (stageArg !== "before" && stageArg !== "after") {
  console.error("Usage: node scripts/capture-upscale.mjs before|after [--aegis-only|--helios-only]");
  process.exit(1);
}
const runAegis = !process.argv.includes("--helios-only");
const runHelios = !process.argv.includes("--aegis-only");

const GPU_ARGS = [
  "--enable-gpu",
  `--use-angle=${process.env.QA_ANGLE ?? "vulkan"}`,
  "--ignore-gpu-blocklist",
  "--mute-audio",
  "--autoplay-policy=no-user-gesture-required",
  "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding",
];

async function launchGpuBrowser() {
  const executablePath = process.env.CHROME_PATH;
  return chromium.launch({
    headless: true,
    args: GPU_ARGS,
    ...(executablePath ? { executablePath } : {}),
  });
}

async function serveAegis(port) {
  const child = spawn(process.execPath, [path.join(root, "games/aegis-island/server/index.mjs")], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((resolve, reject) => {
    child.stdout.once("data", resolve);
    child.once("exit", () => reject(new Error("Aegis server exited early; run pnpm build first")));
  });
  return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

async function serveHelios(port) {
  const dir = path.join(root, "games/helios-drift");
  const child = spawn(
    process.execPath,
    [path.join(dir, "node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { cwd: dir, stdio: ["ignore", "pipe", "inherit"] },
  );
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => String(d).includes(String(port)) && resolve());
    child.once("exit", () => reject(new Error("Helios server exited early; run pnpm build first")));
  });
  return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

const hooks = (page, fn, arg) => page.evaluate(`(${fn})(window.__GAME_TEST_HOOKS__, ${JSON.stringify(arg ?? null)})`);

async function captureAegis(browser) {
  const outDir = path.join(root, "games/aegis-island/artifacts/upscale", stageArg);
  const motionDir = path.join(outDir, "motion");
  await mkdir(motionDir, { recursive: true });
  const srv = await serveAegis(5241);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e.stack ?? e)));

  const H = (fn, arg) => hooks(page, fn, arg);
  const shot = (name) => page.screenshot({ path: path.join(outDir, `${name}.jpg`), type: "jpeg", quality: 90, timeout: 60_000 });

  try {
    await page.goto(`${srv.base}/play/?qa=1&seed=1977`);
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__?.app.screen === "title" && !window.__GAME_TEST_HOOKS__.app.busy, null, { timeout: 120_000 });

    await H((h) => {
      h.settings({ quality: "ultra", shadows: true, autoScale: false, weather: "clear", timeFlows: false, grain: 0.4, fringe: 0.4, showClock: false });
      h.setSeed(1977);
    });
    await page.waitForTimeout(300);
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__?.app.screen === null && !window.__GAME_TEST_HOOKS__.app.busy, null, { timeout: 180_000 });
    await H((h) => h.manual(true));

    const gpu = await H((h) => {
      const gl = h.app.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
    console.log(`[aegis/${stageArg}] GPU: ${gpu}`);

    const metrics = { stage: stageArg, gpu, shots: {}, perf: {}, errors: [] };

    const recordShot = async (name, setupFn, arg) => {
      await H(setupFn, arg);
      await shot(name);
      const d = await H((h) => h.getDiagnostics());
      metrics.shots[name] = { calls: d.calls, triangles: d.triangles, geometries: d.geometries, textures: d.textures, biome: d.game.biome };
      console.log(`  [aegis/${stageArg}] ${name}: calls=${d.calls} tris=${d.triangles}`);
    };

    // 1. Coastline golden-hour vista overlooking ocean & camp
    await recordShot("01-coast-vista", (h) => {
      h.settings({ weather: "clear" });
      h.setState({ x: -395, z: 668, yaw: 0.85, pitch: -0.04, time: 0.68, god: true });
      h.app.hud.clear();
      h.step(0.5);
    });

    // 2. Resistance camp NPC close-up (Okafor + weapon + armor/visor/cloth)
    await recordShot("02-camp-npc-closeup", (h) => {
      const n = h.app.game.sys.scenery.npcs.find((q) => q.id === "okafor");
      h.setState({ x: n.x + 2.2, z: n.z + 2.0, y: n.y + 0.1, yaw: Math.atan2(2.2, 2.0), pitch: -0.02, time: 0.42, god: true });
      h.app.hud.clear();
      h.step(0.4);
    });

    // 3. Citadel street combat with hostile robots & first-person rifle viewmodel
    await recordShot("03-city-combat", (h) => {
      const g = h.app.game;
      const q = g.stage.world.garrisons.find((o) => o.id === "city-gate");
      h.setState({ x: q.x - 26, z: q.z + 4, yaw: -1.42, pitch: 0.04, time: 0.66, god: true });
      h.app.hud.clear();
      h.step(1.2);
    });

    // 4. Rainforest canopy, sun shafts & close-up wildlife herd
    await recordShot("04-rainforest-wildlife", (h) => {
      const g = h.app.game;
      h.settings({ creatures: 0, temper: "tame", wariness: 0, weather: "clear" });
      g.sys.fauna.wildlife.list.length = 0;
      const s = { x: 262, z: -520, yaw: -0.35, pitch: -0.06, time: 0.36, god: true };
      h.setState(s);
      h.step(0.2, false);
      const ids = h.speciesIds.rainforest.slice(0, 5);
      const f = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
      ids.forEach((id, i) => {
        const side = (i - 2) * 1.9;
        const far = 5.5 + (i % 2) * 2.0;
        h.spawn(id, s.x + f[0] * far - f[1] * side, s.z + f[1] * far + f[0] * side, 1, 0);
      });
      h.app.hud.clear();
      h.step(0.6);
    });

    // 5. Rover exterior driving
    await recordShot("05-rover-exterior", (h) => {
      const g = h.app.game;
      const v = g.sys.garage.vehicles.find((o) => o.id === "rover-camp");
      h.setState({ x: v.x + 2.4, z: v.z, y: v.y + 0.3, yaw: Math.PI / 2, time: 0.64, god: true });
      g.sys.garage.enter(v);
      g.sys.garage.cockpit = false;
      h.hold("forward", true);
      h.step(1.4);
      h.hold("forward", false);
      h.app.hud.clear();
      h.step(0.1);
    });

    // 6. Rover cockpit view
    await recordShot("06-rover-cockpit", (h) => {
      const g = h.app.game;
      g.sys.garage.cockpit = true;
      h.hold("forward", true);
      h.step(0.6);
      h.hold("forward", false);
      h.app.hud.clear();
      h.step(0.1);
      g.sys.garage.leave();
    });

    // 7. Volcano caldera at dramatic golden dusk
    await recordShot("07-volcano-dusk", (h) => {
      h.settings({ weather: "clear" });
      h.setState({ x: -18, y: 163, z: 22, yaw: 0.2, pitch: -0.08, time: 0.72, god: true });
      h.app.hud.clear();
      h.step(0.6);
    });

    // 8. Caves bioluminescent cavern & crystals
    await recordShot("08-caves-biolum", (h) => {
      const g = h.app.game;
      const room = g.stage.world.caveNodes.find((q) => q.r > 5) ?? g.stage.world.caveNodes[0];
      h.setState({ x: room.x, y: room.floor + 1.6, z: room.z, yaw: -1.4, pitch: -0.04, time: 0.5, god: true });
      h.app.hud.clear();
      h.step(0.6);
    });

    // Motion sequence: wildlife + NPC movement (8 frames @ 0.18s intervals)
    await H((h) => {
      const g = h.app.game;
      h.settings({ creatures: 0, temper: "tame", wariness: 0, weather: "clear" });
      g.sys.fauna.wildlife.list.length = 0;
      const s = { x: 262, z: -520, yaw: -0.35, pitch: -0.05, time: 0.4, god: true };
      h.setState(s);
      const ids = h.speciesIds.rainforest.slice(0, 4);
      const f = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
      ids.forEach((id, i) => h.spawn(id, s.x + f[0] * 6.5 - f[1] * ((i - 1.5) * 2.2), s.z + f[1] * 6.5 + f[0] * ((i - 1.5) * 2.2), 1, 0));
      for (const c of g.sys.fauna.wildlife.list) c.mood = "roam";
      h.app.hud.clear();
      h.step(0.2);
    });
    for (let i = 0; i < 8; i++) {
      await page.screenshot({ path: path.join(motionDir, `wildlife-${String(i).padStart(2, "0")}.jpg`), type: "jpeg", quality: 85 });
      await H((h) => h.step(0.18));
    }

    // Actual-gameplay MP4 video (7s @ 30fps = 210 frames) showing natural movement, swaying palms, clouds, rigged NPCs & rover!
    if (stageArg === "after") {
      const vidFrames = path.join(outDir, "_video_frames");
      await rm(vidFrames, { recursive: true, force: true });
      await mkdir(vidFrames, { recursive: true });
      let fIdx = 0;
      const grab = async (dt = 1 / 30) => {
        await page.screenshot({ path: path.join(vidFrames, `f-${String(fIdx++).padStart(4, "0")}.jpg`), type: "jpeg", quality: 84 });
        await H((h, d) => h.step(d), dt);
      };
      // Segment 1 (0..2.5s): Coastline sprint past Blender palms, wildflowers & clouds
      await H((h) => {
        h.settings({ quality: "ultra", weather: "clear", autoScale: false });
        h.setState({ x: -395, z: 668, yaw: 0.72, pitch: -0.02, time: 0.67, god: true });
        h.app.hud.clear();
        h.hold("forward", true);
        h.hold("sprint", true);
        h.step(0.1);
      });
      for (let i = 0; i < 75; i++) {
        await H((h, k) => {
          const pl = h.app.game.player;
          pl.yaw += Math.sin(k * 0.08) * 0.008;
        }, i);
        await grab(1 / 30);
      }
      await H((h) => {
        h.hold("forward", false);
        h.hold("sprint", false);
      });
      // Segment 2 (2.5..4.5s): Orbit around Blender-rigged Commander Okafor breathing & looking at player
      await H((h) => {
        const n = h.app.game.sys.scenery.npcs.find((q) => q.id === "okafor");
        h.setState({ x: n.x + 2.4, z: n.z + 2.1, y: n.y + 0.1, yaw: Math.atan2(2.4, 2.1), pitch: -0.02, time: 0.44, god: true });
        h.app.hud.clear();
        h.step(0.1);
      });
      for (let i = 0; i < 60; i++) {
        await H((h, k) => {
          const n = h.app.game.sys.scenery.npcs.find((q) => q.id === "okafor");
          const a = 0.65 + k * 0.018;
          const r = 2.8;
          const pl = h.app.game.player;
          pl.x = n.x + Math.sin(a) * r;
          pl.z = n.z + Math.cos(a) * r;
          pl.yaw = Math.atan2(pl.x - n.x, pl.z - n.z);
        }, i);
        await grab(1 / 30);
      }
      // Segment 3 (4.5..7.0s): Third-person rover drive with suspension & steering
      await H((h) => {
        const g = h.app.game;
        const v = g.sys.garage.vehicles.find((o) => o.id === "rover-camp");
        h.setState({ x: v.x + 2.4, z: v.z, y: v.y + 0.3, yaw: Math.PI / 2, time: 0.65, god: true });
        g.sys.garage.enter(v);
        g.sys.garage.cockpit = false;
        h.hold("forward", true);
        h.app.hud.clear();
        h.step(0.1);
      });
      for (let i = 0; i < 75; i++) {
        await H((h, k) => {
          h.hold("left", k > 25 && k < 50);
          h.hold("right", k >= 50);
        }, i);
        await grab(1 / 30);
      }
      await H((h) => {
        h.hold("forward", false);
        h.hold("left", false);
        h.hold("right", false);
        h.app.game.sys.garage.leave();
      });
      const mp4 = path.join(outDir, "aegis-gameplay.mp4");
      await encodeMp4(vidFrames, mp4, 30);
      await rm(vidFrames, { recursive: true, force: true });
      console.log(`  [aegis/${stageArg}] encoded gameplay video -> ${mp4}`);
    }

    // Real GPU performance measurement at ultra and low
    for (const q of ["ultra", "medium", "low"]) {
      await H((h, quality) => {
        h.settings({ quality, weather: "clear", autoScale: false });
        h.setState({ x: -395, z: 668, yaw: 0.85, pitch: -0.04, time: 0.68, god: true });
        h.step(0.5);
      }, q);
      const p = await H((h) => {
        const frames = 40;
        const gl = h.app.renderer.getContext();
        const t0 = performance.now();
        for (let i = 0; i < frames; i++) {
          h.app.frame(1 / 60);
        }
        gl.finish();
        const elapsed = performance.now() - t0;
        const d = h.getDiagnostics();
        return { frames, msPerFrame: +(elapsed / frames).toFixed(2), fps: +(1000 / (elapsed / frames)).toFixed(1), calls: d.calls, triangles: d.triangles };
      });
      metrics.perf[q] = p;
      console.log(`  [aegis/${stageArg}] perf(${q}): ${p.msPerFrame} ms/frame (~${p.fps} fps), calls=${p.calls}, tris=${p.triangles}`);
    }

    metrics.errors = errors;
    await writeFile(path.join(outDir, "metrics.json"), `${JSON.stringify(metrics, null, 2)}\n`);
  } finally {
    await ctx.close();
    srv.stop();
  }
}

async function captureHelios(browser) {
  const outDir = path.join(root, "games/helios-drift/artifacts/upscale", stageArg);
  const motionDir = path.join(outDir, "motion");
  await mkdir(motionDir, { recursive: true });
  const srv = await serveHelios(5242);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e.stack ?? e)));

  const H = (fn, arg) => hooks(page, fn, arg);
  const shot = (name) => page.screenshot({ path: path.join(outDir, `${name}.jpg`), type: "jpeg", quality: 90, timeout: 60_000 });

  try {
    await page.goto(`${srv.base}/play/?qa=1&seed=1977`);
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__?.app.view?.ready, null, { timeout: 120_000 });
    // Let preloaded Blender hero GLB assets settle cleanly on local preview server.
    await page.waitForTimeout(500);

    const gpu = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
    });
    console.log(`[helios/${stageArg}] GPU: ${gpu}`);

    // Inject helper methods matching scripts/lib.mjs
    await page.evaluate(() => {
      const h = window.__GAME_TEST_HOOKS__;
      const g = () => h.app.game;
      h.tap = (a) => { g().controls.press(a); h.step(1 / 60, false); g().controls.lift(a); };
      h.until = (done, limit, each) => { for (let t = 0; t < limit; t += 0.1) { if (done()) return true; each?.(); h.step(0.1, false); } return done(); };
      h.descend = (site) => { h.hover(site, 90); h.settle(); h.tap("land"); return h.until(() => g().ship.landed, 60); };
      h.lookAt = (p) => { const { crew, up } = g(); const eye = g().eye(); const to = eye.pos.clone().set(p.x, p.y, p.z).sub(eye.pos).normalize(); crew.pitch = Math.asin(to.dot(up)); crew.facing.copy(to).addScaledVector(up, -to.dot(up)).normalize(); };
      h.out = (back = 16) => { const { crew, ship, up } = g(); crew.mode = "foot"; crew.pos.copy(ship.pos).addScaledVector(ship.forward, -back).addScaledVector(ship.right, 3); crew.pos.setLength(ship.pos.length()); crew.facing.copy(ship.forward).addScaledVector(up, -ship.forward.dot(up)).normalize(); crew.pitch = 0; crew.vel.set(0, 0, 0); h.step(0.4, false); };
      h.stand = (use) => {
        const { ship, crew } = g();
        const s = ship.hull.spots.find((o) => o.def.use === use);
        if (!s) return null;
        crew.mode = "walk";
        for (const far of [1, 0.8, 1.25]) for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          crew.pos.set(s.reach.x + Math.sin(a) * far, s.y, s.reach.z + Math.cos(a) * far);
          crew.vel.set(0, 0, 0); crew.grounded = true; crew.yaw = a;
          crew.pitch = Math.atan2(s.reach.y - (s.y + 1.64), far);
          const at = crew.pos.clone(); h.step(1 / 60, false);
          if (crew.pos.distanceTo(at) < 0.08 && g().sys.boarding.focus?.spot === s) return g().sys.boarding.focus.prompt;
        }
        return null;
      };
    });

    await H((h) => {
      h.manual(true);
      h.app.change("quality", "high");
      h.app.change("hints", false);
    });
    await page.getByRole("button", { name: "New career" }).click();
    await H((h) => { h.settle(); h.step(0.4); });

    const metrics = { stage: stageArg, gpu, shots: {}, perf: {}, dazzle: {}, errors: [] };

    const recordShot = async (name, setupFn, arg) => {
      await H(setupFn, arg);
      await shot(name);
      const d = await H((h) => h.getDiagnostics());
      metrics.shots[name] = { calls: d.calls, triangles: d.triangles, geometries: d.geometries, textures: d.textures, body: d.game.body };
      console.log(`  [helios/${stageArg}] ${name}: calls=${d.calls} tris=${d.triangles}`);
    };

    // 1. Cockpit orbital view over Vitrea
    await recordShot("01-cockpit-orbit", (h) => {
      h.travel("vitrea");
      h.give("vanguard");
      h.app.game.ship.pos.setLength(h.app.game.place.planet.radius + 3200);
      h.app.view.rig.chase = false;
      h.settle();
      h.step(0.6);
    });

    // 2. Vanguard exterior chase view in orbit
    await recordShot("02-ship-vanguard-orbit", (h) => {
      h.app.view.rig.chase = true;
      h.settle();
      h.step(0.8);
    });

    // 3. Horizon walkable interior (scan/bridge console)
    await recordShot("03-ship-horizon-interior", (h) => {
      h.app.view.rig.chase = false;
      h.give("horizon");
      h.stand("scan");
      h.step(0.5);
    });

    // 4. Verdance lush surface with alien fauna + EVA pilot in third-person chase view
    await recordShot("04-verdance-fauna-pilot", (h) => {
      const g = h.app.game;
      h.travel("verdance");
      h.give("dart");
      g.state.pilot.health = 100;
      g.state.pilot.oxygen = 600;
      const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length) ?? g.place.planet.sites[0];
      h.descend(s.id);
      h.out(15);
      h.app.view.rig.chase = true;
      g.controls.press("forward");
      h.settle();
      h.step(1.1);
      g.controls.lift("forward");
      h.step(0.1);
    });

    // 5. Keraunos storm moon with looming ringed gas giant in sky
    await recordShot("05-keraunos-ringed-giant", (h) => {
      const g = h.app.game;
      h.app.view.rig.chase = false;
      h.travel("keraunos");
      h.give("dart");
      h.step(0.1);
      const orb = h.app.view.world.heavens.sky.orbs.get("tempest");
      const to = orb.material.uniforms.uDir.value;
      const site = [...g.place.planet.sites].sort((a, b) => Math.abs(to.dot(a.dir) - 0.42) - Math.abs(to.dot(b.dir) - 0.42))[0];
      h.descend(site.id);
      h.out(14);
      h.lookAt(g.eye().pos.clone().addScaledVector(to, 1000));
      g.crew.pitch *= 0.65;
      h.settle();
      h.step(0.6);
    });

    // 6. Station surface pad with animated Blender EVA crew & deck props (Tern Deep on Nereid!)
    await recordShot("06-station-deck-crew", (h) => {
      const g = h.app.game;
      h.travel("nereid");
      h.give("dart");
      const port = g.place.ports.find((p) => p.surface);
      if (port) {
        g.ship.pos.copy(port.pos).addScaledVector(port.up, 2.2);
        g.ship.landed = true;
        g.crew.mode = "foot";
        // Pad center is local [0, 0, 130]; trader + cargo kiosk sit at [3.6..5.2, 0, 118.2..119.4], marshaller at [9.2, 0, 124.2].
        // Local +z points away from station (-port.toward); right-handed local +x = port.up × (+z).
        const out = port.toward.clone().negate().normalize();
        const right = port.up.clone().cross(out).normalize();
        const focus = port.pos.clone().addScaledVector(right, 5.4).addScaledVector(out, -9.8);
        g.crew.pos.copy(port.pos).addScaledVector(right, 1.4).addScaledVector(out, -4.8).addScaledVector(port.up, 0.05);
        g.crew.facing.copy(focus).sub(g.crew.pos);
        g.crew.facing.addScaledVector(port.up, -g.crew.facing.dot(port.up)).normalize();
        g.crew.pitch = -0.04;
      }
      h.app.view.rig.chase = false;
      h.settle();
      h.step(0.8);
    });

    // 7. Cockpit dogfight firing guns (also checks non-dazzling firing flashes!)
    await recordShot("07-dogfight-firing", (h) => {
      const g = h.app.game;
      h.travel("vitrea");
      h.give("vanguard");
      g.ship.pos.setLength(g.place.planet.radius + 9000);
      h.app.view.rig.chase = false;
      h.settle();
      g.sys.enemies.spawn("raider", g.ship.pos.clone().addScaledVector(g.ship.forward, 380).addScaledVector(g.ship.right, 40), null, true);
      h.step(0.3, false);
      const f = g.sys.enemies.list[0];
      h.face(f.pos.clone(), f.pos.distanceTo(g.ship.pos));
      g.ship.mode = "guns";
      g.controls.fire = true;
      h.step(0.2);
      g.controls.fire = false;
    });

    // 8. Carthage surface Guardian robot encounter
    await recordShot("08-guardian-combat", (h) => {
      const g = h.app.game;
      h.travel("carthage");
      h.give("dart");
      const s = g.place.planet.sites.find((x) => x.guards.length && x.kind === "deposit");
      h.descend(s.id);
      h.out(20);
      h.step(0.8, false);
      const f = g.sys.enemies.list[0];
      g.crew.tool = "pulse";
      const heart = g.sys.enemies.heart(f);
      g.crew.pos.copy(heart).addScaledVector(g.ship.right, 11.5).setLength(f.pos.length());
      h.step(0.3, false);
      h.lookAt(g.sys.enemies.heart(f));
      h.settle();
      h.step(0.4);
    });

    // Motion sequence: EVA pilot sprint + fauna glide on Verdance (8 frames @ 0.14s)
    await H((h) => {
      const g = h.app.game;
      h.travel("verdance");
      h.give("dart");
      g.state.pilot.health = 100;
      g.state.pilot.oxygen = 600;
      const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length) ?? g.place.planet.sites[0];
      h.descend(s.id);
      h.out(16);
      h.app.view.rig.chase = true;
      g.controls.press("forward");
      g.controls.press("boost");
      h.settle();
      h.step(0.4);
    });
    for (let i = 0; i < 8; i++) {
      await page.screenshot({ path: path.join(motionDir, `pilot-fauna-${String(i).padStart(2, "0")}.jpg`), type: "jpeg", quality: 85 });
      await H((h) => h.step(0.14));
    }
    await H((h) => h.app.game.controls.release());

    // Actual-gameplay MP4 video (7s @ 30fps = 210 frames) showing Blender ship flight, rigged EVA pilot walk->sprint->jump & Carthage Guardian walker!
    if (stageArg === "after") {
      const vidFrames = path.join(outDir, "_video_frames");
      await rm(vidFrames, { recursive: true, force: true });
      await mkdir(vidFrames, { recursive: true });
      let fIdx = 0;
      const grab = async (dt = 1 / 30) => {
        await page.screenshot({ path: path.join(vidFrames, `f-${String(fIdx++).padStart(4, "0")}.jpg`), type: "jpeg", quality: 84 });
        await H((h, d) => h.step(d), dt);
      };
      // Segment 1 (0..2.3s): Blender Vanguard flying and banking over sunlit orbital planet + clouds
      await H((h) => {
        const g = h.app.game;
        h.travel("vitrea");
        h.give("vanguard");
        g.ship.pos.setLength(g.place.planet.radius + 3600);
        h.app.view.rig.chase = true;
        h.settle();
        g.controls.press("forward");
        g.controls.press("rollR");
        h.step(0.1);
      });
      for (let i = 0; i < 70; i++) {
        await H((h, k) => {
          const g = h.app.game;
          if (k === 35) { g.controls.lift("rollR"); g.controls.press("rollL"); }
        }, i);
        await grab(1 / 30);
      }
      await H((h) => h.app.game.controls.release());

      // Segment 2 (2.3..4.7s): Blender EVA pilot walking -> sprinting -> jumping on Verdance with AnimationMixer blending
      await H((h) => {
        const g = h.app.game;
        h.travel("verdance");
        h.give("dart");
        g.state.pilot.health = 100;
        g.state.pilot.oxygen = 600;
        const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length) ?? g.place.planet.sites[0];
        h.descend(s.id);
        h.out(16);
        h.app.view.rig.chase = true;
        h.settle();
        g.controls.press("forward");
        h.step(0.1);
      });
      for (let i = 0; i < 72; i++) {
        await H((h, k) => {
          const g = h.app.game;
          if (k === 24) g.controls.press("boost");
          if (k === 48) g.controls.press("up");
          if (k === 56) g.controls.lift("up");
        }, i);
        await grab(1 / 30);
      }
      await H((h) => h.app.game.controls.release());

      // Segment 3 (4.7..7.0s): Carthage golden ruins encounter with Blender Guardian War-Walker striding toward player
      await H((h) => {
        const g = h.app.game;
        h.travel("carthage");
        h.give("dart");
        g.state.pilot.health = 100;
        g.state.pilot.oxygen = 600;
        const s = g.place.planet.sites.find((x) => x.guards.length && x.kind === "deposit");
        h.descend(s.id);
        h.out(20);
        h.step(0.8, false);
        const f = g.sys.enemies.list[0];
        g.crew.tool = "pulse";
        const heart = g.sys.enemies.heart(f);
        g.crew.pos.copy(heart).addScaledVector(g.ship.right, 18).setLength(f.pos.length());
        h.step(0.2, false);
        h.lookAt(g.sys.enemies.heart(f));
        h.app.view.rig.chase = false;
        h.settle();
        g.controls.press("left");
      });
      for (let i = 0; i < 68; i++) {
        await H((h) => {
          const g = h.app.game;
          const f = g.sys.enemies.list[0];
          if (f) h.lookAt(g.sys.enemies.heart(f));
        });
        await grab(1 / 30);
      }
      await H((h) => h.app.game.controls.release());

      const mp4 = path.join(outDir, "helios-gameplay.mp4");
      await encodeMp4(vidFrames, mp4, 30);
      await rm(vidFrames, { recursive: true, force: true });
      console.log(`  [helios/${stageArg}] encoded gameplay video -> ${mp4}`);
    }

    // Measure firing-flash calm check directly on real GPU
    metrics.dazzle = await H((h) => {
      const g = h.app.game;
      const gl = h.app.stage.renderer.getContext();
      const luma = () => {
        const [w, t] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
        const px = new Uint8Array(w * t * 4);
        gl.readPixels(0, 0, w, t, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return Float32Array.from({ length: w * t }, (_, i) => (px[i * 4] * 0.2126 + px[i * 4 + 1] * 0.7152 + px[i * 4 + 2] * 0.0722) / 255);
      };
      h.travel("vitrea");
      h.give("vanguard");
      g.sys.enemies.enter();
      g.ship.pos.setLength(g.place.planet.radius + 9000);
      g.ship.mode = "guns";
      h.app.view.rig.chase = false;
      h.settle();
      h.step(0.6);
      const quiet = luma();
      g.controls.fire = true;
      const worst = { white: 0, lit: 0, seen: 0 };
      for (let k = 0; k < 8; k++) {
        h.step(1 / 60);
        const now = luma();
        const n = { white: 0, lit: 0, seen: 0 };
        now.forEach((l, i) => {
          if (l > 0.85) n.white++;
          if (quiet[i] > 0.85) n.white--;
          if (l - quiet[i] > 0.25) n.lit++;
          if (l - quiet[i] > 0.1) n.seen++;
        });
        for (const key of Object.keys(n)) worst[key] = Math.max(worst[key], +(n[key] / now.length).toFixed(5));
      }
      g.controls.fire = false;
      return worst;
    });
    console.log(`  [helios/${stageArg}] firing dazzle check:`, JSON.stringify(metrics.dazzle));

    // Real GPU performance measurement at high, medium, low
    for (const q of ["high", "medium", "low"]) {
      await H((h, quality) => {
        h.app.change("quality", quality);
        h.travel("verdance");
        h.give("vanguard");
        h.app.game.ship.pos.setLength(h.app.game.place.planet.radius + 2600);
        h.app.view.rig.chase = true;
        h.settle();
        h.step(0.3);
      }, q);
      const p = await H((h) => {
        const frames = 40;
        const gl = h.app.stage.renderer.getContext();
        const t0 = performance.now();
        for (let i = 0; i < frames; i++) {
          h.app.frame(1 / 60);
        }
        gl.finish();
        const elapsed = performance.now() - t0;
        const d = h.getDiagnostics();
        return { frames, msPerFrame: +(elapsed / frames).toFixed(2), fps: +(1000 / (elapsed / frames)).toFixed(1), calls: d.calls, triangles: d.triangles };
      });
      metrics.perf[q] = p;
      console.log(`  [helios/${stageArg}] perf(${q}): ${p.msPerFrame} ms/frame (~${p.fps} fps), calls=${p.calls}, tris=${p.triangles}`);
    }

    metrics.errors = errors;
    await writeFile(path.join(outDir, "metrics.json"), `${JSON.stringify(metrics, null, 2)}\n`);
  } finally {
    await ctx.close();
    srv.stop();
  }
}

const browser = await launchGpuBrowser();
try {
  if (runAegis) await captureAegis(browser);
  if (runHelios) await captureHelios(browser);
} finally {
  await browser.close();
}
console.log(`Done capturing ${stageArg} screenshots and metrics.`);

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Weapon-progression stills, a flamethrower clip, a gameplay clip with audio, and fps samples.
 * Usage: QA_GPU=1 node scripts/capture-weapon-progression.mjs
 * STILLS_ONLY=1 skips clips and fps. QUALITY, WIDTH, HEIGHT and CLIP_FPS override the defaults.
 */
const root = path.resolve(import.meta.dirname, "..");
const out = process.env.OUT ?? path.join(root, "docs/qa/weapon-progression");
const clipDir = path.join(root, "artifacts/tmp/weapon-progression", process.env.CAPTURE_PORT ?? "5194");
await mkdir(out, { recursive: true });
await rm(clipDir, { recursive: true, force: true });
await mkdir(clipDir, { recursive: true });

const gpu = process.env.QA_GPU === "1";
const QUALITY = process.env.QUALITY ?? (gpu ? "ultra" : "low");
const WIDTH = Number(process.env.WIDTH ?? (gpu ? 1600 : 800));
const HEIGHT = Number(process.env.HEIGHT ?? (gpu ? 900 : 450));
const FPS = Number(process.env.CLIP_FPS ?? (gpu ? 30 : 6));
const SEED = 1977;
const PORT = Number(process.env.CAPTURE_PORT ?? 5194);
const ONLY = process.env.ONLY?.split(",");
const want = (s) => !ONLY || ONLY.includes(s);

const server = await serve(PORT);
const browser = await launch();
const report = { seed: SEED, quality: QUALITY, resolution: `${WIDTH}x${HEIGHT}`, checks: {} };

async function ffmpeg(args) {
  const [code] = await once(spawn(process.env.FFMPEG ?? "ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" }), "close");
  if (code) throw new Error(`ffmpeg stopped with ${code}`);
}

/** Helpers installed in the page. */
function install() {
  const h = window.__GAME_TEST_HOOKS__;
  const g = h.app.game;
  const col = g.stage.collision;
  const fire = g.sys.wildfire;
  const yawTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));
  window.wp = {
    grant(w) {
      if (!g.inventory.weapons.includes(w)) g.inventory.weapons.push(w);
      g.inventory.ammo[w].mag = { pistol: 12, rifle: 36, hmg: 80, flame: 90 }[w] ?? 6;
      g.inventory.ammo[w].reserve = Math.max(g.inventory.ammo[w].reserve, 60);
      g.sys.arsenal.weapons.equip(w);
    },
    stand(x, z, tx, tz, pitch = 0) {
      h.setState({ x, z, y: col.groundAt(x, z, 1e4, 0), yaw: yawTo(x, z, tx, tz), pitch, god: true });
    },
    trigger(on) {
      h.app.input.engaged = true;
      h.app.input.fire = on;
    },
    /** An open, fairly flat meadow with one palm in view. */
    meadow() {
      const w = g.stage.world;
      const palms = w.trees.filter((t) => t.kind === 2 && t.y > 3).sort((a, b) => Math.hypot(a.x - w.spawn.x, a.z - w.spawn.z) - Math.hypot(b.x - w.spawn.x, b.z - w.spawn.z));
      let best = null;
      for (const t of palms.slice(0, 400)) {
        if (w.trees.some((o) => o !== t && Math.hypot(o.x - t.x, o.z - t.z) < 5)) continue;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const x = t.x + Math.cos(a) * 13;
          const z = t.z + Math.sin(a) * 13;
          const y = col.groundAt(x, z, 1e4, 0);
          if (Math.abs(y - t.y) > 1.5) continue;
          if (!col.lineOfSight(x, y + 1.6, z, t.x + Math.cos(a), t.y + 1.5, t.z + Math.sin(a))) continue;
          let score = 0;
          for (let u = -4; u <= 8; u += 3) for (let v = -6; v <= 6; v += 3) {
            const px = t.x - Math.cos(a) * u - Math.sin(a) * v;
            const pz = t.z - Math.sin(a) * u + Math.cos(a) * v;
            const f = fire.fuelAt(px, pz);
            if (f.kind === "grass") score += f.fuel;
          }
          if (!best || score > best.score) best = { score, x, z, tx: t.x, tz: t.z, ty: t.y, a };
        }
      }
      return best;
    },
    /** Lights a patch in front of the player. */
    blaze(n) {
      const p = g.player;
      let lit = 0;
      for (let i = 0; i < 4000 && lit < n; i++) {
        const d = 6 + (i % 40) * 1.2;
        const s = ((Math.floor(i / 40) % 50) - 25) * 1.5;
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        const x = p.x + fx * d - fz * s, z = p.z + fz * d + fx * s;
        if (!fire.grid.at(x, z) && fire.igniteAt(x, z, "grass")) lit++;
      }
      return lit;
    },
    hunt(kind, d, side) {
      const p = g.player;
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const x = p.x + fx * d - fz * side, z = p.z + fz * d + fx * side;
      g.sys.machines.hunt(kind, { x, y: col.groundAt(x, z, 1e4, 0), z });
    },
    aim(k = 0.2) {
      const p = g.player;
      const e = g.sys.machines.list.filter((m) => m.alive && m.hunter).sort((a, b) => g.distance(a) - g.distance(b))[0];
      if (!e || g.distance(e) > 60) return false;
      const want = yawTo(p.x, p.z, e.x, e.z);
      const diff = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
      p.yaw += diff * k;
      p.pitch += (Math.atan2(e.y + e.h * 0.5 - (p.y + 1.6), g.distance(e)) - p.pitch) * k;
      return Math.abs(diff) < 0.08;
    },
    listen() {
      const audio = h.app.audio;
      window.heard = [];
      window.frameNo = 0;
      if (audio.wrapped) return;
      audio.wrapped = true;
      for (const name of ["play", "listener", "update"]) {
        const orig = audio[name].bind(audio);
        const place = (q) => q && { x: q.x, y: q.y, z: q.z };
        audio[name] = (...args) => {
          const kept = name === "play" ? [args[0], place(args[1]), ...args.slice(2)] : name === "listener" ? [place(args[0]), args[1]] : [args[0], structuredClone(args[1])];
          window.heard.push({ f: window.frameNo, name, args: kept });
          return orig(...args);
        };
      }
    },
  };
}

async function start(width, height, quality, extra = {}, mobile = false) {
  const s = await open(browser, `${server.base}/play/?qa=1&seed=${SEED}`, { width, height, ...(mobile ? { hasTouch: true, isMobile: true } : {}) });
  const H = (fn, arg) => hooks(s.page, fn, arg);
  await waitScreen(s.page, "title", 300_000);
  if (!mobile) await s.page.mouse.click(width / 2, 8);
  await H((h, o) => {
    h.settings({ quality: o.quality, shadows: o.quality !== "mobile", startKit: "rifle", infiniteAmmo: true, autosave: 300, pursuit: 0, damageTaken: 0.2, gore: true, showFps: true, weather: "clear", grain: 0, frameCap: "none", ...o.extra });
    h.setSeed(1977);
  }, { quality, extra });
  await waitScreen(s.page, null, 600_000);
  await s.page.evaluate(install);
  await H((h) => {
    h.manual(true);
    h.setState({ time: 0.4, god: true });
    h.step(1, false);
  });
  return { ...s, H };
}

/** Times real frames while the heavy gun fires over a large grassfire. */
async function measure(H, page, ms) {
  await H((h) => {
    window.wp.grant("hmg");
    window.wp.blaze(h.app.game.sys.wildfire.cap);
    h.step(1.5, false);
    h.step(0.1);
  });
  const r = await page.evaluate(async (ms) => {
    const h = window.__GAME_TEST_HOOKS__;
    const g = h.app.game;
    const times = [];
    const t0 = performance.now();
    const peak = g.sys.wildfire.grid.burning;
    window.wp.trigger(true);
    while (performance.now() - t0 < ms && times.length < 240) {
      const a = performance.now();
      g.player.yaw += 0.004;
      h.step(1 / 60);
      times.push(performance.now() - a);
    }
    window.wp.trigger(false);
    times.sort((a, b) => a - b);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      quality: g.stage.drawn,
      burningCells: peak,
      cellCap: g.sys.wildfire.cap,
      frames: times.length,
      avgFrameMs: +avg.toFixed(2),
      medianFrameMs: +times[times.length >> 1].toFixed(2),
      p95FrameMs: +times[Math.floor(times.length * 0.95)].toFixed(2),
      uncappedFps: +(1000 / avg).toFixed(1),
      pacerTargetFps: h.app.quality?.targetFps ?? null,
    };
  }, ms);
  if (gpu) {
    await H((h) => { h.manual(false); window.wp.trigger(true); });
    await page.waitForTimeout(4000);
    r.liveFps = await H((h) => { window.wp.trigger(false); h.manual(true); return Math.round(h.app.fpsNow); });
  }
  return r;
}

async function soundtrack(heard, frames) {
  const p = await browser.newPage({ viewport: { width: 320, height: 180 } });
  await p.goto(`${server.base}/play/?qa=1`);
  await waitScreen(p, "title", 300_000);
  const pcm = await p.evaluate(async ({ heard, frames, fps }) => {
    const RATE = 48_000;
    const ctx = new OfflineAudioContext(2, Math.ceil((frames / fps) * RATE), RATE);
    Object.defineProperty(ctx, "state", { get: () => "running" });
    window.AudioContext = new Proxy(AudioContext, { construct: () => ctx });
    const audio = new window.__GAME_TEST_HOOKS__.app.audio.constructor();
    audio.start();
    await audio.wildlifeReady;
    let next = 0;
    const wait = (f) => {
      if (f >= frames) return;
      ctx.suspend(f / fps).then(() => {
        for (; next < heard.length && heard[next].f <= f; next++) audio[heard[next].name](...heard[next].args);
        wait(f + 1);
        OfflineAudioContext.prototype.resume.call(ctx);
      });
    };
    wait(0);
    const done = await ctx.startRendering();
    const [l, r] = [done.getChannelData(0), done.getChannelData(1)];
    const both = new Float32Array(l.length * 2);
    for (let i = 0; i < l.length; i++) { both[i * 2] = l[i]; both[i * 2 + 1] = r[i]; }
    const url = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(new Blob([both])); });
    return url.slice(url.indexOf(",") + 1);
  }, { heard, frames, fps: FPS });
  await p.close();
  return Buffer.from(pcm, "base64");
}

try {
  const { page, errors, H, ctx } = await start(WIDTH, HEIGHT, QUALITY);
  let hud = "";
  const paint = () => page.evaluate((t) => {
    const el = document.querySelector(".fps");
    if (el && t) { el.hidden = false; el.textContent = t; }
    const perf = document.querySelector(".perf");
    if (perf && t) perf.textContent = t;
  }, hud);
  const shot = async (name, close = false) => {
    await paint();
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 86, timeout: 180_000 });
    if (close) await ffmpeg(["-i", path.join(out, `${name}.jpg`), "-vf", `crop=${Math.round(WIDTH * 0.6)}:${Math.round(HEIGHT * 0.64)}:${Math.round(WIDTH * 0.4)}:${Math.round(HEIGHT * 0.36)}`, "-q:v", "2", path.join(out, `${name}-close.jpg`)]);
    console.log("still", name);
  };
  const clip = async (name, seconds, beat) => {
    const frames = Math.round(seconds * FPS);
    await H(() => window.wp.listen());
    for (let i = 0; i < frames; i++) {
      await H((_h, i) => { window.frameNo = i; }, i);
      await H(beat, { t: i / FPS, dt: 1 / FPS, i });
      const ms = await H((h, dt) => { const t = performance.now(); h.step(dt); return performance.now() - t; }, 1 / FPS);
      if (!gpu) hud = `${QUALITY} · ${(1000 / ms).toFixed(1)} fps (software)`;
      await paint();
      if (i % 20 === 0) console.log(name, i, "/", frames, `${Math.round(ms)} ms`);
      await page.screenshot({ path: path.join(clipDir, `${name}-${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality: 85, timeout: 180_000 });
    }
    await H(() => window.wp.trigger(false));
    const heard = await page.evaluate(() => window.heard);
    const raw = path.join(clipDir, `${name}.f32`);
    await writeFile(raw, await soundtrack(heard, frames));
    const [code] = await once(spawn(process.env.FFMPEG ?? "ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(clipDir, `${name}-%05d.jpg`), "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", raw, "-vf", gpu ? "scale=1280:-2" : "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "medium", "-crf", "27", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", path.join(out, `${name}.mp4`)], { stdio: "inherit" }), "close");
    if (code) throw new Error(`ffmpeg stopped with ${code}`);
    report.checks[`${name}Sounds`] = heard.filter((e) => e.name === "play").length;
    console.log("clip", name);
  };

  if (gpu) {
    await H((h) => h.manual(false));
    await page.waitForTimeout(6000);
    hud = `${await H((h) => { h.manual(true); return Math.round(h.app.fpsNow); })} fps`;
  }

  const camp = await H((h) => ({ x: h.app.game.player.x, z: h.app.game.player.z, yaw: h.app.game.player.yaw }));
  const home = () => H((h, c) => { h.setState({ ...c, pitch: -0.03, god: true }); h.step(0.3, false); }, camp);

  const weapons = async (ids) => {
    for (const id of ids) {
      await home();
      await H((h, id) => { window.wp.grant(id); h.step(1, false); h.step(0.05); }, id);
      await shot(`${id}-idle`, true);
      await H((h, id) => {
        const g = h.app.game;
        const mag = g.inventory.ammo[id].mag;
        window.wp.trigger(true);
        if (id === "flame") h.app.game.player.pitch = 0.02;
        if (id !== "pistol") h.step(id === "flame" ? 0.9 : 0.8, false);
        const before = id === "pistol" ? mag : g.inventory.ammo[id].mag;
        for (let i = 0; i < 30 && g.inventory.ammo[id].mag === before; i++) h.step(1 / 60, false);
        h.step(1 / 60);
      }, id);
      await shot(`${id}-fire`, true);
      await H((h) => { window.wp.trigger(false); h.step(0.2, false); });
    }
  };
  await H((h) => { h.settings({ radioText: false, showBanners: false, showMarks: false, showGoal: false }); h.step(4, false); });
  if (want("weapons")) await weapons(["pistol"]);

  if (want("pickup")) {
    const go = (d) => H((h, d) => {
      const c = h.app.game.stage.world.caches.find((c) => c.weapon === "hmg");
      const x = c.x + Math.cos(c.yaw) * d * 0.8 + Math.sin(c.yaw) * d * 0.6;
      const z = c.z - Math.sin(c.yaw) * d * 0.8 + Math.cos(c.yaw) * d * 0.6;
      window.wp.stand(x, z, c.x, c.z, d > 4 ? -0.12 : -0.4);
      h.step(0.8, false);
      h.step(0.05);
    }, d);
    await go(6);
    await shot("hmg-pickup-approach");
    await go(2.3);
    await shot("hmg-pickup-reveal");
    report.checks.pickup = await H((h) => {
      const g = h.app.game;
      const prompt = g.sys.interaction.prompt?.text ?? null;
      h.app.input.engaged = true; h.hold("interact", true); h.step(0.05, false); h.hold("interact", false); h.step(1, false);
      return { prompt, owned: g.inventory.weapons.includes("hmg"), held: g.sys.arsenal.weapons.current, saved: h.save().world.caches };
    });
    console.log(report.checks.pickup);
  }
  if (want("weapons")) await weapons(["hmg", "flame"]);

  const m = await H(() => window.wp.meadow());
  report.meadow = m;
  console.log(m);
  const atMeadow = () => H((h, m) => {
    window.wp.stand(m.x, m.z, m.tx, m.tz, 0);
    window.wp.grant("flame");
    h.step(1, false);
  }, m);

  if (want("fire")) {
    await atMeadow();
    await H((h) => h.settings({ showToasts: false }));
    if (process.env.STILLS_ONLY === "1") {
      await H((h) => {
        const p = h.app.game.player;
        const y0 = p.yaw;
        window.wp.trigger(true);
        h.step(1.2, false);
        for (let i = 0; i < 60; i++) { p.yaw = y0 - 0.5 * Math.sin((i / 60) * Math.PI); p.pitch = -0.12; h.step(1 / 30, false); }
        window.wp.trigger(false);
        p.yaw = y0 - 0.3; p.pitch = 0.06;
        h.step(2.5, false);
        window.wp.trigger(true);
        h.step(0.8, false); h.step(0.05);
      });
      await shot("flamethrower-stream-grassfire-palm");
      await H((h) => { window.wp.trigger(false); h.step(10, false); h.step(0.05); });
      await shot("palm-after-burn");
    } else {
      await H(() => { window.y0 = window.__GAME_TEST_HOOKS__.app.game.player.yaw; });
      await clip("flamethrower", 12, (h, { t }) => {
        const p = h.app.game.player;
        const sweep = t < 1.5 ? 0 : t < 3.6 ? Math.sin(((t - 1.5) / 2.1) * Math.PI) : 0;
        const back = t > 3.6 ? Math.min(1, (t - 3.6) / 1.2) : 0;
        p.yaw = window.y0 - 0.55 * sweep - 0.3 * back;
        p.pitch = t < 1.5 ? 0 : t < 3.6 ? -0.12 : -0.12 + 0.18 * back;
        window.wp.trigger((t > 0.3 && t < 3.6) || (t > 5.5 && t < 7.2));
      });
      const [code] = await once(spawn(process.env.FFMPEG ?? "ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(clipDir, `flamethrower-${String(Math.round(6.8 * FPS)).padStart(5, "0")}.jpg`), "-q:v", "3", path.join(out, "flamethrower-stream-grassfire-palm.jpg")]), "close");
      if (code) throw new Error("still extraction failed");
      await H((h) => { h.step(3, false); h.step(0.05); });
      await shot("palm-after-burn");
    }
    report.checks.fire = await H((h) => {
      const f = h.app.game.sys.wildfire;
      return { burning: f.grid.burning, burnt: f.grid.burnt, trees: [...f.trees.values()].map((t) => ({ kind: t.t.kind, char: +t.char.toFixed(2), fall: t.fall })) };
    });
    console.log(JSON.stringify(report.checks.fire));
  }

  if (process.env.STILLS_ONLY !== "1") {
    if (want("gameplay")) {
      await H((h) => {
        h.app.game.sys.wildfire.grid.douseAll();
        h.settings({ showToasts: false });
      });
      await home();
      // Face open ground away from the camp.
      await H((h) => {
        const g = h.app.game, p = g.player, col = g.stage.collision;
        let best = p.yaw, far = -1;
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          let clear = 40;
          for (const o of [-0.3, 0, 0.3]) for (const up of [0.6, 1.6]) clear = Math.min(clear, col.raycast(p.x, p.y + up, p.z, -Math.sin(a + o), 0, -Math.cos(a + o), 40)?.t ?? 40);
          if (clear > far + 0.5) { far = clear; best = a; }
        }
        p.yaw = best;
      });
      await H(() => { window.wp.grant("pistol"); window.beat = -1; });
      await clip("gameplay", 14, (_h, { t, dt }) => {
        const plan = [[0, "pistol", ["drone", "drone"]], [3.5, "rifle", ["drone", "stalker"]], [7, "hmg", ["mech", "drone", "stalker"]], [11, "flame", ["stalker"]]];
        let b = 0;
        plan.forEach((p, k) => { if (t >= p[0]) b = k; });
        const [t0, w, foes] = plan[b];
        if (window.beat !== b) {
          window.beat = b;
          window.wp.grant(w);
          foes.forEach((f, k) => window.wp.hunt(f, w === "flame" ? 8 : 14 + k * 3, (k - (foes.length - 1) / 2) * 5));
        }
        const on = window.wp.aim(Math.min(1, dt * 8));
        const live = on && t - t0 > 0.7;
        window.wp.trigger(w === "pistol" ? live && Math.round(t / dt) % Math.max(2, Math.round(0.3 / dt)) === 0 : live);
      });
    }
    if (want("fps")) {
      await atMeadow();
      report.desktop = await measure(H, page, 6000);
      console.log(report.desktop);
      await ctx.close();
      const mob = await start(844, 390, "mobile", {}, true);
      await mob.H((_h, m) => { window.wp.stand(m.x, m.z, m.tx, m.tz, 0); }, m);
      report.mobile = { ...(await measure(mob.H, mob.page, 6000)), note: "Mobile preset in an emulated 844x390 touch viewport on the same machine." };
      report.mobileErrors = mob.errors;
      console.log(report.mobile);
    }
  }
  report.errors = errors;
  report.note = `${gpu ? "" : "Software rendering only: no GPU was available, so these numbers say nothing about real hardware. "}uncappedFps times back-to-back rendered frames with the heavy gun firing over a grassfire at the cell cap. liveFps is the game's own paced reading.`;
  await writeFile(path.join(out, process.env.STILLS_ONLY === "1" ? "stills.json" : "fps.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  await browser.close();
  server.stop();
}

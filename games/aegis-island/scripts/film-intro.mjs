import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Renders the 26-second 1080p60 cinematic intro video (videos/intro.mp4) and a 10-second live gameplay clip
 * (videos/gameplay-clip.mp4) from the upgraded production build with the game's own adaptive WebAudio soundtrack
 * (no voice/TTS, no external audio models).
 *
 * Usage:
 *   QA_GPU=1 QA_ANGLE=vulkan CHROME_PATH=/usr/bin/google-chrome FFMPEG=/path/to/ffmpeg node scripts/film-intro.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(root, "artifacts/tmp/intro-film");
const introMp4 = path.join(root, "videos/intro.mp4");
const clipMp4 = path.join(root, "videos/gameplay-clip.mp4");
const introPoster = path.join(root, "artifacts/media/intro-poster.jpg");
const clipPoster = path.join(root, "artifacts/media/gameplay-clip-poster.jpg");
const ffmpegBin = process.env.FFMPEG ?? "ffmpeg";

const FPS = 60;
const WIDTH = 1920;
const HEIGHT = 1080;
const port = Number(process.env.FILM_PORT ?? 5283);

const onlySet = process.argv[2] ? new Set(process.argv[2].split(",")) : null;

const INTRO_SHOTS = ["open", "camp", "rover", "cave", "city", "volcano"];
const CLIP_SHOTS = ["clip_rainforest", "clip_skirmish"];

await rm(tmp, { recursive: true, force: true });
await mkdir(tmp, { recursive: true });
await mkdir(path.join(root, "videos"), { recursive: true });
await mkdir(path.join(root, "artifacts/media"), { recursive: true });

const server = await serve(port);
const browser = await launch();
const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: WIDTH, height: HEIGHT });
const H = (fn, arg) => hooks(page, fn, arg);
const cdp = await page.context().newCDPSession(page);

await waitScreen(page, "title", 180_000);
await H((h) => {
  h.settings({
    quality: "ultra",
    shadows: true,
    autoScale: false,
    startKit: "all",
    infiniteAmmo: true,
    autosave: 300,
    pursuit: 0,
    damageTaken: 0.25,
    enemyHealth: 0.45,
    healthRegen: 12,
    grain: 0,
    fringe: 0.25,
    showClock: false,
  });
  h.setSeed(1977);
});
await page.waitForTimeout(500);
await waitScreen(page, null, 300_000);

console.log(
  "[film-intro] GPU:",
  await H((h) => {
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  }),
);

await H((h) => h.manual(true));
await page.evaluate(crew, FPS);

function crew(FPS) {
  const h = window.__GAME_TEST_HOOKS__;
  const { app } = h;
  const g = app.game;
  const { player: p, sys, stage } = g;
  const { world } = stage;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (t) => t * t * (3 - 2 * t);
  const film = { frame: 0, heard: [], now: 0, due: [], lens: null, each: null, swing: null, foe: null, kills: 0 };
  g.bus.on("machineDown", () => film.kills++);
  window.setTimeout = (run, ms = 0) => film.due.push({ at: film.now + ms, run });

  const { audio } = app;
  const place = (q) => q && { x: q.x, y: q.y, z: q.z };
  const hear = (name, ...args) => film.heard.push({ f: film.frame, name, args });
  audio.play = (sound, q, ...how) => hear("play", sound, place(q), ...how);
  audio.listener = (q, yaw) => hear("listener", place(q), yaw);
  audio.update = (dt, scene) => hear("update", dt, structuredClone(scene));

  const view = sys.camera.frame.bind(sys.camera);
  sys.camera.frame = (f) => {
    if (!film.lens) return view(f);
    const cam = stage.camera;
    const { at, to, fov = 52 } = film.lens(film.frame / FPS);
    cam.position.set(...at);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    cam.lookAt(...to);
    cam.updateMatrixWorld();
  };
  const draw = sys.screen.frame.bind(sys.screen);
  sys.screen.frame = (f) => {
    draw(f);
    if (film.lens) stage.showView = false;
  };

  // Minimal cinematic title overlay (pure typography, fades cleanly)
  const titleWrap = document.createElement("div");
  titleWrap.style.cssText =
    "position:fixed;inset:0;display:grid;place-content:center;text-align:center;pointer-events:none;opacity:0;transition:none;";
  titleWrap.innerHTML = `<div style="color:#f4f0e6;font:700 12vh/0.92 'Barlow Condensed',sans-serif;letter-spacing:0.12em;text-transform:uppercase;text-shadow:0 4px 36px rgba(0,0,0,0.72);">ISLE OF AEGIS</div><div style="margin-top:1.8vh;color:#8ae9dc;font:500 2.3vh/1 'IBM Plex Mono',monospace;letter-spacing:0.32em;text-transform:uppercase;text-shadow:0 2px 16px rgba(0,0,0,0.85);">Four Relays · One Island</div>`;
  document.body.append(titleWrap);

  const c0 = (x, z) => stage.collision.groundAt(x, z, 1e4, 0);
  const { ammo } = sys.arsenal.weapons.inv;
  const full = Object.entries(ammo).map(([id, a]) => [id, a.mag]);
  let turn = [0, 0];
  let step = 0;

  Object.assign(film, {
    tick(drawn) {
      film.each?.(film.frame / FPS, film.frame);
      h.step(1 / FPS, drawn);
      film.now += 1000 / FPS;
      const ready = film.due.filter((d) => d.at <= film.now);
      film.due = film.due.filter((d) => d.at > film.now);
      for (const d of ready) d.run();
      film.frame++;
    },
    clear() {
      if (app.screens.view) app.resume();
      sys.garage.leave();
      sys.garage.cockpit = false;
      film.release();
      film.lens = film.each = film.swing = null;
      Object.assign(g.input, { fire: false, aim: false });
      sys.lamp.on = false;
      sys.arsenal.weapons.equip("rifle");
      for (const [id, mag] of full) ammo[id].mag = mag;
      Object.assign(p, { hp: 100, shield: 100, invulnerable: 0, pitch: 0 });
      g.story.alert = 0;
      app.hud.root.style.opacity = "1";
      titleWrap.style.opacity = "0";
      turn = [0, 0];
      step = 0;
    },
    hud(on) {
      app.hud.root.style.opacity = on ? "1" : "0";
    },
    title(k) {
      titleWrap.style.opacity = String(clamp(k, 0, 1));
    },
    settle(seconds) {
      p.invulnerable = 1e6;
      const { x, y, z, yaw, pitch } = p;
      const riding = sys.garage.riding;
      const { time } = stage.sky;
      h.step(0.5, false);
      for (const e of [...sys.machines.list]) sys.machines.drop(e);
      h.step(seconds, false);
      h.setState(riding ? { time } : { x, y, z, yaw, pitch, time });
      p.invulnerable = 0;
      app.hud.clear();
      Object.assign(film, { frame: 0, heard: [], due: [], kills: 0, foe: null });
    },
    hold(...keys) {
      for (const k of keys) g.input.simulate(k, true);
    },
    release(...keys) {
      for (const k of keys.length ? keys : ["forward", "back", "left", "right", "sprint", "jump", "crouch"]) {
        g.input.simulate(k, false);
      }
    },
    tap(k) {
      g.input.simulate(k, true);
      g.input.simulate(k, false);
    },
    look(yaw, pitch, quick = 6) {
      const pull = (now, want, v) => clamp(v + (quick * quick * wrap(want - now) - 2 * quick * v) / FPS, -7, 7);
      turn = [pull(p.yaw, yaw, turn[0]), pull(p.pitch, pitch, turn[1])];
      p.yaw += turn[0] / FPS;
      p.pitch += turn[1] / FPS;
    },
    aimAt(q, quick) {
      const eye = p.y + p.eye;
      const flat = Math.hypot(q.x - p.x, q.z - p.z);
      const yaw = Math.atan2(-(q.x - p.x), -(q.z - p.z));
      const pitch = Math.atan2(q.y - eye, flat);
      film.look(yaw, pitch, quick);
      return Math.hypot(wrap(yaw - p.yaw), pitch - p.pitch) * flat;
    },
    ahead(points, from, metres) {
      while (step < points.length - 1 && Math.hypot(points[step].x - from.x, points[step].z - from.z) < metres) step++;
      return points[step];
    },
    walk(points, { pitch = 0, metres = 7, quick = 3 } = {}) {
      const q = film.ahead(points, p, metres);
      film.look(Math.atan2(-(q.x - p.x), -(q.z - p.z)), pitch, quick);
    },
    drive(points, { metres = 16, boost = () => false, side = () => 0, lift = -0.1, pace = 1 } = {}) {
      const v = sys.garage.riding;
      sys.controls.drive = () => {
        const q = film.ahead(points, v, metres);
        const off = wrap(Math.atan2(-(q.x - v.x), -(q.z - v.z)) - v.yaw);
        const aim = stage.camera.getWorldDirection(stage.camera.position.clone());
        return {
          throttle: pace * (Math.abs(off) > 0.5 ? 0.45 : 1),
          steer: clamp(-off * 2.4, -1, 1),
          handbrake: false,
          boost: boost(film.frame / FPS) && Math.abs(off) < 0.25,
          fire: g.input.fire,
          aim,
        };
      };
      film.swing = () => {
        sys.garage.looked();
        p.yaw += wrap(v.yaw + side(film.frame / FPS) - p.yaw) * 0.08;
        p.pitch += (lift - p.pitch) * 0.06;
      };
    },
    send(...list) {
      for (const [type, x, z, up = 0] of list) {
        sys.machines.hunt(type, { x, y: stage.collision.groundAt(x, z, p.y + 2, 0) + up, z });
      }
    },
    fight(t, { quick = 9, reach = 85, near = 1.6, strafe = 1.2 } = {}) {
      const c = stage.collision;
      const seen = (e) => c.lineOfSight(p.x, p.y + p.eye, p.z, e.x, e.y + e.h * 0.7, e.z);
      const list = sys.machines.list.filter((e) => e.alive && g.distance(e) < reach);
      if (!film.foe?.alive || (!seen(film.foe) && list.some(seen))) {
        film.foe = list.sort((a, b) => seen(b) - seen(a) || g.distance(a) - g.distance(b))[0];
      }
      const e = film.foe;
      const left = Math.floor(t / strafe) % 2 === 0;
      film.release("left", "right");
      film.hold(left ? "left" : "right");
      if (!e) {
        g.input.fire = false;
        return;
      }
      const off = film.aimAt(
        { x: e.x + e.vx * 0.05, y: e.y + e.h * (e.type === "mech" ? 0.72 : 0.55), z: e.z + e.vz * 0.05 },
        quick,
      );
      g.input.fire = off < near && seen(e);
    },
    shore(a) {
      let r = 1000;
      while (r > 500 && c0(Math.cos(a) * r, Math.sin(a) * r) < 0.2) r -= 2;
      return r;
    },
    road: (id) => world.roads.find((r) => r.id === id).points,
    seat(id, points) {
      const v = sys.garage.vehicles.find((q) => q.id === id);
      const [a, b] = [points[0], points[2]];
      if (!v.alive) v.reset();
      h.setState({ x: a.x, z: a.z });
      v.place(a.x, c0(a.x, a.z), a.z, Math.atan2(-(b.x - a.x), -(b.z - a.z)), v.def.hp);
      Object.assign(v, { vx: 0, vz: 0, boost: 1 });
      sys.garage.enter(v);
      p.pitch = -0.1;
      return v;
    },
    lerp: (a, b, t) => a.map((v, i) => v + (b[i] - v) * smooth(clamp(t, 0, 1))),
    ground: c0,
  });
  window.film = film;
}

const SHOTS = {
  // ── INTRO (26.0 s total) ──────────────────────────────────────────────
  open: [4.5, (h, film) => {
    const camp = h.app.stage.world.spawn;
    const a = Math.atan2(camp.z, camp.x);
    const edge = film.shore(a);
    const at = (r, y, turn) => [Math.cos(a + turn) * r, y, Math.sin(a + turn) * r];
    h.settings({ weather: "clear" });
    h.setState({ x: camp.x, z: camp.z, time: 0.31 });
    film.hud(false);
    film.lens = (t) => ({
      at: film.lerp(at(edge + 135, 11, 0.14), at(edge - 25, 29, -0.02), t / 4.5),
      to: film.lerp([0, 48, 0], [0, 96, 0], t / 4.5),
      fov: 50,
    });
    film.settle(3);
    film.each = (t) => film.title(Math.min((t - 0.55) / 0.65, (4.1 - t) / 0.6));
  }],
  camp: [4.0, (h, film) => {
    const n = h.app.game.sys.scenery.npcs.find((q) => q.id === "okafor");
    const ny = n.y;
    h.settings({ weather: "clear" });
    h.setState({ x: n.x + 2.6, z: n.z + 2.4, time: 0.34 });
    film.hud(false);
    // Verified clear sightline from capture-hq.mjs: smooth dolly-in on Okafor, campfire & rover behind.
    film.lens = (t) => ({
      at: film.lerp([n.x + 3.0, ny + 1.52, n.z + 2.9], [n.x + 1.75, ny + 1.42, n.z + 1.65], t / 4.0),
      to: [n.x, ny + 1.15, n.z],
      fov: 44,
    });
    film.settle(2.5);
  }],
  rover: [5.0, (h, film) => {
    const path = [...film.road("camp-road")].reverse().slice(3);
    film.seat("rover-camp", path);
    h.settings({ weather: "clear" });
    h.setState({ time: 0.37 });
    film.hud(false);
    film.drive(path, { boost: (t) => t > 0.8, side: (t) => 0.45 * Math.cos(t * 0.7), lift: -0.09 });
    for (let i = 0; i < 80; i++) h.step(1 / 60, false);
    film.settle(0.4);
    film.each = (t) => {
      film.swing();
      if (Math.abs(t - 2.6) < 0.01) film.tap("camera");
      if (t > 2.6) film.drive(path, { boost: () => true, lift: -0.01 });
    };
  }],
  cave: [4.5, (h, film) => {
    h.settings({ weather: "clear" });
    h.setState({ x: -726, y: 9.2, z: 4.5, yaw: -Math.PI / 2, time: 0.5 });
    film.hud(false);
    film.lens = (t) => ({
      at: film.lerp([-738, 10.6, 4.2], [-692, 10.1, 6.2], t / 4.5),
      to: film.lerp([-705, 9.8, 5.2], [-660, 10.2, 6.8], t / 4.5),
      fov: 58,
    });
    film.settle(3);
    h.app.game.sys.lamp.on = true;
  }],
  city: [4.0, (h, film) => {
    const { city } = h.app.stage.world;
    h.settings({ weather: "rain" });
    h.setState({ x: city.x + 36, z: city.z + 55, time: 0.72 });
    film.hud(false);
    film.lens = (t) => ({
      at: film.lerp([city.x + 56, 30, city.z + 90], [city.x + 28, 18, city.z + 48], t / 4.0),
      to: film.lerp([city.x + 4, 34, city.z - 8], [city.x - 10, 28, city.z - 16], t / 4.0),
      fov: 56,
    });
    film.send(["drone", city.x + 22, city.z + 32, 8], ["drone", city.x + 8, city.z + 24, 11]);
    film.settle(6);
  }],
  volcano: [4.0, (h, film) => {
    const { volcano: v } = h.app.stage.world;
    h.settings({ weather: "clear" });
    h.setState({ x: v.x + 24, y: 163, z: v.z - 8, time: 0.76 });
    film.hud(false);
    film.lens = (t) => {
      const a = 0.7 + t * 0.14;
      const r = 104 + t * 22;
      return {
        at: [v.x + Math.cos(a) * r, 198 + t * 14, v.z + Math.sin(a) * r],
        to: [v.x, 152, v.z],
        fov: 54,
      };
    };
    film.settle(3);
    film.each = (t) => film.title(Math.min((t - 1.5) / 0.7, 1));
  }],

  // ── GAMEPLAY CLIP (10.0 s total, HUD ON) ──────────────────────────────
  clip_rainforest: [5.0, (h, film) => {
    const path = film.road("forest-trail").slice(10);
    h.settings({ weather: "clear" });
    h.setState({ x: path[0].x, z: path[0].z, yaw: Math.atan2(-(path[2].x - path[0].x), -(path[2].z - path[0].z)), time: 0.4 });
    film.hud(true);
    h.app.game.sys.surroundings.biome = null;
    film.settle(4);
    film.hold("forward", "sprint");
    film.each = () => film.walk(path, { pitch: 0.04, metres: 8, quick: 2.8 });
  }],
  clip_skirmish: [5.0, (h, film) => {
    const { sys } = h.app.game;
    h.settings({ weather: "rain" });
    h.setState({ x: 222, z: 558, yaw: 1.4, time: 0.725 });
    film.hud(true);
    sys.surroundings.biome = null;
    film.settle(1.5);
    film.send(["drone", 206, 550, 5], ["drone", 204, 562, 6], ["stalker", 205, 556]);
    film.each = (t) => {
      film.fight(t, { quick: 10, near: 1.6, strafe: 1.1 });
    };
  }],
};

async function renderAudioWav(heard, frames, wavPath) {
  const audioServer = await serve(port + 1);
  const ab = await launch();
  try {
    const { page: ap } = await open(ab, `${audioServer.base}/play/?qa=1`, { width: 320, height: 180 });
    await waitScreen(ap, "title", 120_000);
    const pcm = await ap.evaluate(async ({ heard, frames, fps }) => {
      const RATE = 48_000;
      const ctx = new OfflineAudioContext(2, Math.ceil((frames / fps) * RATE), RATE);
      Object.defineProperty(ctx, "state", { get: () => "running" });
      window.AudioContext = new Proxy(AudioContext, { construct: () => ctx });
      const audio = new window.__GAME_TEST_HOOKS__.app.audio.constructor();
      audio.start();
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
      for (let i = 0; i < l.length; i++) {
        both[i * 2] = l[i];
        both[i * 2 + 1] = r[i];
      }
      const url = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(new Blob([both]));
      });
      return url.slice(url.indexOf(",") + 1);
    }, { heard, frames, fps: FPS });
    await writeFile(wavPath, Buffer.from(pcm, "base64"));
  } finally {
    await ab.close();
    audioServer.stop();
  }
}

async function encodeMp4(shotNames, mp4Path, wavName, maxMb = 28) {
  let frames = 0;
  const heard = [];
  for (const name of shotNames) {
    const raw = JSON.parse(await import("node:fs/promises").then((m) => m.readFile(path.join(tmp, name, "sounds.json"), "utf8")));
    for (const e of raw.heard) heard.push({ ...e, f: e.f + frames });
    frames += raw.frames;
  }
  const seconds = frames / FPS;
  const wavPath = path.join(tmp, wavName);
  console.log(`[film-intro] Rendering OfflineAudioContext soundtrack (${seconds.toFixed(1)} s) for ${path.basename(mp4Path)}...`);
  await renderAudioWav(heard, frames, wavPath);

  const inputs = shotNames.flatMap((s) => ["-framerate", String(FPS), "-i", path.join(tmp, s, "%05d.jpg")]);
  const n = shotNames.length;
  const picture = `${shotNames.map((_, i) => `[${i}:v]`).join("")}concat=n=${n}:v=1,fade=in:st=0:d=0.6,fade=out:st=${Math.max(0.1, seconds - 0.9)}:d=0.9,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p[v]`;
  const sound = `[${n}:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,afade=in:d=0.45,afade=out:st=${Math.max(0.1, seconds - 1.1)}:d=1.1[a]`;
  const colour = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
  const rate = Math.min(12000, Math.round((maxMb * 1e6 * 8) / seconds / 1000 - 160));
  const passLog = path.join(tmp, `x264-${path.basename(mp4Path, ".mp4")}`);
  const x264 = [
    "-c:v", "libx264", "-preset", "medium", "-b:v", `${rate}k`, "-maxrate", `${rate * 2}k`,
    "-bufsize", `${rate * 4}k`, "-profile:v", "high", "-g", "120", "-passlogfile:v", passLog,
  ];
  const runFfmpeg = async (...args) => {
    const [code] = await once(spawn(ffmpegBin, ["-y", "-loglevel", "error", ...inputs, ...args], { stdio: "inherit" }), "close");
    if (code) throw new Error(`ffmpeg exited with ${code}`);
  };
  await runFfmpeg("-filter_complex", picture, "-map", "[v]", ...x264, "-pass:v", "1", "-f", "null", "-");
  await runFfmpeg(
    "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", wavPath,
    "-filter_complex", `${picture};${sound}`,
    "-map", "[v]", "-map", "[a]", ...colour, ...x264, "-pass:v", "2",
    "-c:a", "aac", "-b:a", "160k", "-t", String(seconds), "-movflags", "+faststart", mp4Path,
  );
  const sz = (await stat(mp4Path)).size / 1e6;
  console.log(`[film-intro] Wrote ${mp4Path}: ${seconds.toFixed(1)} s, ${sz.toFixed(2)} MB`);
}

const started = Date.now();
try {
  for (const [name, [seconds, scene]] of Object.entries(SHOTS)) {
    if (onlySet && !onlySet.has(name)) continue;
    const dir = path.join(tmp, name);
    await mkdir(dir, { recursive: true });
    await page.evaluate("film.clear()");
    await page.evaluate(`(${scene})(window.__GAME_TEST_HOOKS__, window.film)`);
    const n = Math.round(seconds * FPS);
    for (let i = 0; i < n; i++) {
      await page.evaluate("film.tick(true)");
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
      const fp = path.join(dir, `${String(i).padStart(5, "0")}.jpg`);
      await writeFile(fp, Buffer.from(data, "base64"));
      if (name === "open" && i === Math.round(2.4 * FPS)) {
        await writeFile(introPoster, Buffer.from(data, "base64"));
      }
      if (name === "clip_rainforest" && i === Math.round(1.5 * FPS)) {
        await writeFile(clipPoster, Buffer.from(data, "base64"));
      }
    }
    await writeFile(path.join(dir, "sounds.json"), JSON.stringify({ frames: n, heard: await page.evaluate("film.heard") }));
    console.log(`[film-intro] shot ${name}: ${n} frames (${Math.round((Date.now() - started) / 1000)} s elapsed)`);
  }
} finally {
  await browser.close();
  server.stop();
}

if (!onlySet || INTRO_SHOTS.every((s) => onlySet.has(s))) {
  await encodeMp4(INTRO_SHOTS, introMp4, "intro.f32", 26);
}
if (!onlySet || CLIP_SHOTS.every((s) => onlySet.has(s))) {
  await encodeMp4(CLIP_SHOTS, clipMp4, "clip.f32", 14);
}
console.log("[film-intro] Console errors:", errors.length, errors);
if (errors.length) process.exitCode = 1;

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

export const FPS = 60;

export async function bootFilm({ port, width, height, touch = false, quality = "ultra", shadows = true }) {
  const server = await serve(port);
  const browser = await launch();
  const opened = await open(browser, `${server.base}/play/?qa=1&seed=1977`, {
    width,
    height,
    ...(touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : {}),
  });
  const { page } = opened;
  const H = (fn, arg) => hooks(page, fn, arg);
  await waitScreen(page, "title", 180_000);
  await H((h, q) => {
    h.settings({
      quality: q,
      shadows,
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
  }, quality);
  await page.waitForTimeout(400);
  await waitScreen(page, null, 300_000);
  const gpu = await H((h) => {
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  await H((h) => h.manual(true));
  await page.evaluate(installCrew, FPS);
  const cdp = await page.context().newCDPSession(page);
  return { server, browser, page, H, cdp, gpu, errors: opened.errors };
}

function installCrew(FPS) {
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

  const cap = document.createElement("div");
  cap.id = "film-caption";
  cap.style.cssText =
    "position:fixed;left:8%;right:8%;bottom:11%;text-align:center;pointer-events:none;opacity:0;color:#f4f0e6;font:600 3.4vh/1.25 'Barlow Condensed',sans-serif;letter-spacing:0.08em;text-transform:uppercase;text-shadow:0 2px 18px rgba(0,0,0,.8)";
  document.body.append(cap);

  const titleWrap = document.createElement("div");
  titleWrap.style.cssText =
    "position:fixed;inset:0;display:grid;place-content:center;text-align:center;pointer-events:none;opacity:0;";
  titleWrap.innerHTML =
    `<div style="color:#f4f0e6;font:700 12vh/0.92 'Barlow Condensed',sans-serif;letter-spacing:0.12em;text-transform:uppercase;text-shadow:0 4px 36px rgba(0,0,0,0.72);">ISLE OF AEGIS</div><div style="margin-top:1.8vh;color:#8ae9dc;font:500 2.3vh/1 'IBM Plex Mono',monospace;letter-spacing:0.32em;text-transform:uppercase;text-shadow:0 2px 16px rgba(0,0,0,0.85);">Four Relays · One Island</div>`;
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
      cap.style.opacity = "0";
      cap.textContent = "";
      stage.showView = true;
      turn = [0, 0];
      step = 0;
      film.frame = 0;
      film.heard = [];
      film.due = [];
    },
    hud(on) {
      app.hud.root.style.opacity = on ? "1" : "0";
    },
    title(k) {
      titleWrap.style.opacity = String(clamp(k, 0, 1));
    },
    caption(text, k) {
      cap.textContent = text ?? "";
      cap.style.opacity = String(clamp(k, 0, 1));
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
    coast(from, to, offset, n = 40) {
      const rs = Array.from({ length: n + 1 }, (_, i) => film.shore(from + ((to - from) * i) / n));
      return rs.map((_, i) => {
        const near = rs.slice(Math.max(0, i - 3), i + 4);
        const r = near.reduce((a, b) => a + b, 0) / near.length + offset;
        const a = from + ((to - from) * i) / n;
        return { x: Math.cos(a) * r, z: Math.sin(a) * r };
      });
    },
    road: (id) => world.roads.find((r) => r.id === id).points,
    cityAt(u, v) {
      const { city } = world;
      const c = Math.cos(city.yaw);
      const s = Math.sin(city.yaw);
      return { x: city.x + u * c + v * s, z: city.z - u * s + v * c, y: city.y };
    },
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

export async function filmShots({ page, tmp, shots, names, jpegQuality = 92, onFrame }) {
  const cdp = await page.context().newCDPSession(page);
  for (const name of names) {
    const [seconds, scene] = shots[name];
    const dir = path.join(tmp, name);
    await mkdir(dir, { recursive: true });
    await page.evaluate("film.clear()");
    await page.evaluate(`(${scene})(window.__GAME_TEST_HOOKS__, window.film)`);
    const n = Math.round(seconds * FPS);
    for (let i = 0; i < n; i++) {
      await page.evaluate("film.tick(true)");
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: jpegQuality });
      const buf = Buffer.from(data, "base64");
      await writeFile(path.join(dir, `${String(i).padStart(5, "0")}.jpg`), buf);
      await onFrame?.(name, i, buf);
    }
    await writeFile(path.join(dir, "sounds.json"), JSON.stringify({ frames: n, heard: await page.evaluate("film.heard") }));
    console.log(`[film] shot ${name}: ${n} frames`);
  }
}

export async function renderAudioWav({ port, heard, frames, wavPath }) {
  const audioServer = await serve(port);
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

export async function encodeMp4({ tmp, shotNames, mp4Path, wavName, maxMb, audioPort, padTo1080 = false }) {
  let frames = 0;
  const heard = [];
  for (const name of shotNames) {
    const raw = JSON.parse(await readFile(path.join(tmp, name, "sounds.json"), "utf8"));
    for (const e of raw.heard) heard.push({ ...e, f: e.f + frames });
    frames += raw.frames;
  }
  const seconds = frames / FPS;
  const wavPath = path.join(tmp, wavName);
  console.log(`[film] Rendering adaptive soundtrack (${seconds.toFixed(1)} s) for ${path.basename(mp4Path)}...`);
  await renderAudioWav({ port: audioPort, heard, frames, wavPath });

  const ffmpegBin = process.env.FFMPEG ?? "ffmpeg";
  const inputs = shotNames.flatMap((s) => ["-framerate", String(FPS), "-i", path.join(tmp, s, "%05d.jpg")]);
  const n = shotNames.length;
  const scale = padTo1080
    ? "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,"
    : "";
  const picture = `${shotNames.map((_, i) => `[${i}:v]${scale}setsar=1[v${i}];`).join("")}${shotNames.map((_, i) => `[v${i}]`).join("")}concat=n=${n}:v=1,fade=in:st=0:d=0.6,fade=out:st=${Math.max(0.1, seconds - 0.9)}:d=0.9,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p[v]`;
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
  await mkdir(path.dirname(mp4Path), { recursive: true });
  await runFfmpeg("-filter_complex", picture, "-map", "[v]", ...x264, "-pass:v", "1", "-f", "null", "-");
  await runFfmpeg(
    "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", wavPath,
    "-filter_complex", `${picture};${sound}`,
    "-map", "[v]", "-map", "[a]", ...colour, ...x264, "-pass:v", "2",
    "-c:a", "aac", "-b:a", "160k", "-t", String(seconds), "-movflags", "+faststart", mp4Path,
  );
  const sz = (await stat(mp4Path)).size / 1e6;
  console.log(`[film] Wrote ${mp4Path}: ${seconds.toFixed(1)} s, ${sz.toFixed(2)} MB`);
  return { seconds, sizeMb: sz };
}

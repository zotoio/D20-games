import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile, readFile, stat, rm } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Matched before/after destruction stills, a 12 s clip, and an after-only 0.25x clip.
 * Usage: PHASE=before|after QA_GPU=1 node scripts/capture-gun-impact.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const phase = process.env.PHASE === "after" ? "after" : "before";
const out = path.join(root, "docs/qa/gun-impact", phase);
const clipDir = path.join(root, "artifacts/tmp/gun-impact", phase);
const lockPath = path.join(root, "docs/qa/gun-impact", "lock.json");
await mkdir(out, { recursive: true });
await rm(clipDir, { recursive: true, force: true });
await mkdir(clipDir, { recursive: true });

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;
const CLIP_S = 12;
const SKY = 0.42;
const SEED = 1977;
const PORT = phase === "after" ? 5197 : 5196;

const server = await serve(PORT);
const browser = await launch();
const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=${SEED}`, { width: WIDTH, height: HEIGHT });
const H = (fn, arg) => hooks(page, fn, arg);

const shot = async (name) => {
  await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 86, timeout: 120_000 });
};

const loadLock = async () => {
  try {
    return JSON.parse(await readFile(lockPath, "utf8"));
  } catch {
    return null;
  }
};

  const lookAt = (stand, look) => {
    const yaw = Math.atan2(-(look.x - stand.x), -(look.z - stand.z));
    const dist = Math.hypot(look.x - stand.x, look.z - stand.z);
    const pitch = Math.atan2(look.y - (stand.y + 1.6), Math.max(0.2, dist));
    return { x: stand.x, y: stand.y, z: stand.z, yaw, pitch };
  };

  const clearPose = async (target, dist) =>
    H((h, s) => {
      const g = h.app.game;
      const col = g.stage.collision;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const x = s.target.x + Math.sin(a) * s.dist;
        const z = s.target.z + Math.cos(a) * s.dist;
        const y = col.groundAt(x, z, s.target.y + 3, 0);
        const eye = { x, y: y + 1.6, z };
        const dx = s.target.x - eye.x;
        const dy = s.lookY - eye.y;
        const dz = s.target.z - eye.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        const hit = col.raycast(eye.x, eye.y, eye.z, dx / len, dy / len, dz / len, len - 0.4);
        if (hit) continue;
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, Math.hypot(dx, dz));
        return { x, y, z, yaw, pitch };
      }
      return null;
    }, { target, dist, lookY: target.y + (target.h ?? 0.8) * 0.55 });

try {
  await waitScreen(page, "title");
  await page.mouse.click(WIDTH / 2, HEIGHT / 2);
  await H((h) => {
    h.settings({
      quality: "ultra",
      shadows: true,
      startKit: "all",
      infiniteAmmo: true,
      autosave: 300,
      pursuit: 0,
      damageTaken: 0.2,
      grain: 0,
      showClock: false,
      cameraShake: 1,
      radioText: false,
      gore: true,
    });
    h.setSeed(1977);
  });
  await waitScreen(page, null, 600_000);
  await page.mouse.click(WIDTH / 2, HEIGHT / 2);
  await H((h) => h.manual(true));
  await H((h) => h.setState({ time: 0.42, god: true }));
  await H((h) => h.step(2.4));

  const existing = await loadLock();
  const sites = existing?.sites ?? await H((h) => {
    const g = h.app.game;
    const camp = g.stage.world.landmarks.find((l) => l.id === "camp") ?? { x: g.player.x, z: g.player.z };
    const city = g.stage.world.city;
    return { camp: { x: camp.x, z: camp.z }, city: { x: city.x, y: city.y, z: city.z } };
  });

  const place = async (pose) => {
    await H((h, s) => h.setState(s), { ...pose, time: SKY, god: true });
    await H((h) => h.step(0.12));
    await H((h) => h.setState({ time: 0.42 }));
  };

  const fireOnce = async () => {
    await H((h) => {
      h.app.input.engaged = true;
      h.app.input.fire = true;
      h.step(1 / 60);
      h.app.input.fire = false;
    });
  };

  const flashStand = existing?.flash
    ? { x: existing.flash.x, y: existing.flash.y, z: existing.flash.z }
    : { x: sites.camp.x, y: 2, z: sites.camp.z };
  const flashPose = existing?.flash ?? lookAt(flashStand, { x: flashStand.x + 2.4, y: flashStand.y + 1.35, z: flashStand.z + 16 });

  await place(flashPose);
  await H((h) => {
    h.app.input.engaged = true;
    h.app.input.fire = true;
    h.step(1 / 120);
  });
  await shot("muzzle-flash");
  const magAfterFlash = await H((h) => h.app.game.inventory.ammo.rifle.mag);
  if (magAfterFlash >= 36) throw new Error(`rifle did not fire; mag=${magAfterFlash}`);
  await H((h) => {
    h.app.input.fire = false;
    h.step(0.08);
  });

  let robot = existing?.robot ?? null;
  if (!robot) {
    robot = await H((h, camp) => {
      const g = h.app.game;
      const y = g.stage.collision.groundAt(camp.x + 14, camp.z - 6, 1e4, 0);
      g.sys.machines.hunt("drone", { x: camp.x + 14, y, z: camp.z - 6 });
      const live = g.sys.machines.list.find((e) => e.alive && e.type === "drone") ?? g.sys.machines.list.find((e) => e.alive);
      return live ? { id: live.id, type: live.type, x: live.x, y: live.y, z: live.z } : null;
    }, sites.camp);
    await H((h) => h.step(0.2));
  }
  if (!robot) throw new Error("no machine to kill");
  robot.id = await H((h, t) => {
    const g = h.app.game;
    let live = g.sys.machines.list.find((e) => e.id === t.id && e.alive);
    if (!live) {
      g.sys.machines.hunt(t.type === "mech" ? "mech" : "drone", { x: t.x, y: t.y, z: t.z });
      live = g.sys.machines.list.filter((e) => e.alive).at(-1);
    }
    if (!live) return t.id;
    live.x = t.x;
    live.z = t.z;
    live.vx = 0;
    live.vz = 0;
    live.hp = live.maxHp;
    return live.id;
  }, robot);
  const robotPose = existing?.robotPose ?? await clearPose({ ...robot, h: 0.9 }, 6.4);
  if (!robotPose) throw new Error("no clear view of the machine");
  await place(robotPose);
    await H((h, t) => {
      const live = h.app.game.sys.machines.list.find((e) => e.id === t.id) ?? h.app.game.sys.machines.list.find((e) => e.alive);
      if (!live) return;
      live.x = t.x;
      live.z = t.z;
      live.vx = 0;
      live.vz = 0;
    }, robot);
    for (let i = 0; i < 8; i++) {
      const dead = await H((h, t) => {
        const live = h.app.game.sys.machines.list.find((e) => e.id === t.id) ?? h.app.game.sys.machines.list.find((e) => e.alive && Math.hypot(e.x - t.x, e.z - t.z) < 4);
        return !live?.alive;
      }, robot);
    if (dead) break;
    await H((h, t) => {
      const live = h.app.game.sys.machines.list.find((e) => e.id === t.id) ?? h.app.game.sys.machines.list.find((e) => e.alive);
      if (!live) return;
      live.x = t.x;
      live.z = t.z;
      live.vx = 0;
      live.vz = 0;
    }, robot);
    await H((h, t) => {
      const p = h.app.game.player;
      const live = h.app.game.sys.machines.list.find((e) => e.id === t.id) ?? h.app.game.sys.machines.list.find((e) => e.alive);
      if (!live) return;
      const dy = live.y + 0.4 - (p.y + 1.62);
      p.yaw = Math.atan2(-(live.x - p.x), -(live.z - p.z));
      p.pitch = Math.atan2(dy, Math.hypot(live.x - p.x, live.z - p.z));
    }, robot);
    await fireOnce();
    await H((h) => h.step(2 / 60));
  }
  await H((h) => h.step(0.1));
  await shot("robot-break");

  const organic = existing?.organic ?? await H((h, sand) => {
    const x = sand.x + 1.6;
    const z = sand.z - 2.4;
    const y = h.app.game.stage.collision.groundAt(x, z, 1e4, 0);
    return { x, y, z, species: "alley-hound" };
  }, sites.sand ?? existing?.sand ?? sites.camp);
  const beast = await H((h, o) => {
    h.spawn(o.species, o.x, o.z, 1);
    const c = h.app.game.sys.fauna.wildlife.list.filter((q) => q.alive && q.species.id === o.species).at(-1)
      ?? h.app.game.sys.fauna.wildlife.list.find((q) => q.alive && Math.hypot(q.x - o.x, q.z - o.z) < 8);
    if (!c) return null;
    c.x = o.x;
    c.z = o.z;
    c.vx = 0;
    c.vz = 0;
    return { id: c.id, x: c.x, y: c.y, z: c.z, h: c.h, hp: c.hp };
  }, organic);
  if (!beast) throw new Error("no creature to kill");
  await H((h) => h.step(0.05));
  const organicPose = existing?.organicPose ?? await clearPose(beast, 3.4);
  if (!organicPose) throw new Error("no clear view of the creature");
  await place(organicPose);
  for (let i = 0; i < 8; i++) {
    const state = await H((h, o) => {
      const c = h.app.game.sys.fauna.wildlife.list.find((q) => q.id === o.id);
      if (!c) return { dead: true, hp: 0 };
      if (c.alive) {
        c.x = o.x;
        c.z = o.z;
        c.vx = 0;
        c.vz = 0;
      }
      return { dead: !c.alive, hp: c.hp };
    }, { ...organic, id: beast.id });
    if (state.dead) break;
    await H((h, o) => {
      const p = h.app.game.player;
      const c = h.app.game.sys.fauna.wildlife.list.find((q) => q.id === o.id);
      if (!c) return;
      c.x = o.x;
      c.z = o.z;
      c.vx = 0;
      c.vz = 0;
      const dy = c.y + c.h * 0.5 - (p.y + 1.62);
      p.yaw = Math.atan2(-(c.x - p.x), -(c.z - p.z));
      p.pitch = Math.atan2(dy, Math.hypot(c.x - p.x, c.z - p.z));
    }, { ...organic, id: beast.id });
    await fireOnce();
    await H((h) => h.step(2 / 60));
  }
  const killed = await H((h, id) => {
    const c = h.app.game.sys.fauna.wildlife.list.find((q) => q.id === id);
    return !!c && !c.alive;
  }, beast.id);
  if (!killed) throw new Error("organic target survived the capture shots");
  await H((h) => h.step(0.26));
  await shot("organic-kill");

  const crate = existing?.crate ?? await H((h) => {
    const c = h.app.game.sys.scenery.crates.find((q) => !q.opened) ?? h.app.game.sys.scenery.crates[0];
    return c ? { id: c.site.id, x: c.site.x, y: c.site.y, z: c.site.z } : null;
  });
  if (!crate) throw new Error("no crate to shatter");
  const cratePose = existing?.cratePose ?? await clearPose({ ...crate, h: 0.7 }, 3.2);
  if (!cratePose) throw new Error("no clear view of the crate");
  await place(cratePose);
  for (let i = 0; i < 6; i++) {
    await fireOnce();
    await H((h) => h.step(2 / 60));
  }
  await H((h) => h.step(4 / 60));
  await shot("prop-shatter");

  const lock = {
    seed: SEED,
    time: SKY,
    sites,
    flash: flashPose,
    robot,
    robotPose,
    organic,
    organicPose,
    crate,
    cratePose,
    sand: existing?.sand,
    concrete: existing?.concrete,
    target: existing?.target,
    targetPose: existing?.targetPose,
  };
  await writeFile(lockPath, JSON.stringify(lock, null, 2));

  if (process.env.STILLS_ONLY === "1") {
    await writeFile(path.join(out, "sites.json"), JSON.stringify({ phase, lock, errors }, null, 2));
    console.log(JSON.stringify({ phase, out, stillsOnly: true, errors, lock }, null, 2));
  } else {
    const heard = [];
    await page.evaluate(() => {
      const h = window.__GAME_TEST_HOOKS__;
      const audio = h.app.audio;
      window.__GUN_HEARD__ = [];
      window.__GUN_FRAME__ = 0;
      const wrap = (name) => {
        const orig = audio[name].bind(audio);
        audio[name] = (...args) => {
          window.__GUN_HEARD__.push({ f: window.__GUN_FRAME__, name, args: JSON.parse(JSON.stringify(args, (_, v) => (typeof v === "number" ? v : v && typeof v === "object" && "x" in v ? { x: v.x, y: v.y, z: v.z } : v))) });
          return orig(...args);
        };
      };
      wrap("play");
      wrap("listener");
      wrap("update");
    });

    await place(robotPose);
    await H((h, t) => {
      const g = h.app.game;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.sys.machines.hunt("drone", { x: t.x + Math.cos(a) * 9, y: t.y, z: t.z + Math.sin(a) * 9 });
      }
    }, robot);
    const frames = CLIP_S * FPS;
    for (let i = 0; i < frames; i++) {
      const t = i / FPS;
      await page.evaluate((f) => {
        window.__GUN_FRAME__ = f;
      }, i);
      await H((h, s) => {
        h.app.input.engaged = true;
        h.app.input.fire = !!s.fire;
        h.step(1 / 30);
        h.app.input.fire = false;
      }, { fire: (t > 0.3 && t < 2.4) || (t > 3.2 && t < 5.0) || (t > 6.0 && t < 8.2) || (t > 9.0 && t < 11.2) });
      const buf = await page.screenshot({ type: "jpeg", quality: 72, timeout: 120_000 });
      await writeFile(path.join(clipDir, `${String(i).padStart(5, "0")}.jpg`), buf);
    }
    const log = await page.evaluate(() => window.__GUN_HEARD__ ?? []);
    heard.push(...log);

    const fpsSample = await H((h) => {
      const samples = [];
      const t0 = performance.now();
      for (let i = 0; i < 90; i++) {
        const a = performance.now();
        h.app.input.engaged = true;
        h.app.input.fire = i % 4 === 0;
        h.step(1 / 60);
        h.app.input.fire = false;
        samples.push(performance.now() - a);
      }
      samples.sort((a, b) => a - b);
      return { medianMs: samples[Math.floor(samples.length / 2)], p95Ms: samples[Math.floor(samples.length * 0.95)], wallMs: performance.now() - t0, fps: 1000 / samples[Math.floor(samples.length / 2)] };
    });

    await writeFile(path.join(out, "sites.json"), JSON.stringify({ phase, lock, fpsSample, errors, frames, heard: heard.length }, null, 2));

    const pcmPage = await browser.newPage();
    await pcmPage.goto(`${server.base}/play/?qa=1`);
    await waitScreen(pcmPage, "title");
    const pcm = await pcmPage.evaluate(async ({ heard, frames, fps }) => {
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
          for (; next < heard.length && heard[next].f <= f; next++) {
            const e = heard[next];
            audio[e.name](...e.args);
          }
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
    await pcmPage.close();

    const wav = path.join(clipDir, "sound.f32");
    await writeFile(wav, Buffer.from(pcm, "base64"));
    const mp4 = path.join(root, "docs/qa/gun-impact", `${phase}.mp4`);
    const ff = process.env.FFMPEG ?? "ffmpeg";
    const args = [
      "-y", "-loglevel", "error",
      "-framerate", String(FPS), "-i", path.join(clipDir, "%05d.jpg"),
      "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", wav,
      "-c:v", "libx264", "-preset", "fast", "-crf", "32", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart",
      "-t", String(CLIP_S),
      mp4,
    ];
    const [code] = await once(spawn(ff, args, { stdio: "inherit" }), "close");
    if (code) throw new Error(`ffmpeg stopped with ${code}`);
    let size = (await stat(mp4)).size;
    if (size > 10e6) {
      const tighter = mp4.replace(/\.mp4$/, "-small.mp4");
      const [code2] = await once(spawn(ff, ["-y", "-loglevel", "error", "-i", mp4, "-c:v", "libx264", "-preset", "fast", "-crf", "32", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", tighter], { stdio: "inherit" }), "close");
      if (code2) throw new Error(`ffmpeg recompress stopped with ${code2}`);
      await writeFile(mp4, await readFile(tighter));
      await rm(tighter, { force: true });
      size = (await stat(mp4)).size;
    }

    let slow = null;
    if (phase === "after") {
      const slowDir = path.join(root, "artifacts/tmp/gun-impact", "slow");
      await rm(slowDir, { recursive: true, force: true });
      await mkdir(slowDir, { recursive: true });
      await place(robotPose);
      await H((h, t) => {
        h.app.game.sys.machines.hunt("drone", { x: t.x, y: t.y, z: t.z });
      }, robot);
      const slowFrames = 90;
      for (let i = 0; i < slowFrames; i++) {
        await H((h, s) => {
          h.app.input.engaged = true;
          h.app.input.fire = !!s.fire;
          h.step(1 / 60);
          h.app.input.fire = false;
        }, { fire: i === 8 || i === 28 || i === 52 });
        const buf = await page.screenshot({ type: "jpeg", quality: 78, timeout: 120_000 });
        await writeFile(path.join(slowDir, `${String(i).padStart(5, "0")}.jpg`), buf);
      }
      slow = path.join(root, "docs/qa/gun-impact", "after-slow.mp4");
      const [code3] = await once(spawn(ff, [
        "-y", "-loglevel", "error",
        "-framerate", "15", "-i", path.join(slowDir, "%05d.jpg"),
        "-c:v", "libx264", "-preset", "fast", "-crf", "26", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        slow,
      ], { stdio: "inherit" }), "close");
      if (code3) throw new Error(`ffmpeg slow clip stopped with ${code3}`);
      let slowSize = (await stat(slow)).size;
      if (slowSize > 10e6) {
        const tighter = slow.replace(/\.mp4$/, "-small.mp4");
        const [code4] = await once(spawn(ff, ["-y", "-loglevel", "error", "-i", slow, "-c:v", "libx264", "-preset", "fast", "-crf", "32", "-pix_fmt", "yuv420p", "-movflags", "+faststart", tighter], { stdio: "inherit" }), "close");
        if (code4) throw new Error(`ffmpeg slow recompress stopped with ${code4}`);
        await writeFile(slow, await readFile(tighter));
        await rm(tighter, { force: true });
        slowSize = (await stat(slow)).size;
      }
      if (slowSize > 10e6) throw new Error(`slow clip is ${slowSize} bytes`);
    }

    console.log(JSON.stringify({ phase, out, mp4, slow, size, fpsSample, errors, lock }, null, 2));
  }
} finally {
  await browser.close();
  server.stop();
}

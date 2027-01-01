import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile, readFile, stat, rm } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Matched before/after gun-feel stills, a 9 s clip, and an after-only 0.25x clip.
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
const CLIP_S = 9;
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
    });
    h.setSeed(1977);
  });
  await waitScreen(page, null, 600_000);
  await page.mouse.click(WIDTH / 2, HEIGHT / 2);
  await H((h) => h.manual(true));
  await H((h) => h.setState({ time: 0.42, god: true }));
  await H((h) => h.step(2.4));

  const discover = async () =>
    H((h) => {
      const g = h.app.game;
      const { world, collision } = g.stage;
      const HALF = 1024;
      const GRID = 1025;
      const CELL = 2048 / 1024;
      const cell = (x, z) => {
        const ix = Math.max(0, Math.min(GRID - 1, Math.round((x + HALF) / CELL)));
        const iz = Math.max(0, Math.min(GRID - 1, Math.round((z + HALF) / CELL)));
        return (iz * GRID + ix) * 4;
      };
      const camp = world.landmarks.find((l) => l.id === "camp") ?? { x: g.player.x, z: g.player.z };
      let sand = null;
      for (let r = 18; r < 280 && !sand; r += 4) {
        for (let a = 0; a < 32; a++) {
          const x = camp.x + Math.cos((a / 32) * Math.PI * 2) * r;
          const z = camp.z + Math.sin((a / 32) * Math.PI * 2) * r;
          const k = cell(x, z);
          const sandW = (world.splatA[k + 1] ?? 0) / 255;
          const y = collision.groundAt(x, z, 1e4, 0);
          const crowded = world.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 7);
          if (sandW > 0.78 && y > 0.4 && y < 4.2 && !crowded) {
            sand = { x, y, z, sandW };
            break;
          }
        }
      }
      const city = world.city;
      let concrete = null;
      for (const b of world.boxes) {
        if (!b.solid) continue;
        if (b.mat !== "concrete" && b.mat !== "facade" && b.mat !== "stone") continue;
        if (b.h < 2.2 || b.w < 2) continue;
        const dx = b.x - city.x;
        const dz = b.z - city.z;
        if (Math.hypot(dx, dz) > 90) continue;
        concrete = { x: b.x, y: b.y + Math.min(1.4, b.h * 0.45), z: b.z, w: b.w, d: b.d, yaw: b.yaw, mat: b.mat };
        break;
      }
      return { camp: { x: camp.x, z: camp.z }, sand, concrete, city: { x: city.x, y: city.y, z: city.z } };
    });

  const existing = await loadLock();
  const sites = existing?.sites ?? (await discover());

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

  const holdImpact = async () => {
    await H((h) => h.step(3 / 60));
  };

  const flashStand = sites.sand
    ? { x: sites.sand.x, y: sites.sand.y, z: sites.sand.z }
    : { x: sites.camp.x, y: 2, z: sites.camp.z };
  const flashLook = { x: flashStand.x + 2.4, y: flashStand.y + 1.35, z: flashStand.z + 16 };
  const flashPose = existing?.flash ?? (() => {
    const yaw = Math.atan2(-(flashLook.x - flashStand.x), -(flashLook.z - flashStand.z));
    const dist = Math.hypot(flashLook.x - flashStand.x, flashLook.z - flashStand.z);
    const pitch = Math.atan2(flashLook.y - (flashStand.y + 1.6), Math.max(0.2, dist));
    return { x: flashStand.x, y: flashStand.y, z: flashStand.z, yaw, pitch: pitch - 0.16 };
  })();

  await place(flashPose);
  await H((h) => {
    h.app.input.engaged = true;
    h.app.input.fire = true;
    h.step(1 / 60);
  });
  await shot("muzzle-flash");
  const magAfterFlash = await H((h) => h.app.game.inventory.ammo.rifle.mag);
  if (magAfterFlash >= 36) throw new Error(`rifle did not fire; mag=${magAfterFlash}`);
  await H((h) => {
    h.app.input.fire = false;
    h.step(0.08);
  });

  let sandPose = existing?.sand ?? null;
  if (sites.sand) {
    if (!sandPose) {
      const stand = { x: sites.sand.x, y: sites.sand.y, z: sites.sand.z - 2.5 };
      stand.y = await H((h, p) => h.app.game.stage.collision.groundAt(p.x, p.z, 1e4, 0), stand);
      const yaw = Math.atan2(-(sites.sand.x - stand.x), -(sites.sand.z - stand.z));
      sandPose = { x: stand.x, y: stand.y, z: stand.z, yaw, pitch: -0.58 };
    }
    await place(sandPose);
    await fireOnce();
    await holdImpact();
    await shot("impact-sand");
  }

  let concretePose = existing?.concrete ?? null;
  if (sites.concrete) {
    if (!concretePose) {
      const c = sites.concrete;
      const found = await H((h, box) => {
        const g = h.app.game;
        const cityY = g.stage.world.city.y;
        const tries = [];
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          tries.push([Math.cos(ang), Math.sin(ang)]);
        }
        for (const [dx, dz] of tries) {
          const x = box.x + dx * 5.4;
          const z = box.z + dz * 5.4;
          const y = g.stage.collision.groundAt(x, z, cityY + 2.5, 0);
          if (!(y > cityY - 1.5 && y < cityY + 2.5)) continue;
          const eye = { x, y: y + 1.6, z };
          const dir = { x: box.x - eye.x, y: box.y - eye.y, z: box.z - eye.z };
          const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
          const hit = g.stage.collision.raycast(eye.x, eye.y, eye.z, dir.x / len, dir.y / len, dir.z / len, 8);
          if (hit && hit.kind === "box") {
            return { stand: { x, y, z }, hit: { x: hit.x, y: hit.y, z: hit.z } };
          }
        }
        return null;
      }, c);
      if (found) {
        const stand = found.stand;
        const hit = found.hit;
        const yaw = Math.atan2(-(hit.x - stand.x), -(hit.z - stand.z));
        const dist = Math.hypot(hit.x - stand.x, hit.z - stand.z);
        const pitch = Math.atan2(hit.y - (stand.y + 1.6), Math.max(0.2, dist));
        concretePose = { x: stand.x, y: stand.y, z: stand.z, yaw, pitch };
      }
    }
    await place(concretePose);
    await fireOnce();
    await holdImpact();
    await shot("impact-concrete");
  }

  await H((h, city) => h.setState({ x: city.x, z: city.z + 28, time: 0.42, god: true }), sites.city);
  await H((h) => h.step(0.5));
  let target = existing?.target ?? null;
  if (!target) {
    target = await H((h) => {
      const live = h.app.game.sys.machines.list.find((e) => e.alive);
      return live ? { id: live.id, type: live.type, x: live.x, y: live.y, z: live.z, hp: live.hp } : null;
    });
  }
  if (target) {
    await H((h, t) => {
      const live = h.app.game.sys.machines.list.find((e) => e.id === t.id) ?? h.app.game.sys.machines.list.find((e) => e.alive);
      if (!live) return;
      live.x = t.x;
      live.z = t.z;
      live.vx = 0;
      live.vz = 0;
    }, target);
  }
  let targetPose = existing?.targetPose ?? null;
  if (target) {
    if (!targetPose) {
      const stand = { x: target.x, y: 0, z: target.z + 6.5 };
      stand.y = await H((h, p) => h.app.game.stage.collision.groundAt(p.x, p.z, 1e4, 0), stand);
      const look = { x: target.x, y: target.y + 1.8, z: target.z };
      const yaw = Math.atan2(-(look.x - stand.x), -(look.z - stand.z));
      const dist = Math.hypot(look.x - stand.x, look.z - stand.z);
      const pitch = Math.atan2(look.y - (stand.y + 1.6), Math.max(0.2, dist));
      targetPose = { x: stand.x, y: stand.y, z: stand.z, yaw, pitch };
    }
    await place(targetPose);
    await H((h, t) => {
      const live = h.app.game.sys.machines.list.find((e) => e.id === t.id);
      if (!live) return;
      live.x = t.x;
      live.z = t.z;
      live.vx = 0;
      live.vz = 0;
    }, target);
    await fireOnce();
    await H((h) => h.step(3 / 60));
    await shot("impact-target");
  }

  const lock = { seed: SEED, time: SKY, sites, flash: flashPose, sand: sandPose, concrete: concretePose, target, targetPose };
  if (phase === "before") await writeFile(lockPath, JSON.stringify(lock, null, 2));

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

  await place(flashPose);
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
    }, { fire: (t > 0.4 && t < 2.2) || (t > 3.0 && t < 3.4) || (t > 4.4 && t < 5.0) || (t > 6.2 && t < 7.4) });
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
      h.step(1 / 60);
      samples.push(performance.now() - a);
    }
    samples.sort((a, b) => a - b);
    return { medianMs: samples[Math.floor(samples.length / 2)], p95Ms: samples[Math.floor(samples.length * 0.95)], wallMs: performance.now() - t0 };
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
    "-c:v", "libx264", "-preset", "fast", "-crf", "28", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart",
    "-t", String(CLIP_S),
    mp4,
  ];
  const [code] = await once(spawn(ff, args, { stdio: "inherit" }), "close");
  if (code) throw new Error(`ffmpeg stopped with ${code}`);
  const size = (await stat(mp4)).size;
  if (size > 10e6) {
    const tighter = mp4.replace(/\.mp4$/, "-small.mp4");
    const [code2] = await once(spawn(ff, ["-y", "-loglevel", "error", "-i", mp4, "-c:v", "libx264", "-preset", "fast", "-crf", "32", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", tighter], { stdio: "inherit" }), "close");
    if (code2) throw new Error(`ffmpeg recompress stopped with ${code2}`);
    await writeFile(mp4, await readFile(tighter));
    await rm(tighter, { force: true });
  }

  let slow = null;
  if (phase === "after") {
    const slowDir = path.join(root, "artifacts/tmp/gun-impact", "slow");
    await rm(slowDir, { recursive: true, force: true });
    await mkdir(slowDir, { recursive: true });
    await place(targetPose ?? flashPose);
    if (target) {
      await H((h, t) => {
        const live = h.app.game.sys.machines.list.find((e) => e.id === t.id);
        if (!live) return;
        live.x = t.x;
        live.z = t.z;
        live.vx = 0;
        live.vz = 0;
      }, target);
    }
    const slowFrames = 120;
    const fireAt = new Set([12, 48, 84]);
    for (let i = 0; i < slowFrames; i++) {
      await H((h, s) => {
        h.app.input.engaged = true;
        h.app.input.fire = !!s.fire;
        h.step(1 / 60);
        h.app.input.fire = false;
      }, { fire: fireAt.has(i) });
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
  }

  console.log(JSON.stringify({ phase, out, mp4, slow, size, fpsSample, errors, lock }, null, 2));
  }
} finally {
  await browser.close();
  server.stop();
}

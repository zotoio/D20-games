import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile, readFile, stat, rm } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Weapon-progression stills, a flamethrower clip, a 16 s gameplay clip with audio, and fps samples.
 * Usage: node scripts/capture-weapon-progression.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "docs/qa/weapon-progression");
const clipDir = path.join(root, "artifacts/tmp/weapon-progression");
await mkdir(out, { recursive: true });
await rm(clipDir, { recursive: true, force: true });
await mkdir(clipDir, { recursive: true });

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 10;
const CLIP_S = 12;
const SEED = 1977;
const PORT = Number(process.env.CAPTURE_PORT ?? 5194);

const server = await serve(PORT);
const browser = await launch();
const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=${SEED}`, { width: WIDTH, height: HEIGHT });
const H = (fn, arg) => hooks(page, fn, arg);

const paintHud = async (fps) => {
  await page.evaluate((n) => {
    const hud = document.querySelector(".fps");
    if (hud) {
      hud.hidden = false;
      hud.textContent = `${n} fps`;
    }
  }, fps);
};

const shot = async (name, fps = 0) => {
  if (fps) await paintHud(fps);
  await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 86, timeout: 120_000 });
};

const grant = (id) =>
  H((h, w) => {
    const g = h.app.game;
    if (!g.inventory.weapons.includes(w)) g.inventory.weapons.push(w);
    g.sys.arsenal.weapons.equip(w);
    g.inventory.ammo[w].mag = Math.max(g.inventory.ammo[w].mag, 12);
    if (w === "flame" || w === "hmg") g.inventory.ammo[w].mag = w === "flame" ? 90 : 80;
    g.inventory.ammo[w].reserve = Math.max(g.inventory.ammo[w].reserve, 48);
  }, id);

try {
  await waitScreen(page, "title");
  await H((h) => {
    h.settings({ quality: "ultra", shadows: true, startKit: "rifle", infiniteAmmo: true, autosave: 300, pursuit: 0, damageTaken: 0.2, gore: true, showFps: true, weather: "clear", grain: 0 });
    h.setSeed(1977);
  });
  await waitScreen(page, null, 300_000);
  await H((h) => {
    h.manual(true);
    h.setState({ time: 0.42, god: true });
    h.step(0.4);
  });

  const caches = await H((h) => h.app.game.stage.world.caches.map((c) => ({ id: c.id, weapon: c.weapon, x: c.x, y: c.y, z: c.z })));
  const hmg = caches.find((c) => c.weapon === "hmg");
  if (hmg) {
    await grant("pistol");
    await H((h) => h.step(0.85));
    await H((h, c) => {
      h.setState({ x: c.x - 4.5, z: c.z + 3.2, yaw: Math.atan2(-(c.x - (c.x - 4.5)), -(c.z - (c.z + 3.2))), pitch: -0.08, god: true });
      h.step(0.6);
    }, hmg);
    await shot("hmg-pickup-reveal");
  }

  for (const id of ["pistol", "hmg", "flame"]) {
    await grant(id);
    await H((h) => h.step(1.2));
    await shot(`${id}-idle`);
    await page.screenshot({
      path: path.join(out, `${id}-idle-close.jpg`),
      type: "jpeg",
      quality: 88,
      clip: { x: Math.round(WIDTH * 0.42), y: Math.round(HEIGHT * 0.32), width: Math.round(WIDTH * 0.56), height: Math.round(HEIGHT * 0.66) },
      timeout: 120_000,
    });
    await H((h, w) => {
      h.app.input.engaged = true;
      h.app.input.fire = true;
      h.step(w === "pistol" ? 0.08 : w === "flame" ? 0.55 : 0.45);
    }, id);
    await shot(`${id}-fire`);
    await page.screenshot({
      path: path.join(out, `${id}-fire-close.jpg`),
      type: "jpeg",
      quality: 88,
      clip: { x: Math.round(WIDTH * 0.42), y: Math.round(HEIGHT * 0.32), width: Math.round(WIDTH * 0.56), height: Math.round(HEIGHT * 0.66) },
      timeout: 120_000,
    });
    await H((h) => {
      h.app.input.fire = false;
    });
  }

  const palm = await H((h) => {
    const trees = h.app.game.stage.world.trees.filter((t) => t.kind === 2);
    const p = h.app.game.player;
    trees.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    const t = trees[0] ?? h.app.game.stage.world.trees[0];
    return t ? { x: t.x, y: t.y, z: t.z } : null;
  });

  await grant("flame");
  if (palm) {
    await H((h, t) => {
      h.setState({ x: t.x - 6, z: t.z + 2, yaw: Math.atan2(-(t.x - (t.x - 6)), -(t.z - (t.z + 2))), pitch: 0.08, god: true });
      h.step(0.4);
      h.app.game.sys.wildfire.igniteAt(t.x, t.z, "wood");
      h.app.input.engaged = true;
      h.app.input.fire = true;
      h.step(2.4);
      h.step(3.4);
      for (let i = 0; i < 6; i++) {
        const charred = [...h.app.game.sys.wildfire.trees.values()].some((s) => s.char > 0.45);
        if (charred) break;
        h.step(1);
      }
      h.app.game.inventory.ammo.flame.mag = 90;
      h.app.input.fire = true;
      h.step(0.45);
    }, palm);
    await shot("flamethrower-stream-grassfire-palm");
    await H((h) => {
      h.app.input.fire = false;
    });
    if (process.env.STILLS_ONLY !== "1") {
    const flameFrames = Math.round(8 * FPS);
    for (let i = 0; i < flameFrames; i++) {
      await H((h) => {
        h.app.input.engaged = true;
        h.app.input.fire = true;
        h.step(1 / FPS);
        h.app.input.fire = false;
      });
      const buf = await page.screenshot({ type: "jpeg", quality: 78, timeout: 120_000 });
      await writeFile(path.join(clipDir, `flame-${String(i).padStart(5, "0")}.jpg`), buf);
    }
    }
  }

  if (process.env.STILLS_ONLY === "1") {
    await writeFile(path.join(out, "fps.json"), JSON.stringify({ seed: SEED, caches, palm, stillsOnly: true, errors }, null, 2));
  } else {

  await H((h) => {
    h.app.audio?.hear?.((name, args) => {
      window.__WP_HEARD__ = window.__WP_HEARD__ ?? [];
      window.__WP_HEARD__.push({ name, args, f: window.__WP_FRAME__ ?? 0 });
    });
  }).catch(() => {});

  const heard = [];
  await page.evaluate(() => {
    window.__WP_HEARD__ = [];
    window.__WP_FRAME__ = 0;
    const audio = window.__GAME_TEST_HOOKS__.app.audio;
    const play = audio.play.bind(audio);
    audio.play = (name, ...args) => {
      window.__WP_HEARD__.push({ name, args, f: window.__WP_FRAME__ ?? 0 });
      return play(name, ...args);
    };
  });

  await grant("pistol");
  const frames = Math.round(CLIP_S * FPS);
  for (let i = 0; i < frames; i++) {
    const t = i / FPS;
    await page.evaluate((f) => {
      window.__WP_FRAME__ = f;
    }, i);
    if (i === 0) await grant("pistol");
    if (Math.abs(t - 3) < 1 / FPS) await grant("rifle");
    if (Math.abs(t - 6) < 1 / FPS) await grant("hmg");
    if (Math.abs(t - 10) < 1 / FPS) await grant("flame");
    await H((h, s) => {
      h.app.input.engaged = true;
      h.app.input.fire = s.fire;
      h.step(1 / FPS);
      h.app.input.fire = false;
    }, { fire: (t > 0.4 && t < 2.4) || (t > 3.2 && t < 5.4) || (t > 6.2 && t < 9.2) || (t > 10.2 && t < 14.4) });
    await paintHud(15);
    const buf = await page.screenshot({ type: "jpeg", quality: 78, timeout: 120_000 });
    await writeFile(path.join(clipDir, `${String(i).padStart(5, "0")}.jpg`), buf);
  }
  heard.push(...(await page.evaluate(() => window.__WP_HEARD__ ?? [])));

  const sampleFps = async (quality, width, height) => {
    const mobile = quality === "mobile";
    const ctx = await browser.newContext({
      viewport: { width, height },
      ...(mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : {}),
    });
    const p = await ctx.newPage();
    await p.goto(`${server.base}/play/?qa=1&seed=${SEED}`);
    await waitScreen(p, "title", 180_000);
    const HH = (fn, arg) => hooks(p, fn, arg);
    await HH((h, q) => {
      h.settings({ quality: q, shadows: q !== "mobile", startKit: "all", infiniteAmmo: true, autosave: 300, pursuit: 0, damageTaken: 0.2, gore: true, showFps: true, weather: "clear" });
      h.setSeed(1977);
    }, quality);
    await waitScreen(p, null, 300_000);
    await HH((h) => {
      h.setState({ time: 0.42, god: true });
      const g = h.app.game;
      g.sys.arsenal.weapons.equip("hmg");
      const palm = g.stage.world.trees.find((t) => t.kind === 2) ?? g.stage.world.trees[0];
      if (palm) g.sys.wildfire.igniteAt(palm.x, palm.z, "grass");
    });
    const sample = await p.evaluate(async () => {
      const h = window.__GAME_TEST_HOOKS__;
      h.app.input.engaged = true;
      const stamps = [];
      const start = performance.now();
      await new Promise((resolve) => {
        const tick = (now) => {
          stamps.push(now);
          h.app.input.fire = stamps.length % 2 === 0;
          if (now - start < 2800) requestAnimationFrame(tick);
          else {
            h.app.input.fire = false;
            resolve();
          }
        };
        requestAnimationFrame(tick);
      });
      const dts = [];
      for (let i = 1; i < stamps.length; i++) dts.push(stamps[i] - stamps[i - 1]);
      dts.sort((a, b) => a - b);
      const medianMs = dts[Math.floor(dts.length / 2)] ?? 0;
      return {
        quality: h.app.settings().quality,
        frames: stamps.length,
        medianMs,
        fps: medianMs ? 1000 / medianMs : 0,
        pacedFps: h.app.fpsNow ?? null,
        burning: h.app.game.sys.wildfire.grid.burning,
      };
    });
    await ctx.close();
    return sample;
  };

  const desktop = await sampleFps("ultra", 1280, 720);
  const mobile = await sampleFps("mobile", 844, 390);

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
          audio.play(e.name, ...(e.args ?? []));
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
  const flameMp4 = path.join(out, "flamethrower.mp4");
  const playMp4 = path.join(out, "gameplay.mp4");
  const ff = process.env.FFMPEG ?? "ffmpeg";
  const encode = async (dest, pattern = "%05d.jpg", seconds = CLIP_S) => {
    const args = [
      "-y", "-loglevel", "error",
      "-framerate", String(FPS), "-i", path.join(clipDir, pattern),
      "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", wav,
      "-c:v", "libx264", "-preset", "fast", "-crf", "30", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart",
      "-t", String(seconds),
      dest,
    ];
    const [code] = await once(spawn(ff, args, { stdio: "inherit" }), "close");
    if (code) throw new Error(`ffmpeg stopped with ${code}`);
    const size = (await stat(dest)).size;
    if (size > 10e6) {
      const tighter = dest.replace(/\.mp4$/, "-small.mp4");
      const [code2] = await once(spawn(ff, ["-y", "-loglevel", "error", "-i", dest, "-c:v", "libx264", "-preset", "fast", "-crf", "32", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", tighter], { stdio: "inherit" }), "close");
      if (code2) throw new Error(`ffmpeg recompress stopped with ${code2}`);
      await writeFile(dest, await readFile(tighter));
      await rm(tighter, { force: true });
    }
  };
  await encode(playMp4);
  await encode(flameMp4, "flame-%05d.jpg", 8);

  const report = {
    seed: SEED,
    caches,
    palm,
    fps: { desktop, mobile, host: "software SwiftShader; this VM has no RTX 4090" },
    heard: heard.length,
    errors,
  };
  await writeFile(path.join(out, "fps.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  }
} finally {
  await browser.close();
  server.stop();
}

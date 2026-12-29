import { mkdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright";
import { ARGS, hooks, open, serve, waitScreen } from "./lib.mjs";

/**
 * RTX 4090 60 fps capture of every surface that shows a person running.
 *
 * Usage:
 *   QA_GPU=1 node scripts/capture-run-anim.mjs before
 *   QA_GPU=1 node scripts/capture-run-anim.mjs after
 *
 * Headed Chrome stays on screen without taking keyboard focus. Frames are
 * stepped at 1/60 s so the MP4 is a true 60 fps clip.
 */
const stage = process.argv[2] === "after" ? "after" : "before";
const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa/run-anim", stage);
const framesRoot = path.join(root, "artifacts/run-anim", stage);
await mkdir(outDir, { recursive: true });
await mkdir(framesRoot, { recursive: true });

const ffmpeg = process.env.FFMPEG ?? "/home/andrewv/git/helios-drift-film/games/helios-drift/artifacts/tmp/bin/ffmpeg";
const port = Number(process.env.CAPTURE_PORT ?? 5318);
const server = await serve(port);
const executablePath = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";

let browser;
try {
  browser = await chromium.launch({
    headless: false,
    timeout: 30000,
    args: [
      ...ARGS,
      "--enable-gpu",
      "--use-angle=vulkan",
      "--mute-audio",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-infobars",
      "--no-sandbox",
      "--ozone-platform=x11",
      "--window-position=48,48",
    ],
    executablePath,
  });
} catch (err) {
  server.stop();
  throw err;
}

async function boot(width, height, mobile = false) {
  const { ctx, page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, {
    width,
    height,
    ...(mobile ? { hasTouch: true, isMobile: true, userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36" } : {}),
  });
  const cdp = await page.context().newCDPSession(page);
  const bootError = await page.evaluate(() => document.body?.textContent ?? "").catch(() => "");
  if (/could not start|did not provide WebGL/i.test(bootError)) {
    throw new Error(`game failed to boot: ${bootError.slice(0, 240)}`);
  }
  try {
    await waitScreen(page, "title", 180_000);
  } catch (err) {
    const dump = await page.evaluate(() => ({
      href: location.href,
      hooks: !!window.__GAME_TEST_HOOKS__,
      screen: window.__GAME_TEST_HOOKS__?.app?.screen ?? null,
      busy: window.__GAME_TEST_HOOKS__?.app?.busy ?? null,
      text: document.body?.textContent?.slice(0, 300) ?? "",
    })).catch((e) => ({ evalError: String(e) }));
    console.error("[boot]", dump, errors);
    throw err;
  }
  await hooks(page, (h, phone) => {
    h.settings({
      quality: phone ? "medium" : "ultra",
      autoScale: false,
      weather: "clear",
      grass: 0,
      shadows: !phone,
      startKit: "all",
      infiniteAmmo: true,
      grain: 0,
      fringe: 0,
      showClock: false,
    });
    h.setSeed(1977, "skirmish", true);
  }, mobile);
  await waitScreen(page, null, 300_000);
  await hooks(page, (h) => h.manual(true));
  await hooks(page, (h) => {
    const sp = h.app.stage.world.spawn;
    h.app.game.sys.garage.leave();
    h.setState({ x: sp.x + 8, z: sp.z + 10, yaw: 0.4, pitch: 0.02, time: 0.36, god: true });
    h.step(0.4, true);
  });
  return { ctx, page, cdp, errors };
}

async function grab(cdp, file) {
  const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
  await writeFile(file, Buffer.from(data, "base64"));
}

async function encode(frameDir, mp4, fps = 60) {
  const r = spawnSync(
    ffmpeg,
    ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(frameDir, "f%04d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", mp4],
    { encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(`ffmpeg failed for ${mp4}: ${r.stderr}`);
}

async function record(page, cdp, name, seconds, setup, tick) {
  const dir = path.join(framesRoot, name);
  await mkdir(dir, { recursive: true });
  if (setup) await hooks(page, setup);
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    if (tick) await hooks(page, tick, i);
    else await hooks(page, (h) => h.step(1 / 60, true));
    await grab(cdp, path.join(dir, `f${String(i).padStart(4, "0")}.jpg`));
  }
  const mp4 = path.join(outDir, `${name}.mp4`);
  await encode(dir, mp4, 60);
  console.log(`[${stage}] ${name}.mp4 (${n} frames)`);
  return mp4;
}

const notes = { stage, gpu: "", clips: [], diagnostics: {} };

try {
  const desk = await boot(1280, 720, false);
  notes.gpu = await hooks(desk.page, (h) => {
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  console.log(`[${stage}] GPU: ${notes.gpu}`);

  await record(
    desk.page,
    desk.cdp,
    "fp-walk",
    3.2,
    (h) => {
      h.app.hud.root.style.opacity = "1";
      h.app.game.stage.showView = true;
      h.hold("forward", true);
    },
    (h) => h.step(1 / 60, true),
  );
  await hooks(desk.page, (h) => h.hold("forward", false));
  await hooks(desk.page, (h) => h.step(0.3, true));

  await record(
    desk.page,
    desk.cdp,
    "fp-sprint",
    3.2,
    (h) => {
      h.hold("forward", true);
      h.hold("sprint", true);
    },
    (h) => h.step(1 / 60, true),
  );
  notes.diagnostics.fpSprint = await hooks(desk.page, (h) => h.getDiagnostics());
  await hooks(desk.page, (h) => {
    h.hold("forward", false);
    h.hold("sprint", false);
  });

  await record(
    desk.page,
    desk.cdp,
    "tp-side-run",
    3.4,
    (h) => {
      const g = h.app.game;
      h.app.hud.root.style.opacity = "0";
      g.stage.showView = false;
      const bots = g.sys.skirmish.bots.filter((b) => b.alive);
      const bot = bots[0];
      if (!bot) return;
      const sp = g.stage.world.spawn;
      bot.x = sp.x + 4;
      bot.z = sp.z + 2;
      bot.y = g.stage.collision.groundAt(bot.x, bot.z, 1e4, 0);
      bot.yaw = 0.15;
      bot.vx = -Math.sin(bot.yaw) * 6.2;
      bot.vz = -Math.cos(bot.yaw) * 6.2;
    },
    (h) => {
      const g = h.app.game;
      const bots = g.sys.skirmish.bots.filter((b) => b.alive);
      const bot = bots.sort((a, b) => Math.hypot(a.vx, a.vz) - Math.hypot(b.vx, b.vz)).at(-1) ?? bots[0];
      if (bot) {
        bot.yaw = 0.15;
        bot.vx = -Math.sin(bot.yaw) * 6.2;
        bot.vz = -Math.cos(bot.yaw) * 6.2;
      }
      h.step(1 / 60, false);
      if (bot) {
        const sideX = Math.cos(bot.yaw);
        const sideZ = -Math.sin(bot.yaw);
        g.stage.camera.position.set(bot.x + sideX * 2.8, bot.y + 1.05, bot.z + sideZ * 2.8);
        g.stage.camera.lookAt(bot.x, bot.y + 0.92, bot.z);
        g.stage.camera.updateMatrixWorld(true);
      }
      g.stage.showView = false;
      g.stage.render();
    },
  );

  const slow = spawnSync(
    ffmpeg,
    ["-y", "-loglevel", "error", "-i", path.join(outDir, "tp-side-run.mp4"), "-filter:v", "setpts=2*PTS", "-r", "60", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", path.join(outDir, "tp-side-run-slow.mp4")],
    { encoding: "utf8" },
  );
  if (slow.status !== 0) throw new Error(`slow-mo encode failed: ${slow.stderr}`);
  console.log(`[${stage}] tp-side-run-slow.mp4`);

  await desk.ctx.close();

  const phone = await boot(390, 844, true);
  await hooks(phone.page, (h) => {
    h.app.input.enableTouch();
    h.hold("forward", true);
    h.hold("sprint", true);
  });
  await record(phone.page, phone.cdp, "mobile-fp-sprint", 2.8, null, (h) => h.step(1 / 60, true));
  notes.diagnostics.mobile = await hooks(phone.page, (h) => h.getDiagnostics());
  notes.errors = [...desk.errors, ...phone.errors];
  await phone.ctx.close();

  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(notes, null, 2));
} finally {
  await browser.close();
  server.stop();
}

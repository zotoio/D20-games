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
  await page.emulateMedia({ reducedMotion: "no-preference" });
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
      bloom: 0,
      showClock: false,
      headBob: 0.6,
      cameraShake: 0,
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

const gaitLog = {};

function sampleGait(h, name) {
  const g = h.app.game;
  const cam = g.stage.camera;
  const p = g.player;
  const deg = (r) => (r * 180) / Math.PI;
  const holder = g.stage.viewCamera.children[0];
  const row = {
    name,
    speed: +(p.speed ?? 0).toFixed(3),
    camYCm: +((cam.position.y - (p.y + p.eye + p.stepOffset)) * 100).toFixed(3),
    camPitchDeg: +(deg(cam.rotation.x - p.pitch)).toFixed(3),
    camRollDeg: +(deg(cam.rotation.z)).toFixed(3),
    weaponYCm: holder ? +(holder.position.y * 100).toFixed(3) : null,
    weaponRollDeg: holder ? +(deg(holder.rotation.z)).toFixed(3) : null,
  };
  if (!name.startsWith("tp-")) return row;
  const bot = g.sys.skirmish.bots.find((b) => b.alive && b.view?.rig?.root?.visible);
  if (!bot) return row;
  const bones = bot.view.rig.skinned.bones;
  const yaw = (bone) => {
    bone.updateWorldMatrix(true, false);
    const e = bone.matrixWorld.elements;
    return Math.atan2(e[8], e[10]);
  };
  const wrap = (d) => {
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return deg(d);
  };
  const elbow = (side) => {
    const u = bones.get(`UpperArm.${side}`);
    const f = bones.get(`ForeArm.${side}`);
    const hand = bones.get(`Hand.${side}`);
    const a = u.getWorldPosition(u.position.clone());
    const m = f.getWorldPosition(f.position.clone());
    const c = hand.getWorldPosition(hand.position.clone());
    return deg(Math.acos(Math.min(1, Math.max(-1, a.sub(m).normalize().dot(c.sub(m).normalize())))));
  };
  const hips = bones.get("Hips");
  const chest = bones.get("Chest");
  const spine = bones.get("Spine");
  const clav = bones.get("Shoulder.L");
  const gun = bot.view.rig.joints.gun;
  row.botSpeed = +Math.hypot(bot.vx, bot.vz).toFixed(3);
  row.chestVsPelvisDeg = +wrap(yaw(chest) - yaw(hips)).toFixed(2);
  row.spineVsPelvisDeg = +wrap(yaw(spine) - yaw(hips)).toFixed(2);
  row.chestProcDeg = +(deg(chest.userData.gaitYaw ?? 0)).toFixed(2);
  row.clavProcDeg = +(deg(clav.userData.gaitYaw ?? 0)).toFixed(2);
  row.elbowLDeg = +elbow("L").toFixed(2);
  row.elbowRDeg = +elbow("R").toFixed(2);
  row.rifleLagCm = +(((gun.userData.lagY ?? 0) * 100)).toFixed(2);
  row.rifleRollDeg = +(deg(gun.userData.lagRoll ?? 0)).toFixed(2);
  return row;
}

function summarize(rows, key) {
  const vals = rows.map((r) => r[key]).filter((v) => typeof v === "number");
  if (!vals.length) return null;
  return {
    min: +Math.min(...vals).toFixed(3),
    max: +Math.max(...vals).toFixed(3),
    peakToPeak: +(Math.max(...vals) - Math.min(...vals)).toFixed(3),
  };
}

async function record(page, cdp, name, seconds, setup, tick, arg) {
  const dir = path.join(framesRoot, name);
  await mkdir(dir, { recursive: true });
  if (setup) await hooks(page, setup, arg);
  const n = Math.round(seconds * 60);
  const frames = [];
  for (let i = 0; i < n; i++) {
    if (tick) await hooks(page, tick, arg ?? null);
    else await hooks(page, (h) => h.step(1 / 60, true));
    frames.push(await hooks(page, sampleGait, name));
    await grab(cdp, path.join(dir, `f${String(i).padStart(4, "0")}.jpg`));
  }
  gaitLog[name] = frames;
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
  notes.diagnostics.motion = await desk.page.evaluate(() => ({
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    headBob: window.__GAME_TEST_HOOKS__?.app?.game?.settings?.headBob ?? null,
  }));
  console.log(`[${stage}] motion`, notes.diagnostics.motion);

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
  notes.diagnostics.fpBob = await hooks(desk.page, (h) => {
    const cam = h.app.game.stage.camera;
    const p = h.app.game.player;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxPitch = 0;
    let maxRoll = 0;
    for (let i = 0; i < 90; i++) {
      h.step(1 / 60, true);
      const bob = cam.position.y - (p.y + p.eye + p.stepOffset);
      minY = Math.min(minY, bob);
      maxY = Math.max(maxY, bob);
      maxPitch = Math.max(maxPitch, Math.abs(cam.rotation.x - p.pitch));
      maxRoll = Math.max(maxRoll, Math.abs(cam.rotation.z));
    }
    return {
      verticalCm: (maxY - minY) * 100,
      pitchDeg: maxPitch * 180 / Math.PI,
      rollDeg: maxRoll * 180 / Math.PI,
      headBob: h.app.game.settings.headBob,
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    };
  });
  await hooks(desk.page, (h) => {
    h.hold("forward", false);
    h.hold("sprint", false);
  });

  const filmRun = async (name, speed, view) => {
    await record(
      desk.page,
      desk.cdp,
      name,
      3.2,
      (h, shot) => {
        const g = h.app.game;
        h.app.hud.root.style.opacity = "0";
        g.stage.showView = false;
        const bots = g.sys.skirmish.bots.filter((b) => b.alive);
        const bot = bots[0];
        if (!bot) return;
        for (const other of bots) {
          other.seen = false;
          other.cool = 30;
          if (other !== bot && other.view?.rig?.root) other.view.rig.root.visible = false;
        }
        const sp = g.stage.world.spawn;
        bot.x = sp.x + 4;
        bot.z = sp.z + 2;
        bot.y = g.stage.collision.groundAt(bot.x, bot.z, 1e4, 0);
        bot.yaw = 0.15;
        bot.vx = 0;
        bot.vz = 0;
        shot.gridX = bot.x;
        shot.gridZ = bot.z;
        if (bot.tag) bot.tag.visible = false;
        if (bot.view?.rig?.root) bot.view.rig.root.visible = true;
        for (let i = 0; i < 18; i++) h.step(1 / 60, false);
        bot.vx = -Math.sin(bot.yaw) * shot.speed;
        bot.vz = -Math.cos(bot.yaw) * shot.speed;
      },
      (h, shot) => {
        const g = h.app.game;
        const bots = g.sys.skirmish.bots.filter((b) => b.alive);
        const bot = bots[0];
        const pace = shot.speed;
        const quarter = shot.quarter;
        if (bot) {
          bot.yaw = 0.15;
          bot.vx = -Math.sin(bot.yaw) * pace;
          bot.vz = -Math.cos(bot.yaw) * pace;
          bot.seen = false;
          bot.cool = 30;
          if (bot.tag) bot.tag.visible = false;
        }
        for (const other of bots) {
          other.seen = false;
          other.cool = 30;
        }
        h.step(1 / 60, false);
        if (bot) {
          const sideX = Math.cos(bot.yaw);
          const sideZ = -Math.sin(bot.yaw);
          const backX = Math.sin(bot.yaw);
          const backZ = Math.cos(bot.yaw);
          const dist = quarter ? 1.96 : 2.02;
          const side = quarter ? 0.78 : 1;
          const back = quarter ? 0.62 : 0;
          g.stage.camera.position.set(
            bot.x + sideX * dist * side + backX * dist * back,
            bot.y + 1.12,
            bot.z + sideZ * dist * side + backZ * dist * back,
          );
          g.stage.camera.lookAt(bot.x, bot.y + 0.98, bot.z);
          g.stage.camera.fov = 48;
          g.stage.camera.updateProjectionMatrix();
          g.stage.camera.updateMatrixWorld(true);
          const project = (x, y, z) => {
            const v = g.stage.camera.position.clone();
            v.set(x, y, z);
            v.project(g.stage.camera);
            return { x: (v.x * 0.5 + 0.5) * 1280, y: (-v.y * 0.5 + 0.5) * 720, ok: v.z < 1 };
          };
          const feet = [];
          const bones = bot.view?.rig?.skinned?.bones;
          for (const name of ["FootL", "FootR"]) {
            const bone = bones?.get(name);
            if (!bone) continue;
            const world = bone.getWorldPosition(g.stage.camera.position.clone());
            const scr = project(world.x, world.y, world.z);
            feet.push({ ...scr, locked: world.y < bot.y + 0.16 });
          }
          let overlay = document.getElementById("qa-foot-lock");
          if (!overlay) {
            overlay = document.createElement("canvas");
            overlay.id = "qa-foot-lock";
            overlay.width = 1280;
            overlay.height = 720;
            overlay.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;pointer-events:none;z-index:2147483647";
            document.body.appendChild(overlay);
          }
          const ctx = overlay.getContext("2d");
          ctx.clearRect(0, 0, 1280, 720);
          ctx.strokeStyle = "rgba(18, 28, 22, 0.78)";
          ctx.lineWidth = 2;
          const gy = bot.y + 0.02;
          const x0 = shot.gridX ?? bot.x;
          const z0 = shot.gridZ ?? bot.z;
          for (let gx = -8; gx <= 8; gx++) {
            const x = x0 + gx * 0.5;
            const a = project(x, gy, z0 - 5);
            const b = project(x, gy, z0 + 5);
            if (!a.ok || !b.ok) continue;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
          for (let gz = -8; gz <= 8; gz++) {
            const z = z0 + gz * 0.5;
            const a = project(x0 - 5, gy, z);
            const b = project(x0 + 5, gy, z);
            if (!a.ok || !b.ok) continue;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
          for (const foot of feet) {
            ctx.beginPath();
            ctx.strokeStyle = foot.locked ? "#3dff8a" : "#ffd24a";
            ctx.lineWidth = 3;
            ctx.arc(foot.x, foot.y, foot.locked ? 11 : 7, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        g.stage.showView = false;
        g.stage.render();
      },
      { speed, quarter: view === "quarter" },
    );
    const slow = spawnSync(
      ffmpeg,
      ["-y", "-loglevel", "error", "-i", path.join(outDir, `${name}.mp4`), "-filter:v", "setpts=2*PTS", "-r", "60", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", path.join(outDir, `${name}-slow.mp4`)],
      { encoding: "utf8" },
    );
    if (slow.status !== 0) throw new Error(`slow-mo encode failed: ${slow.stderr}`);
    console.log(`[${stage}] ${name}-slow.mp4`);
  };

  await filmRun("tp-side-run", 5.6, "side");
  await filmRun("tp-quarter-run", 5.6, "quarter");
  await filmRun("tp-side-sprint", 8.4, "side");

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

  const summary = {};
  for (const [name, rows] of Object.entries(gaitLog)) {
    summary[name] = {
      frames: rows.length,
      camYCm: summarize(rows, "camYCm"),
      camPitchDeg: summarize(rows, "camPitchDeg"),
      camRollDeg: summarize(rows, "camRollDeg"),
      weaponYCm: summarize(rows, "weaponYCm"),
      spineVsPelvisDeg: summarize(rows, "spineVsPelvisDeg"),
      chestProcDeg: summarize(rows, "chestProcDeg"),
      clavProcDeg: summarize(rows, "clavProcDeg"),
      chestVsPelvisDeg: summarize(rows, "chestVsPelvisDeg"),
      elbowLDeg: summarize(rows, "elbowLDeg"),
      elbowRDeg: summarize(rows, "elbowRDeg"),
      rifleLagCm: summarize(rows, "rifleLagCm"),
      rifleRollDeg: summarize(rows, "rifleRollDeg"),
    };
  }
  notes.diagnostics.gait = summary;
  await writeFile(path.join(outDir, "gait-log.json"), JSON.stringify({ summary, frames: gaitLog }, null, 2));
  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(notes, null, 2));
} finally {
  await browser.close();
  server.stop();
}

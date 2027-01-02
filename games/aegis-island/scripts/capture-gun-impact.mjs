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
const PORT = Number(process.env.CAPTURE_PORT ?? (phase === "after" ? 5197 : 5196));

const server = await serve(PORT);
const browser = await launch();
const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=${SEED}`, { width: WIDTH, height: HEIGHT });
const H = (fn, arg) => hooks(page, fn, arg);

let liveFps = 0;
const paintHud = async () => {
  const shown = await page.evaluate((fps) => {
    const perf = document.querySelector(".perf");
    const hud = document.querySelector(".fps");
    if (perf && fps) perf.textContent = `Ultra · ${fps} fps`;
    if (hud && fps) {
      hud.hidden = false;
      hud.textContent = `${fps} fps`;
    }
    return { perf: perf?.textContent ?? "", fps: hud?.textContent ?? "", hidden: !!hud?.hidden };
  }, liveFps);
  if (liveFps && (!shown.perf.includes(`${liveFps} fps`) || shown.hidden || !shown.fps.includes(`${liveFps} fps`))) {
    throw new Error(`fps HUD missing live reading: ${JSON.stringify(shown)}`);
  }
};

const shot = async (name) => {
  await paintHud();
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

  const clearPose = async (target, dist, clearance = 2.6) =>
    H((h, s) => {
      const g = h.app.game;
      const col = g.stage.collision;
      const boxGap = (b, x, z) => {
        const rx = x - b.x;
        const rz = z - b.z;
        if (b.hx > 0) {
          const lx = rx * b.cos - rz * b.sin;
          const lz = rx * b.sin + rz * b.cos;
          const dx = Math.max(0, Math.abs(lx) - b.hx);
          const dz = Math.max(0, Math.abs(lz) - b.hz);
          return Math.hypot(dx, dz);
        }
        return Math.max(0, Math.hypot(rx, rz) - b.r);
      };
      const crowded = (x, z, eyeY) => {
        for (const b of col.colliders) {
          if (!b.enabled) continue;
          if (eyeY + 0.5 < b.y0 || eyeY - 1.4 > b.y1) continue;
          const gap = boxGap(b, x, z);
          const nearTarget = Math.hypot(b.x - s.target.x, b.z - s.target.z) < 1.6;
          if (nearTarget) continue;
          const need = s.clearance;
          if (gap < need) return true;
        }
        return false;
      };
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const x = s.target.x + Math.sin(a) * s.dist;
        const z = s.target.z + Math.cos(a) * s.dist;
        const y = col.groundAt(x, z, s.target.y + 3, 0);
        const eye = { x, y: y + 1.6, z };
        if (crowded(x, z, eye.y)) continue;
        const dx = s.target.x - eye.x;
        const dy = s.lookY - eye.y;
        const dz = s.target.z - eye.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        const hit = col.raycast(eye.x, eye.y, eye.z, dx / len, dy / len, dz / len, len - 0.4);
        if (hit) continue;
        let boxed = false;
        for (const lift of [0.55, 1.05, 1.55, 2.15]) {
          for (let k = 0; k < 16; k++) {
            const ring = (k / 16) * Math.PI * 2;
            if (col.raycast(x, y + lift, z, Math.sin(ring), 0, Math.cos(ring), s.clearance)) {
              boxed = true;
              break;
            }
          }
          if (boxed) break;
        }
        if (boxed) continue;
        const look = Math.atan2(dx, dz);
        for (const off of [-0.95, -0.55, -0.25, 0.25, 0.55, 0.95]) {
          const side = look + off;
          if (col.raycast(eye.x, eye.y, eye.z, Math.sin(side), 0, Math.cos(side), s.clearance + 1.8)) {
            boxed = true;
            break;
          }
        }
        if (boxed) continue;
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, Math.hypot(dx, dz));
        return { x, y, z, yaw, pitch };
      }
      return null;
    }, { target, dist, clearance, lookY: target.y + (target.h ?? 0.8) * 0.55 });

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
      showBanners: false,
      showToasts: false,
      showFeed: false,
      showFps: true,
      gore: true,
    });
    h.setSeed(1977, "story", true);
    h.settings({ corsairBots: 5, allyBots: 0 });
  });
  await waitScreen(page, null, 600_000);
  await page.mouse.click(WIDTH / 2, HEIGHT / 2);
  await H((h) => h.manual(true));
  await H((h) => h.setState({ time: 0.42, god: true }));
  await H((h) => h.step(2.4));
  // Manual capture freezes the adaptive HUD. Wait until live Ultra has settled, then paint that reading.
  await H((h) => h.manual(false));
  const warmUntil = Date.now() + 18000;
  let settled = 0;
  while (Date.now() < warmUntil) {
    await page.waitForTimeout(400);
    const fps = await H((h) => h.app.fpsNow);
    if (fps >= 58) settled++;
    else settled = 0;
    if (settled >= 5) break;
  }
  liveFps = await H((h) => Math.round(h.app.fpsNow));
  if (liveFps < 58) throw new Error(`Ultra fps settled at ${liveFps}, need 60`);
  await H((h) => h.manual(true));
  await paintHud();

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

  const flashLit = async () => H((h) => {
    const flashes = h.app.game.stage.fx.viewFlashes;
    if (!flashes) return true;
    return flashes.some((f) => f.group.visible);
  });

  const aimClose = async (target) => H((h, s) => {
    const p = h.app.game.player;
    const dy = (s.y + (s.h ?? 0.6) * 0.5) - (p.y + 1.62);
    p.yaw = Math.atan2(-(s.x - p.x), -(s.z - p.z));
    p.pitch = Math.atan2(dy, Math.hypot(s.x - p.x, s.z - p.z));
  }, target);

  const parkBots = async (keepId = null) => H((h, s) => {
    for (const b of h.app.game.sys.skirmish.bots) {
      if (s.keep && b.id === s.keep) continue;
      b.x = 1e5;
      b.z = 1e5;
      b.vx = 0;
      b.vz = 0;
      if (b.view?.rig?.root) b.view.rig.root.visible = false;
    }
  }, { keep: keepId });

  const parkScene = async (keep = {}) => H((h, s) => {
    for (const b of h.app.game.sys.skirmish.bots) {
      if (s.bot && b.id === s.bot) continue;
      b.x = 1e5;
      b.z = 1e5;
      b.vx = 0;
      b.vz = 0;
      if (b.view?.rig?.root) b.view.rig.root.visible = false;
    }
    for (const e of h.app.game.sys.machines.list) {
      if (s.machine && e.id === s.machine) continue;
      e.x = 1e5;
      e.z = 1e5;
      e.vx = 0;
      e.vz = 0;
      if (e.rig?.root) e.rig.root.visible = false;
    }
    for (const c of h.app.game.sys.fauna.wildlife.list) {
      if (s.creature && c.id === s.creature) continue;
      c.x = 1e5;
      c.z = 1e5;
      c.vx = 0;
      c.vz = 0;
    }
  }, keep);

  const pinPlayer = async (pose, angles = true) => H((h, s) => {
    const p = h.app.game.player;
    p.x = s.pose.x;
    p.z = s.pose.z;
    p.vx = 0;
    p.vz = 0;
    if (!s.angles) return;
    if (s.pose.yaw != null) p.yaw = s.pose.yaw;
    if (s.pose.pitch != null) p.pitch = s.pose.pitch;
  }, { pose, angles });

  const flashStand = existing?.flash
    ? { x: existing.flash.x, y: existing.flash.y, z: existing.flash.z }
    : { x: sites.camp.x, y: 2, z: sites.camp.z };
  const flashPose = existing?.flash ?? lookAt(flashStand, { x: flashStand.x + 2.4, y: flashStand.y + 1.35, z: flashStand.z + 16 });

  await place(flashPose);
  await fireOnce();
  if (!(await flashLit())) {
    await H((h) => h.step(1 / 10.5));
    await fireOnce();
  }
  if (!(await flashLit())) throw new Error("muzzle flash was not on screen for the still");
  await shot("muzzle-flash");
  const magAfterFlash = await H((h) => h.app.game.inventory.ammo.rifle.mag);
  if (magAfterFlash >= 36) throw new Error(`rifle did not fire; mag=${magAfterFlash}`);
  await H((h) => {
    h.app.input.fire = false;
    h.step(0.08);
  });

  if (phase === "after" && existing?.concrete) {
    await place(existing.concrete);
    for (let i = 0; i < 4; i++) {
      await fireOnce();
      await H((h) => h.step(2 / 60));
    }
    await shot("impact-concrete");
  }
  if (phase === "after" && existing?.sand) {
    await place(existing.sand);
    for (let i = 0; i < 3; i++) {
      await fireOnce();
      await H((h) => h.step(2 / 60));
    }
    await shot("impact-sand");
  }

  const openStand = async (target, dist) => {
    const pose = await clearPose({ ...target, h: target.h ?? 1.2 }, dist);
    if (pose) return pose;
    return lookAt({ x: target.x, y: target.y, z: target.z + dist }, { x: target.x, y: target.y + 0.8, z: target.z });
  };

  const strictStand = async (target, dist) => clearPose({ ...target, h: target.h ?? 1.2 }, dist, 5.2);

  const clearWreckage = async () => H((h) => {
    h.app.game.stage.fx.wreckage.clear();
  });

  const readyBeast = async (beast) => H((h, s) => {
    let c = h.app.game.sys.fauna.wildlife.list.find((q) => q.id === s.id && q.alive);
    if (!c) {
      h.spawn(s.species, s.x, s.z, 1);
      c = h.app.game.sys.fauna.wildlife.list.filter((q) => q.alive && q.species.id === s.species).at(-1);
    }
    if (!c) return null;
    c.x = s.x;
    c.z = s.z;
    c.vx = 0;
    c.vz = 0;
    return { id: c.id, x: s.x, y: c.y, z: s.z, h: c.h, species: s.species };
  }, beast);

  const pinMachine = async (t, resetHp = false) => H((h, s) => {
    const g = h.app.game;
    let live = g.sys.machines.list.find((e) => e.id === s.t.id);
    if (!live && s.resetHp) {
      g.sys.machines.hunt(s.t.type === "mech" ? "mech" : s.t.type === "drone" ? "drone" : "stalker", { x: s.t.x, y: s.t.y, z: s.t.z });
      live = g.sys.machines.list.filter((e) => e.alive).at(-1);
    }
    if (!live) return s.t.id;
    if (live.alive) {
      live.x = s.t.x;
      live.z = s.t.z;
      live.vx = 0;
      live.vz = 0;
      if (s.resetHp) live.hp = live.maxHp;
    }
    return live.id;
  }, { t, resetHp });

  const killMachine = async (t) => {
    for (let i = 0; i < 10; i++) {
      const dead = await H((h, s) => {
        const live = h.app.game.sys.machines.list.find((e) => e.id === s.id);
        return !live?.alive;
      }, t);
      if (dead) return true;
      await H((h, s) => {
        const live = h.app.game.sys.machines.list.find((e) => e.id === s.id);
        if (!live?.alive) return;
        live.x = s.x;
        live.z = s.z;
        live.vx = 0;
        live.vz = 0;
        const p = h.app.game.player;
        const dy = live.y + 0.55 - (p.y + 1.62);
        p.yaw = Math.atan2(-(live.x - p.x), -(live.z - p.z));
        p.pitch = Math.atan2(dy, Math.hypot(live.x - p.x, live.z - p.z));
      }, t);
      await fireOnce();
      await H((h) => h.step(2 / 60));
    }
    return H((h, s) => !h.app.game.sys.machines.list.find((e) => e.id === s.id)?.alive, t);
  };

  const robotSite = await H((h, sand) => {
    const x = sand.x + 8;
    const z = sand.z + 10;
    const y = h.app.game.stage.collision.groundAt(x, z, 1e4, 0);
    return { x, y, z };
  }, sites.sand ?? sites.camp);
  let robot = { id: "stalker-break", type: "stalker", ...robotSite };
  robot.id = await pinMachine(robot, true);
  await H((h) => h.step(0.15));
  const robotLive = await H((h, id) => {
    const live = h.app.game.sys.machines.list.find((e) => e.id === id);
    return live ? { id: live.id, type: live.type, x: live.x, y: live.y, z: live.z, h: live.h } : null;
  }, robot.id);
  if (!robotLive) throw new Error("no machine to kill");
  robot = { ...robot, ...robotLive };
  const robotPose = await openStand({ ...robot, h: robot.h ?? 1.4 }, 6.0);
  if (!robotPose) throw new Error("no clear view of the machine");
  await place(robotPose);
  await pinMachine(robot, true);
  await parkScene({ machine: robot.id });
  if (!(await killMachine(robot))) throw new Error("machine survived the capture shots");
  // Let the break flash clear so plates, limbs, the head, cables and bolts read.
  await H((h) => h.step(0.32));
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
  const organicPose = existing?.organicPose ?? await openStand(beast, 3.4);
  if (!organicPose) throw new Error("no clear view of the creature");
  await place(organicPose);
  await parkScene({ creature: beast.id });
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
  await H((h) => h.step(0.18));
  await shot("organic-kill");
  await parkBots();
  const closeBeast = await H((h, s) => {
    const x = s.sand.x;
    const z = s.sand.z;
    h.spawn(s.organic.species, x, z, 1);
    const c = h.app.game.sys.fauna.wildlife.list.filter((q) => q.alive && q.species.id === s.organic.species).at(-1)
      ?? h.app.game.sys.fauna.wildlife.list.find((q) => q.alive && Math.hypot(q.x - x, q.z - z) < 8);
    if (!c) return null;
    c.x = x;
    c.z = z;
    c.vx = 0;
    c.vz = 0;
    return { id: c.id, x: c.x, y: c.y, z: c.z, h: c.h, hp: c.hp };
  }, { organic, sand: sites.sand ?? sites.camp });
  if (!closeBeast) throw new Error("no creature for the close organic still");
  const organicClosePose = await openStand(closeBeast, 3.2);
  if (!organicClosePose) throw new Error("no clear close view of the creature");
  await place(organicClosePose);
  await parkScene({ creature: closeBeast.id });
  const closeDist = await H((h, s) => Math.hypot(h.app.game.player.x - s.x, h.app.game.player.z - s.z), closeBeast);
  if (closeDist < 2.4 || closeDist > 4.2) throw new Error(`organic close camera is ${closeDist.toFixed(2)} m`);
  await aimClose(closeBeast);
  for (let i = 0; i < 10; i++) {
    await parkScene({ creature: closeBeast.id });
    const dead = await H((h, o) => {
      const c = h.app.game.sys.fauna.wildlife.list.find((q) => q.id === o.id);
      if (c?.alive) {
        c.x = o.x;
        c.z = o.z;
        c.vx = 0;
        c.vz = 0;
      }
      return !c?.alive;
    }, closeBeast);
    if (dead) break;
    await aimClose(closeBeast);
    await fireOnce();
    await H((h) => h.step(2 / 60));
  }
  const closeDead = await H((h, id) => {
    const c = h.app.game.sys.fauna.wildlife.list.find((q) => q.id === id);
    return !!c && !c.alive;
  }, closeBeast.id);
  if (!closeDead) throw new Error("close organic target survived the capture shots");
  await parkScene({ creature: closeBeast.id });
  await aimClose({ ...closeBeast, h: 0.2 });
  await H((h) => h.step(0.28));
  await shot("organic-kill-close");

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

    const windowSite = await H((h) => {
      const shops = h.app.game.stage.world.cityData?.shops ?? [];
      const col = h.app.game.stage.collision;
      for (const pane of h.app.game.sys.scenery.panes) {
        if (!pane.alive || !String(pane.id).startsWith("window-")) continue;
        const shop = shops[Number(String(pane.id).slice(7))];
        if (!shop) continue;
        for (const dist of [5.4, 6.6, 7.8]) {
          const x = pane.x + Math.sin(shop.yaw) * dist;
          const z = pane.z + Math.cos(shop.yaw) * dist;
          const y = col.groundAt(x, z, pane.y + 4, 0);
          const eyeY = y + 1.6;
          const dx = pane.x - x;
          const dy = pane.y - eyeY;
          const dz = pane.z - z;
          const len = Math.hypot(dx, dy, dz) || 1;
          const hit = col.raycast(x, eyeY, z, dx / len, dy / len, dz / len, Math.max(0.4, len - 0.35));
          if (hit) continue;
          return { id: pane.id, x: pane.x, y: pane.y, z: pane.z, h: pane.h, stand: { x, y, z } };
        }
      }
      return null;
    });
    if (!windowSite?.stand) throw new Error("no outdoor window to break");
    const windowPose = lookAt(windowSite.stand, { x: windowSite.x, y: windowSite.y, z: windowSite.z });
    const crateChoices = await H((h, s) => {
      const camp = s.camp;
      const far = (p) => Math.hypot(p.x - camp.x, p.z - camp.z) > 48;
      const crates = h.app.game.sys.scenery.crates
        .filter((q) => q.alive && !q.shattered && q.id !== s.used && far(q))
        .map((c) => ({ id: c.id, x: c.x, y: c.y, z: c.z, h: 0.7, kind: "crate" }));
      const cans = h.app.game.sys.scenery.canisters
        .filter((q) => q.alive && far(q))
        .map((c) => ({ id: c.id, x: c.x, y: c.y, z: c.z, h: 0.9, kind: "canister" }));
      return [...crates, ...cans];
    }, { used: crate.id, camp: sites.camp });
    let crateClip = null;
    let crateClipPose = null;
    for (const dist of [6.4, 7.2, 8.0]) {
      for (const candidate of crateChoices) {
        const pose = await strictStand(candidate, dist);
        if (!pose) continue;
        crateClip = candidate;
        crateClipPose = pose;
        break;
      }
      if (crateClipPose) break;
    }
    if (!crateClip || !crateClipPose) throw new Error("no crate or barrel with an open camera stand");
    const crateGap = Math.hypot(crateClipPose.x - crateClip.x, crateClipPose.z - crateClip.z);
    if (crateGap < 5.5) throw new Error(`crate camera is only ${crateGap.toFixed(2)} m from the prop`);
    const crateWall = await H((h, pose) => {
      const col = h.app.game.stage.collision;
      const eyeY = pose.y + 1.6;
      let nearest = 99;
      for (const b of col.colliders) {
        if (!b.enabled) continue;
        if (eyeY + 0.5 < b.y0 || eyeY - 1.4 > b.y1) continue;
        const rx = pose.x - b.x;
        const rz = pose.z - b.z;
        let gap;
        if (b.hx > 0) {
          const lx = rx * b.cos - rz * b.sin;
          const lz = rx * b.sin + rz * b.cos;
          gap = Math.hypot(Math.max(0, Math.abs(lx) - b.hx), Math.max(0, Math.abs(lz) - b.hz));
        } else {
          gap = Math.max(0, Math.hypot(rx, rz) - b.r);
        }
        if (gap < nearest) nearest = gap;
      }
      return nearest;
    }, crateClipPose);
    if (crateWall < 4.4) throw new Error(`crate camera is only ${crateWall.toFixed(2)} m from a wall`);
    const holdRifle = async () => H((h) => {
      const g = h.app.game;
      if (g.sys.arsenal.weapons.current !== "rifle") g.sys.arsenal.weapons.equip("rifle");
      g.inventory.ammo.rifle.mag = 36;
      g.inventory.ammo.rifle.reserve = 144;
    });
    await parkScene();
    const clipBeast = await H((h, o) => {
      h.spawn(o.species, o.x, o.z, 1);
      const c = h.app.game.sys.fauna.wildlife.list.filter((q) => q.alive && q.species.id === o.species).at(-1);
      if (!c) return null;
      c.x = o.x;
      c.z = o.z;
      c.vx = 0;
      c.vz = 0;
      return { id: c.id, x: c.x, y: c.y, z: c.z, h: c.h, species: o.species };
    }, organic);
    if (!clipBeast) throw new Error("no creature for the organic clip");
    const organicClipPose = await strictStand(clipBeast, 8.2) ?? await openStand(clipBeast, 8.2);
    const slowOrganicPose = await strictStand(clipBeast, 8.4) ?? await openStand(clipBeast, 8.4);

    const aimAt = async (target) => H((h, s) => {
      const p = h.app.game.player;
      const dy = (s.y + (s.h ?? 1) * 0.55) - (p.y + 1.62);
      p.yaw = Math.atan2(-(s.x - p.x), -(s.z - p.z));
      p.pitch = Math.atan2(dy, Math.hypot(s.x - p.x, s.z - p.z));
    }, target);

    const frames = CLIP_S * FPS;
    robot.id = await pinMachine({ ...robot, type: "stalker" }, true);
    await clearWreckage();
    await place(robotPose);
    let holdPose = robotPose;
    let liveBeast = clipBeast;
    for (let i = 0; i < frames; i++) {
      const t = i / FPS;
      await page.evaluate((f) => {
        window.__GUN_FRAME__ = f;
      }, i);
      await holdRifle();
      if (i === 0) {
        await place(robotPose);
        await pinMachine(robot);
        await parkScene({ machine: robot.id });
        holdPose = robotPose;
      } else if (i === Math.round(3.1 * FPS)) {
        await clearWreckage();
        liveBeast = await readyBeast(clipBeast) ?? clipBeast;
        await place(organicClipPose);
        await parkScene({ creature: liveBeast.id });
        holdPose = organicClipPose;
      } else if (i === Math.round(6.1 * FPS)) {
        await clearWreckage();
        await place(crateClipPose);
        await parkScene();
        holdPose = crateClipPose;
      } else if (i === Math.round(8.6 * FPS)) {
        await clearWreckage();
        await place(windowPose);
        await parkScene();
        holdPose = windowPose;
      } else if (i === Math.round(10.6 * FPS)) {
        await place(flashPose);
        await parkScene();
        holdPose = flashPose;
      }
      const fire = (t > 0.25 && t < 2.7) || (t > 3.25 && t < 5.7) || (t > 6.25 && t < 8.2) || (t > 8.75 && t < 10.3) || (t > 10.75 && t < 11.7);
      await pinPlayer(holdPose, false);
      const beatStart = i === 0 || i === Math.round(3.1 * FPS) || i === Math.round(6.1 * FPS) || i === Math.round(8.6 * FPS) || i === Math.round(10.6 * FPS);
      if (t < 3.1) {
        await pinMachine(robot);
        if (beatStart) await aimAt({ ...robot, h: robot.h ?? 1.4 });
      } else if (t < 6.1) {
        const beastAlive = await H((h, s) => {
          const c = h.app.game.sys.fauna.wildlife.list.find((q) => q.id === s.id);
          if (c?.alive) {
            c.x = s.x;
            c.z = s.z;
            c.vx = 0;
            c.vz = 0;
          }
          return !!c?.alive;
        }, liveBeast);
        if (beatStart) {
          if (beastAlive) await aimAt(liveBeast);
          else await aimClose({ ...liveBeast, h: 0.4 });
        }
      } else if (t < 8.6) {
        if (beatStart) await aimAt({ ...crateClip, h: crateClip.h ?? 0.7 });
      } else if (t < 10.6) {
        if (beatStart) await aimAt(windowSite);
      } else if (beatStart) {
        await pinPlayer(holdPose, true);
      }
      // One 1/60 s tick with fire held so the 3-frame muzzle star is in the screenshot.
      await H((h, s) => {
        h.app.input.engaged = true;
        h.app.input.fire = !!s.fire;
        h.step(1 / 60);
        h.app.input.fire = false;
      }, { fire });
      await pinPlayer(holdPose, false);
      await paintHud();
      const buf = await page.screenshot({ type: "jpeg", quality: 84, timeout: 120_000 });
      await H((h) => h.step(1 / 60));
      await pinPlayer(holdPose, false);
      await writeFile(path.join(clipDir, `${String(i).padStart(5, "0")}.jpg`), buf);
    }
    const log = await page.evaluate(() => window.__GUN_HEARD__ ?? []);
    heard.push(...log);

    await H((h) => h.manual(false));
    const fpsSample = await page.evaluate(async () => {
      const h = window.__GAME_TEST_HOOKS__;
      const g = h.app.game;
      const p = g.player;
      g.sys.machines.hunt("stalker", { x: p.x + 6, y: p.y, z: p.z + 2 });
      g.sys.machines.hunt("stalker", { x: p.x + 4, y: p.y, z: p.z + 5 });
      g.sys.machines.hunt("drone", { x: p.x - 3, y: p.y, z: p.z + 6 });
      const victim = g.sys.machines.list.find((e) => e.alive);
      if (victim) victim.hit(999, g.player, "rifle", victim);
      const frames = [];
      const start = performance.now();
      h.app.input.engaged = true;
      await new Promise((resolve) => {
        const tick = (now) => {
          frames.push(now);
          h.app.input.fire = frames.length % 3 !== 0;
          if (frames.length === 40) {
            const live = g.sys.machines.list.find((e) => e.alive);
            if (live) live.hit(999, g.player, "rifle", live);
          }
          if (now - start < 2800) requestAnimationFrame(tick);
          else {
            h.app.input.fire = false;
            resolve();
          }
        };
        requestAnimationFrame(tick);
      });
      const dts = [];
      for (let i = 1; i < frames.length; i++) dts.push(frames[i] - frames[i - 1]);
      dts.sort((a, b) => a - b);
      const medianMs = dts[Math.floor(dts.length / 2)] ?? 0;
      const p95Ms = dts[Math.floor(dts.length * 0.95)] ?? 0;
      return { medianMs, p95Ms, fps: medianMs ? 1000 / medianMs : 0, pacedFps: h.app.fpsNow ?? null, liveHud: Math.round(h.app.fpsNow) };
    });
    if (fpsSample.medianMs > 17.4 || fpsSample.liveHud < 58) throw new Error(`Ultra gib burst fell to ${fpsSample.liveHud} fps, median ${fpsSample.medianMs.toFixed(2)} ms`);
    await H((h) => h.manual(true));

    await writeFile(path.join(out, "sites.json"), JSON.stringify({ phase, lock, fpsSample: { ...fpsSample, warmedHud: liveFps }, errors, frames, heard: heard.length, crateClip, crateClipPose, crateGap, crateWall, windowSite }, null, 2));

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
      const slowFrames = 90;
      robot.id = await pinMachine({ ...robot, type: "stalker" }, true);
      await clearWreckage();
      await place(robotPose);
      await parkScene({ machine: robot.id });
      await H((h) => {
        h.app.game.sys.arsenal.weapons.equip("rifle");
        h.app.game.inventory.ammo.rifle.mag = 36;
        h.app.game.inventory.ammo.rifle.reserve = 144;
      });
      const slowBeast = await H((h, o) => {
        h.spawn(o.species, o.x, o.z, 1);
        const c = h.app.game.sys.fauna.wildlife.list.filter((q) => q.alive && q.species.id === o.species).at(-1);
        if (!c) return null;
        c.x = o.x;
        c.z = o.z;
        c.vx = 0;
        c.vz = 0;
        return { id: c.id, x: c.x, y: c.y, z: c.z, h: c.h, species: o.species };
      }, organic);
      let liveSlow = slowBeast;
      for (let i = 0; i < slowFrames; i++) {
        if (i === 45 && liveSlow) {
          await clearWreckage();
          liveSlow = await readyBeast(liveSlow) ?? liveSlow;
          await place(slowOrganicPose);
          await parkScene({ creature: liveSlow.id });
        }
        const slowFire = (i >= 6 && i <= 28) || (i >= 50 && i <= 74);
        await pinPlayer(i < 45 ? robotPose : slowOrganicPose, false);
        if (i < 45) {
          await pinMachine(robot);
          if (i === 0) await aimAt({ ...robot, h: robot.h ?? 1.4 });
        } else if (liveSlow) {
          const beastAlive = await H((h, s) => {
            const c = h.app.game.sys.fauna.wildlife.list.find((q) => q.id === s.id);
            if (c?.alive) {
              c.x = s.x;
              c.z = s.z;
              c.vx = 0;
              c.vz = 0;
            }
            return !!c?.alive;
          }, liveSlow);
          if (i === 45) {
            if (beastAlive) await aimAt(liveSlow);
            else await aimClose({ ...liveSlow, h: 0.4 });
          }
        }
        await H((h, s) => {
          h.app.input.engaged = true;
          h.app.input.fire = !!s.fire;
          h.step(1 / 60);
          h.app.input.fire = false;
        }, { fire: slowFire });
        await paintHud();
        const buf = await page.screenshot({ type: "jpeg", quality: 84, timeout: 120_000 });
        await pinPlayer(i < 45 ? robotPose : slowOrganicPose, false);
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

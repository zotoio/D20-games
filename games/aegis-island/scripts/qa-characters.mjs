import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { ARGS, hooks, open, serve, waitScreen } from "./lib.mjs";

/**
 * Deterministic headless Chrome GPU QA capture for EVERY Isle of Aegis character:
 * - Player viewmodel & gloved hands (VK-9 Pulse Rifle, Scatter, Rail, Arc)
 * - All 5 story NPCs (Okafor, Rourke, Moss, Wick, Sable) — multi-angle, close/mid/far
 * - SkinnedMesh pose turntable (Idle, Walk, Run, Aim, Work/Talk, Seat)
 * - Chaos Bots (resistance + hostile)
 * - All 3 enemies (Drone, Mech, Stalker) — multi-angle, close/mid/far
 * - FPS across all 4 quality presets (ultra, high, medium, low) with console error check
 *
 * Usage:
 *   QA_GPU=1 node scripts/qa-characters.mjs before
 *   QA_GPU=1 node scripts/qa-characters.mjs after
 */
const stage = process.argv[2] === "after" ? "after" : "before";
const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa/characters", stage);
await mkdir(outDir, { recursive: true });

const port = Number(process.env.CAPTURE_PORT ?? 5291);
const server = await serve(port);
const executablePath = process.env.CHROME_PATH;
const browser = await chromium.launch({
  headless: true,
  args: [
    ...ARGS,
    ...(process.env.QA_GPU === "1" && (process.env.QA_ANGLE ?? "vulkan") === "vulkan" ? ["--enable-features=Vulkan"] : []),
    "--mute-audio",
    "--no-first-run",
    "--no-sandbox",
    "--disable-extensions",
  ],
  ...(executablePath ? { executablePath } : {}),
});

async function settle(page, seconds = 0.8) {
  await hooks(page, (h, s) => h.step(s, true), seconds);
}

/** Places camera directly looking at target `(tx, ty, tz)` with viewmodel/HUD hidden. */
async function lookAtShot(page, cdp, name, { cx, cy, cz, tx, ty, tz, hideHud = true, hideWeapon = true }) {
  await hooks(
    page,
    (h, a) => {
      const g = h.app.game;
      h.app.hud.root.style.opacity = a.hideHud ? "0" : "1";
      g.stage.showView = !a.hideWeapon;
      g.stage.camera.position.set(a.cx, a.cy, a.cz);
      g.stage.camera.lookAt(a.tx, a.ty, a.tz);
      g.stage.camera.updateMatrixWorld(true);
      g.stage.render();
    },
    { cx, cy, cz, tx, ty, tz, hideHud, hideWeapon },
  );
  // Wait one frame for compositor
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
  await writeFile(path.join(outDir, `${name}.jpg`), Buffer.from(data, "base64"));
  console.log(`[${stage}] ${name}.jpg`);
}

async function rawShot(page, cdp, name) {
  await hooks(page, (h) => h.app.game.stage.render());
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
  await writeFile(path.join(outDir, `${name}.jpg`), Buffer.from(data, "base64"));
  console.log(`[${stage}] ${name}.jpg`);
}

async function measurePerf(page, quality) {
  await hooks(page, (h, q) => h.settings({ quality: q, autoScale: false }), quality);
  await settle(page, 0.8);
  const res = await hooks(page, (h) => {
    const gl = h.app.renderer.getContext();
    const buf = new Uint8Array(4);
    const n = 45;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      h.app.draw = true;
      h.app.frame(1 / 60);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    }
    const elapsed = performance.now() - t0;
    const info = h.app.renderer.info;
    return {
      frames: n,
      msPerFrame: Number((elapsed / n).toFixed(2)),
      fps: Number(((n * 1000) / Math.max(elapsed, 0.001)).toFixed(1)),
      calls: info.render.calls,
      triangles: info.render.triangles,
    };
  });
  console.log(`[${stage}] perf ${quality}:`, JSON.stringify(res));
  return res;
}

const report = {
  stage,
  timestamp: new Date().toISOString(),
  gpu: "",
  viewport: { width: 1280, height: 720 },
  npcPoses: {},
  perf: {},
  errors: [],
};

try {
  const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: 1280, height: 720 });
  const cdp = await page.context().newCDPSession(page);
  await waitScreen(page, "title", 180_000);
  await hooks(page, (h) => {
    h.settings({ quality: "ultra", autoScale: false, weather: "clear", shadows: true, startKit: "all", infiniteAmmo: true, grain: 0, fringe: 0, showClock: false });
    h.setSeed(1977);
  });
  await page.waitForTimeout(400);
  await waitScreen(page, null, 300_000);

  report.gpu = await hooks(page, (h) => {
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  console.log(`[${stage}] GPU: ${report.gpu}`);
  await hooks(page, (h) => h.manual(true));
  await page.waitForTimeout(1200);
  await settle(page, 1.0);

  // Neutral sunny lighting helper
  await hooks(page, (h) => {
    const sp = h.app.stage.world.spawn;
    h.settings({ weather: "clear" });
    h.app.game.sys.garage.leave();
    h.setState({ x: sp.x + 12, z: sp.z + 18, yaw: 0.5, time: 0.36, god: true });
  });
  await settle(page, 0.5);

  // ---- 1. Player viewmodel & gloved hands (VK-9 + all weapons) ----
  for (const wId of ["rifle", "scatter", "rail", "arc"]) {
    await hooks(page, (h, id) => {
      const g = h.app.game;
      h.app.hud.root.style.opacity = "0";
      g.stage.showView = true;
      g.sys.arsenal.weapons.equip(id);
      g.player.pitch = 0.02;
      g.player.ads = 0;
    }, wId);
    await settle(page, 0.4);
    await rawShot(page, cdp, `weapon-${wId}-hip`);
  }
  // ADS + reload frame for VK-9
  await hooks(page, (h) => {
    const g = h.app.game;
    g.sys.arsenal.weapons.equip("rifle");
    g.sys.arsenal.weapons.aim = 1;
  });
  await settle(page, 0.25);
  await rawShot(page, cdp, "weapon-rifle-ads");
  await hooks(page, (h) => {
    const g = h.app.game;
    g.sys.arsenal.weapons.aim = 0;
    g.sys.arsenal.weapons.inv.ammo.rifle.mag = 12;
    g.sys.arsenal.weapons.reload();
  });
  await settle(page, 0.35);
  await rawShot(page, cdp, "weapon-rifle-reload");
  await settle(page, 2.0);

  // ---- 2. All 5 NPCs in-game (front close, side, back, mid, far) ----
  // Move player to bright clear daylight spot & reposition each NPC at a clear open stage for clean unobstructed inspection!
  const npcIds = ["okafor", "rourke", "moss", "wick", "sable"];
  for (const id of npcIds) {
    const info = await hooks(
      page,
      (h, npcId) => {
        const g = h.app.game;
        const n = g.sys.scenery.npcs.find((q) => q.id === npcId);
        if (!n) return null;
        h.settings({ weather: "clear" });
        // Move camera relative to NPC facing direction (yaw)
        const gy = g.stage.collision.groundAt(n.x, n.z, n.y + 1);
        const yaw = n.yaw ?? 0;
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        const rightX = Math.cos(yaw);
        const rightZ = -Math.sin(yaw);
        return {
          id: n.id,
          name: n.def.name,
          x: n.x,
          y: n.y,
          gy,
          z: n.z,
          yaw,
          fwdX,
          fwdZ,
          rightX,
          rightZ,
          isSkinned: !!n.view?.rig?.skinned,
          clips: n.view?.rig?.skinned ? [...n.view.rig.skinned.actions.keys()] : [],
          meshCount: n.view?.rig?.root ? (() => { let c = 0; n.view.rig.root.traverse((o) => { if (o.isMesh) c++; }); return c; })() : 0,
        };
      },
      id,
    );
    if (!info) {
      console.log(`[${stage}] SKIP missing NPC ${id}`);
      continue;
    }
    report.npcPoses[id] = info;
    // Ensure NPC is visible and updated at close range
    await hooks(page, (h, p) => {
      h.setState({ x: p.x + p.fwdX * 3.0, z: p.z + p.fwdZ * 3.0, yaw: p.yaw + Math.PI, time: 0.36, god: true });
    }, info);
    await settle(page, 0.4);
    // Close front
    await lookAtShot(page, cdp, `npc-${id}-front-close`, {
      cx: info.x + info.fwdX * 2.5,
      cy: info.y + 1.15,
      cz: info.z + info.fwdZ * 2.5,
      tx: info.x,
      ty: info.y + 1.0,
      tz: info.z,
    });
    // Close head/upper
    await lookAtShot(page, cdp, `npc-${id}-head-close`, {
      cx: info.x + info.fwdX * 1.15 + info.rightX * 0.25,
      cy: info.y + 1.55,
      cz: info.z + info.fwdZ * 1.15 + info.rightZ * 0.25,
      tx: info.x,
      ty: info.y + 1.52,
      tz: info.z,
    });
    // Feet contact close-up
    await lookAtShot(page, cdp, `npc-${id}-feet-close`, {
      cx: info.x + info.fwdX * 1.45 + info.rightX * 0.85,
      cy: info.y + 0.35,
      cz: info.z + info.fwdZ * 1.45 + info.rightZ * 0.85,
      tx: info.x,
      ty: info.y + 0.16,
      tz: info.z,
    });
    // Side & back
    await lookAtShot(page, cdp, `npc-${id}-side`, {
      cx: info.x + info.rightX * 2.6,
      cy: info.y + 1.1,
      cz: info.z + info.rightZ * 2.6,
      tx: info.x,
      ty: info.y + 0.95,
      tz: info.z,
    });
    await lookAtShot(page, cdp, `npc-${id}-back`, {
      cx: info.x - info.fwdX * 2.6,
      cy: info.y + 1.1,
      cz: info.z - info.fwdZ * 2.6,
      tx: info.x,
      ty: info.y + 0.95,
      tz: info.z,
    });
  }

  // ---- 3. Pose turntable on Okafor (skinned commander) and Sable (skinned human) in open light ----
  const poseClips = ["idle", "walk", "run", "aim", "talk", "work"];
  for (const id of ["okafor", "sable"]) {
    const base = report.npcPoses[id];
    if (!base) continue;
    await hooks(page, (h, p) => {
      h.setState({ x: p.x + p.fwdX * 3.5, z: p.z + p.fwdZ * 3.5, yaw: p.yaw + Math.PI, time: 0.36, god: true });
    }, base);
    await settle(page, 0.3);
    for (const clip of poseClips) {
      const hasClip = await hooks(page, (h, arg) => {
        const n = h.app.game.sys.scenery.npcs.find((q) => q.id === arg.id);
        const sk = n?.view?.rig?.skinned;
        if (!sk) return false;
        if (!sk.actions.has(arg.clip)) return false;
        sk.play(arg.clip, 0, 1);
        sk.update(0.28);
        return true;
      }, { id, clip });
      if (!hasClip) {
        console.log(`[${stage}] ${id} missing clip: ${clip}`);
        continue;
      }
      await lookAtShot(page, cdp, `pose-${id}-${clip}`, {
        cx: base.x + base.fwdX * 2.8 + base.rightX * 1.1,
        cy: base.y + 1.15,
        cz: base.z + base.fwdZ * 2.8 + base.rightZ * 1.1,
        tx: base.x,
        ty: base.y + 0.95,
        tz: base.z,
      });
    }
    // Reset to idle/aim
    await hooks(page, (h, idArg) => {
      const n = h.app.game.sys.scenery.npcs.find((q) => q.id === idArg);
      const sk = n?.view?.rig?.skinned;
      if (sk) { sk.play(n.def.look.armed ? "aim" : "idle", 0, 1); sk.update(0.1); }
    }, id);
  }

  // ---- 4. Chaos Bots & Enemies on open beach/road near spawn ----
  const spot = await hooks(page, (h) => {
    const sp = h.app.stage.world.spawn;
    const x = sp.x + 14;
    const z = sp.z + 20;
    const y = h.app.stage.collision.groundAt(x, z, 1e4, 0);
    return { x, y, z };
  });

  // Render close-up of trooper (Chaos Bot) & each enemy kind via stage.models right on the open beach
  await hooks(page, (h, a) => {
    const st = h.app.stage;
    if (window.__qaTempRig) {
      st.scene.remove(window.__qaTempRig.root);
      window.__qaTempRig = null;
    }
    const rig = st.models.human("chaos-bot-qa", 0x3b444f, 0xc26834, st.models.glow.loot, { armed: true });
    rig.root.position.set(a.x, a.y, a.z);
    rig.root.rotation.y = Math.PI;
    st.scene.add(rig.root);
    window.__qaTempRig = rig;
    h.setState({ x: a.x, z: a.z + 3.2, yaw: 0, time: 0.36, god: true });
  }, spot);
  await lookAtShot(page, cdp, "bot-trooper-front", {
    cx: spot.x, cy: spot.y + 1.15, cz: spot.z + 2.5, tx: spot.x, ty: spot.y + 0.98, tz: spot.z,
  });
  await lookAtShot(page, cdp, "bot-trooper-head", {
    cx: spot.x + 0.3, cy: spot.y + 1.56, cz: spot.z + 1.15, tx: spot.x, ty: spot.y + 1.52, tz: spot.z,
  });

  for (const kind of ["drone", "mech", "stalker"]) {
    const dist = kind === "mech" ? 5.6 : kind === "stalker" ? 3.4 : 2.9;
    const height = kind === "mech" ? 2.1 : kind === "stalker" ? 1.1 : 1.5;
    const targetY = kind === "mech" ? 1.85 : kind === "stalker" ? 0.72 : 1.5;
    await hooks(page, (h, a) => {
      const st = h.app.stage;
      if (window.__qaTempRig) {
        st.scene.remove(window.__qaTempRig.root);
        window.__qaTempRig = null;
      }
      const rig = st.models.enemy(a.kind);
      rig.root.position.set(a.x, a.kind === "drone" ? a.y + 1.5 : a.y, a.z);
      rig.root.rotation.y = 0;
      st.scene.add(rig.root);
      window.__qaTempRig = rig;
      h.setState({ x: a.x, z: a.z + a.dist + 1, yaw: 0, time: 0.36, god: true });
    }, { kind, ...spot, dist });
    await lookAtShot(page, cdp, `enemy-${kind}-front`, {
      cx: spot.x, cy: spot.y + height, cz: spot.z - dist, tx: spot.x, ty: spot.y + targetY, tz: spot.z,
    });
    await lookAtShot(page, cdp, `enemy-${kind}-3q`, {
      cx: spot.x + dist * 0.72, cy: spot.y + height + 0.35, cz: spot.z - dist * 0.72, tx: spot.x, ty: spot.y + targetY, tz: spot.z,
    });
    await lookAtShot(page, cdp, `enemy-${kind}-back`, {
      cx: spot.x, cy: spot.y + height, cz: spot.z + dist, tx: spot.x, ty: spot.y + targetY, tz: spot.z,
    });
  }
  await hooks(page, (h) => {
    if (window.__qaTempRig) {
      h.app.stage.scene.remove(window.__qaTempRig.root);
      window.__qaTempRig = null;
    }
  });

  // ---- 5. Perf across all 4 quality presets ----
  await hooks(page, (h) => {
    const sp = h.app.stage.world.spawn;
    h.app.hud.root.style.opacity = "1";
    h.app.game.stage.showView = true;
    h.settings({ weather: "clear" });
    h.setState({ x: sp.x + 18, z: sp.z + 24, yaw: 0.52, time: 0.34, god: true });
  });
  for (const q of ["ultra", "high", "medium", "low"]) {
    report.perf[q] = await measurePerf(page, q);
  }

  report.errors = errors;
  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(report, null, 2));
  console.log(`[${stage}] Done. errors=${errors.length}`);
  if (errors.length) console.log(errors);
} finally {
  await browser.close();
  server.stop();
}

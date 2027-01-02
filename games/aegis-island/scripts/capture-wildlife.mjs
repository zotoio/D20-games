import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { ARGS, hooks, open, serve, waitScreen } from "./lib.mjs";

/**
 * Matched 1920x1080 wildlife stills, close-up and in habitat.
 *   QA_GPU=1 node scripts/capture-wildlife.mjs before
 *   QA_GPU=1 node scripts/capture-wildlife.mjs after
 */
const stage = process.argv[2] === "after" ? "after" : "before";
const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa/wildlife", stage);
await mkdir(outDir, { recursive: true });

const ONLY = new Set((process.env.CAPTURE_ONLY ?? "").split(",").map((id) => id.trim()).filter(Boolean));
const SPECIES = [
  ["coast", "strand-crab"],
  ["coast", "sailwing"],
  ["coast", "reef-darter"],
  ["coast", "shellback"],
  ["coast", "tide-stalker"],
  ["coast", "brine-lantern"],
  ["city", "wire-rat"],
  ["city", "slate-dove"],
  ["city", "alley-hound"],
  ["city", "duct-roach"],
  ["city", "stilt-fox"],
  ["city", "lamp-moth"],
  ["rainforest", "moss-tapir"],
  ["rainforest", "thornback"],
  ["rainforest", "plume-glider"],
  ["rainforest", "pond-leaper"],
  ["rainforest", "jade-mantis"],
  ["rainforest", "vine-serpent"],
  ["rainforest", "fernstrider"],
  ["caves", "ridge-ram"],
  ["caves", "hollow-bat"],
  ["caves", "blind-newt"],
  ["caves", "shard-crawler"],
  ["caves", "pale-weaver"],
  ["caves", "drift-lantern"],
  ["volcano", "ember-skink"],
  ["volcano", "ash-vulture"],
  ["volcano", "magma-beetle"],
  ["volcano", "basalt-ox"],
  ["volcano", "cinder-wyrm"],
  ["volcano", "soot-hopper"],
];

const port = Number(process.env.CAPTURE_PORT ?? 5294);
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

const metrics = { stage, timestamp: new Date().toISOString(), gpu: "", shots: {}, errors: [] };
if (ONLY.size) {
  try {
    const previous = JSON.parse(await readFile(path.join(outDir, "metrics.json"), "utf8"));
    if (previous?.shots) metrics.shots = previous.shots;
  } catch {
    // First capture of this stage has no metrics yet.
  }
}

async function settle(page, seconds = 0.8) {
  await hooks(page, (h, s) => h.step(s, false), seconds);
}

try {
  const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: 1920, height: 1080 });
  const cdp = await page.context().newCDPSession(page);
  await waitScreen(page, "title", 180_000);
  await hooks(page, (h) => {
    h.settings({ quality: "high", weather: "clear", shadows: false, startKit: "all", infiniteAmmo: true, grain: 0, fringe: 0.15, showClock: false, temper: "tame", creatureNames: false, creatures: 0 });
    h.setSeed(1977);
  });
  await page.waitForTimeout(400);
  await waitScreen(page, null, 300_000);
  metrics.gpu = await hooks(page, (h) => {
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  console.log(`[${stage}] GPU: ${metrics.gpu}`);
  await hooks(page, (h) => {
    h.manual(true);
    h.app.hud.root.style.opacity = "0";
    h.app.game.stage.showView = false;
    h.app.game.stage.viewScene.visible = false;
    const camSys = h.app.game.sys.camera;
    if (!camSys.__wildlifeLock) {
      camSys.__wildlifeLock = true;
      const frame = camSys.frame.bind(camSys);
      camSys.frame = (f) => {
        frame(f);
        const lens = window.__WILDLIFE_LENS__;
        if (!lens) return;
        const cam = h.app.game.stage.camera;
        cam.position.set(lens.at[0], lens.at[1], lens.at[2]);
        cam.lookAt(lens.to[0], lens.to[1], lens.to[2]);
        cam.fov = lens.fov;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
      };
    }
    const lamp = h.app.game.sys.lamp;
    const frame = lamp.frame.bind(lamp);
    lamp.frame = () => {
      frame();
      if (lamp.on && h.app.game.stage.under > 0.3) h.app.game.stage.fx.spot.intensity = 4.6;
    };
  });
  await page.waitForTimeout(800);
  await settle(page, 0.2);

  const frameAnimal = (h, spec) => {
    const g = h.app.game;
    const a = g.sys.fauna.wildlife.list.find((c) => c.species.id === spec.id);
    if (!a) return;
    const dist = spec.dist;
    const wild = g.sys.fauna.wildlife;
    const step = wild.step.bind(wild);
    wild.step = () => {};
    g.player.crouching = dist < 1.7 || a.h < 0.62;
    a.x = g.player.x - Math.sin(g.player.yaw) * dist;
    a.z = g.player.z - Math.cos(g.player.yaw) * dist;
    a.vx = 0;
    a.vz = 0;
    a.speed = 0;
    a.alive = true;
    // Idle keeps the head up so the still shows the species profile.
    a.mood = "rest";
    a.hp = Math.max(a.hp, a.genome.hp);
    a.roll = 0;
    a.pitch = 0;
    a.yaw = spec.id === "vine-serpent" || a.species.plan === "serpent" ? g.player.yaw + Math.PI * 0.5 : g.player.yaw + Math.PI * 0.5;
    if (a.flies || a.species.habitat === "air" || a.species.habitat === "caveAir") {
      a.y = g.player.y + (g.player.crouching ? 1.05 : 1.38);
      a.airborne = true;
    } else if (a.floats) a.y = g.player.y + 1.05;
    else a.y = g.stage.collision.groundAt(a.x, a.z, 1e4, 0);
    a.visual.x = a.x;
    a.visual.y = a.y;
    a.visual.z = a.z;
    g.player.eye = g.player.crouching ? Math.max(0.72, a.y + a.h * 0.72) : 1.66;
    g.player.pitch = Math.atan2(a.y + a.h * 0.5 - (g.player.y + g.player.eye), dist);
    h.step(0.02, true);
    // Cave collision can shove the animal off the framed spot. Put it back and aim again.
    a.x = g.player.x - Math.sin(g.player.yaw) * dist;
    a.z = g.player.z - Math.cos(g.player.yaw) * dist;
    if (!(a.flies || a.species.habitat === "air" || a.species.habitat === "caveAir" || a.floats)) {
      a.y = g.stage.collision.groundAt(a.x, a.z, 1e4, 0);
    }
    a.visual.x = a.x;
    a.visual.y = a.y;
    a.visual.z = a.z;
    a.mood = "rest";
    for (let i = 0; i < 16; i++) h.step(0.05, false);
    h.step(0.05, true);
    a.x = g.player.x - Math.sin(g.player.yaw) * dist;
    a.z = g.player.z - Math.cos(g.player.yaw) * dist;
    if (!(a.flies || a.species.habitat === "air" || a.species.habitat === "caveAir" || a.floats)) {
      a.y = g.stage.collision.groundAt(a.x, a.z, 1e4, 0);
    }
    a.visual.x = a.x;
    a.visual.y = a.y;
    a.visual.z = a.z;
    g.player.eye = g.player.crouching ? Math.max(0.72, a.y + a.h * 0.72) : 1.66;
    g.player.pitch = Math.atan2(a.y + a.h * 0.5 - (g.player.y + g.player.eye), dist);
    const side = dist < 3 ? 0.42 : 0.55;
    const ox = a.species.id === "basalt-ox";
    window.__WILDLIFE_LENS__ = {
      at: [g.player.x + Math.cos(g.player.yaw) * side, a.y + (ox ? 1.55 : Math.max(0.42, a.h * 0.52)), g.player.z - Math.sin(g.player.yaw) * side],
      to: [a.x, a.y + (ox ? Math.max(0.85, a.h * 0.46) : a.h * (a.species.plan === "serpent" ? 0.55 : spec.id === "moss-tapir" ? 0.62 : 0.46)), a.z],
      fov: ox ? 38 : dist < 3 ? 36 : 42,
    };
    h.step(0.02, true);
    // Keep the animal planted until the screenshot. The next step would walk it off the mark.
    wild.step = () => {};
    window.__WILDLIFE_STEP__ = step;
  };

  for (const [biome, id] of SPECIES) {
    if (ONLY.size && !ONLY.has(id)) continue;
    console.log(`[${stage}] capturing ${id}`);
    await hooks(
      page,
      (h, spec) => {
        const g = h.app.game;
        const w = g.stage.world;
        g.sys.garage.leave();
        g.sys.fauna.wildlife.clear();
        h.app.hud.root.style.opacity = "0";
        let x = w.spawn.x;
        let z = w.spawn.z;
        let y;
        if (spec.biome === "city") {
          x = w.city.x + 18;
          z = w.city.z + 22;
        } else if (spec.biome === "rainforest") {
          x = w.forest.x;
          z = w.forest.z;
        } else if (spec.biome === "volcano") {
          // splatB.g is ash. splatB.b is a signed road distance: (value * 32) - 8, negative on the road.
          const sample = (sx, sz) => {
            const ix = Math.max(0, Math.min(1024, Math.round((sx + 1024) / 2)));
            const iz = Math.max(0, Math.min(1024, Math.round((sz + 1024) / 2)));
            const i = (iz * 1025 + ix) * 4;
            return { lava: w.splatB[i] / 255, ash: w.splatB[i + 1] / 255, road: (w.splatB[i + 2] / 255) * 32 - 8, paved: w.splatB[i + 3] / 255 };
          };
          let best = -1e9;
          for (let a = 0; a < Math.PI * 2; a += 0.16) {
            for (const rad of [w.volcano.rim + 6, w.volcano.rim + 16, w.volcano.rim + 28, w.volcano.rim + 42, w.volcano.rim + 56]) {
              const sx = w.volcano.x + Math.cos(a) * rad;
              const sz = w.volcano.z + Math.sin(a) * rad;
              const ground = sample(sx, sz);
              const h0 = g.stage.collision.groundAt(sx, sz, 1e4, 0);
              if (ground.lava > 0.15 || ground.ash < 0.7 || ground.road < 8 || ground.paved > 0.25 || h0 < 156 || h0 > 184) continue;
              let drop = 0;
              let slope = 0;
              let clear = true;
              for (const [dx, dz] of [[5, 0], [-5, 0], [0, 5], [0, -5], [8, 4], [-7, 6]]) {
                const h = g.stage.collision.groundAt(sx + dx, sz + dz, 1e4, 0);
                const near = sample(sx + dx, sz + dz);
                slope += Math.abs(h - h0);
                if (h0 - h > drop) drop = h0 - h;
                if (near.lava > 0.2 || near.ash < 0.55 || near.road < 5) clear = false;
              }
              if (!clear || drop > 4.5 || slope < 0.8 || slope > 22) continue;
              const score = ground.ash * 6 + Math.min(ground.road, 20) * 0.08 - drop - Math.abs(h0 - 162) * 0.05;
              if (score > best) {
                best = score;
                x = sx;
                z = sz;
              }
            }
          }
          if (best < -1e8) {
            x = w.volcano.x;
            z = w.volcano.z + w.volcano.rim + 28;
          }
          y = g.stage.collision.groundAt(x, z, 1e4, 0);
          // Look uphill toward the crater so the ash stays behind the ox.
          spec.yaw = Math.atan2(-(w.volcano.x - x), -(w.volcano.z - z));
        } else if (spec.biome === "caves") {
          const room = [...w.caveNodes].sort((a, b) => b.r - a.r)[0] ?? w.caveNodes[0];
          x = room.x;
          z = room.z;
          y = room.floor + 0.2;
          if (!g.sys.lamp.on) g.sys.lamp.toggle();
        } else {
          if (g.sys.lamp.on) g.sys.lamp.toggle();
          if (spec.biome === "coast") {
            let best = -1;
            for (let dx = -56; dx <= 56; dx += 2) {
              for (let dz = -56; dz <= 56; dz += 2) {
                const sx = w.spawn.x + dx;
                const sz = w.spawn.z + dz;
                const ix = Math.max(0, Math.min(1024, Math.round((sx + 1024) / 2)));
                const iz = Math.max(0, Math.min(1024, Math.round((sz + 1024) / 2)));
                const sand = w.splatA[(iz * 1025 + ix) * 4 + 1] / 255;
                const jungle = w.splatA[(iz * 1025 + ix) * 4] / 255;
                const height = g.stage.collision.groundAt(sx, sz, 1e4, 0);
                if (sand < 0.5 || jungle > 0.28 || height < 2.8 || height > 6.8) continue;
                const score = sand * 5 - jungle * 3 - Math.hypot(dx, dz) * 0.015;
                if (score > best) {
                  best = score;
                  x = sx;
                  z = sz;
                }
              }
            }
          }
        }
        if (spec.biome !== "caves" && spec.biome !== "coast" && g.sys.lamp.on) g.sys.lamp.toggle();
        const yaw = spec.biome === "volcano" ? spec.yaw ?? 0.35 : 0.35;
        h.setState({ x, y, z, yaw, time: spec.biome === "caves" ? 0.55 : spec.biome === "volcano" ? 0.58 : 0.48, god: true });
        h.spawn(spec.id, x + 2.4, z, 1, 0);
        if (spec.biome === "caves") {
          for (const animal of g.sys.fauna.wildlife.list) {
            animal.y = g.stage.collision.groundAt(animal.x, animal.z, g.player.y + 2, 0);
            animal.visual.y = animal.y;
          }
        }
      },
      { biome, id },
    );
    await settle(page, 0.2);
    if (stage === "after") {
      const deadline = Date.now() + 20_000;
      let ready = false;
      while (Date.now() < deadline && !ready) {
        ready = await hooks(page, (h) => {
          h.step(0.05, false);
          return h.app.game.stage.wildlifeHeroes.group.children.some((child) => child.visible && child.type !== "Sprite");
        });
        if (!ready) await page.waitForTimeout(40);
      }
      await settle(page, 0.35);
    }
    const closeDist = await hooks(page, (h, spec) => {
      const a = h.app.game.sys.fauna.wildlife.list.find((c) => c.species.id === spec.id);
      if (!a) return 2.2;
      const close = a.species.id === "moss-tapir"
        ? 2.8
        : a.species.id === "basalt-ox"
          ? 5.8
          : a.species.id === "shellback"
            ? 3.6
          : a.species.plan === "serpent"
            ? 1.7
            : a.species.plan === "fish"
              ? 0.9
              : Math.min(2.6, Math.max(1.55, a.h * 1.85));
      return spec.biome === "caves" ? Math.min(2.1, Math.max(close * 0.95, 1.2)) : close;
    }, { id, biome });
    await hooks(page, frameAnimal, { id, dist: closeDist });
    await hooks(page, (h) => {
      h.app.game.stage.showView = false;
      h.app.game.stage.viewScene.visible = false;
      h.step(0.02, true);
      h.app.game.stage.showView = false;
      h.app.game.stage.viewScene.visible = false;
    });
    const close = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    await writeFile(path.join(outDir, `${id}-close.jpg`), Buffer.from(close.data, "base64"));

    await hooks(page, frameAnimal, { id, dist: id === "basalt-ox" ? 6.6 : id === "moss-tapir" ? 3.6 : Math.min(5.6, Math.max(3.2, closeDist * 1.7)) });
    await hooks(page, (h) => {
      h.app.game.stage.showView = false;
      h.app.game.stage.viewScene.visible = false;
    });
    const habitat = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    await writeFile(path.join(outDir, `${id}-habitat.jpg`), Buffer.from(habitat.data, "base64"));
    await hooks(page, (h) => {
      const wild = h.app.game.sys.fauna.wildlife;
      if (window.__WILDLIFE_STEP__) wild.step = window.__WILDLIFE_STEP__;
      window.__WILDLIFE_LENS__ = null;
    });
    const diag = await hooks(page, (h) => h.getDiagnostics());
    metrics.shots[id] = { biome, creatures: diag.game?.creatures ?? 0, triangles: diag.triangles, calls: diag.calls };
    console.log(`[${stage}] ${id} tris=${diag.triangles} creatures=${diag.game?.creatures}`);
  }

  metrics.errors = errors;
  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(metrics, null, 2));
} finally {
  await browser.close();
  server.stop();
}

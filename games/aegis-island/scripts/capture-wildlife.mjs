import { mkdir, writeFile } from "node:fs/promises";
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

async function settle(page, seconds = 0.8) {
  await hooks(page, (h, s) => h.step(s, true), seconds);
}

try {
  const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: 1920, height: 1080 });
  const cdp = await page.context().newCDPSession(page);
  await waitScreen(page, "title", 180_000);
  await hooks(page, (h) => {
    h.settings({ quality: "ultra", weather: "clear", shadows: true, startKit: "all", infiniteAmmo: true, grain: 0, fringe: 0.15, showClock: false, temper: "tame", creatureNames: false, creatures: 0 });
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
    const lamp = h.app.game.sys.lamp;
    const frame = lamp.frame.bind(lamp);
    lamp.frame = () => {
      frame();
      if (lamp.on && h.app.game.stage.under > 0.3) h.app.game.stage.fx.spot.intensity = 38;
    };
  });
  await page.waitForTimeout(800);
  await settle(page, 1.2);

  const frameAnimal = (h, spec) => {
    const g = h.app.game;
    const a = g.sys.fauna.wildlife.list.find((c) => c.species.id === spec.id);
    if (!a) return;
    const dist = spec.dist;
    const wild = g.sys.fauna.wildlife;
    const step = wild.step.bind(wild);
    wild.step = () => {};
    g.player.crouching = a.h < 0.62;
    g.player.eye = g.player.crouching ? 1.08 : 1.66;
    a.x = g.player.x - Math.sin(g.player.yaw) * dist;
    a.z = g.player.z - Math.cos(g.player.yaw) * dist;
    a.vx = 0;
    a.vz = 0;
    a.speed = 0;
    a.yaw = g.player.yaw + Math.PI + 0.72;
    if (a.flies || a.species.habitat === "air" || a.species.habitat === "caveAir") {
      a.y = g.player.y + (g.player.crouching ? 1.05 : 1.38);
      a.airborne = true;
    } else if (a.floats) a.y = g.player.y + 1.05;
    else a.y = g.stage.collision.groundAt(a.x, a.z, g.player.y + 2, 0);
    a.visual.x = a.x;
    a.visual.y = a.y;
    a.visual.z = a.z;
    g.player.pitch = Math.atan2(a.y + a.h * 0.5 - (g.player.y + g.player.eye), dist);
    h.step(0.02, true);
    wild.step = step;
  };

  for (const [biome, id] of SPECIES) {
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
          x = w.volcano.x + w.volcano.rim + 28;
          z = w.volcano.z;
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
        h.setState({ x, y, z, yaw: 0.35, time: spec.biome === "caves" ? 0.55 : 0.36, god: true });
        h.spawn(spec.id, x + 2.4, z, 1, 0);
      },
      { biome, id },
    );
    await settle(page, 0.2);
    if (stage === "after") {
      const deadline = Date.now() + 20_000;
      let ready = false;
      while (Date.now() < deadline && !ready) {
        ready = await hooks(page, (h) => {
          h.step(0.05, true);
          return h.app.game.stage.wildlifeHeroes.group.children.some((child) => child.visible && child.type !== "Sprite");
        });
        if (!ready) await page.waitForTimeout(40);
      }
      await settle(page, 0.35);
    }
    const closeDist = await hooks(page, (h, spec) => {
      const a = h.app.game.sys.fauna.wildlife.list.find((c) => c.species.id === spec.id);
      if (!a) return 2.2;
      const close = Math.min(3.6, Math.max(1.35, a.length * 1.15 + a.h * 0.7));
      return spec.biome === "caves" ? Math.max(close, 2.8) : close;
    }, { id, biome });
    await hooks(page, frameAnimal, { id, dist: closeDist });
    const close = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    await writeFile(path.join(outDir, `${id}-close.jpg`), Buffer.from(close.data, "base64"));

    await hooks(page, frameAnimal, { id, dist: Math.min(5.6, Math.max(3.2, closeDist * 1.7)) });
    const habitat = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    await writeFile(path.join(outDir, `${id}-habitat.jpg`), Buffer.from(habitat.data, "base64"));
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

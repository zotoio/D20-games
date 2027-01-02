import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Logs ocean bus gain at the beach, ~40 m inland, ~150 m inland, and in the city.
 * Usage: pnpm --filter aegis-island build && node scripts/qa-ocean-shore.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa");
await mkdir(outDir, { recursive: true });

const srv = await serve(5196);
const browser = await launch();
const { page, errors } = await open(browser, `${srv.base}/play/?qa=1&seed=1977`);
const H = (fn, arg) => hooks(page, fn, arg);

const readings = {};

try {
  await waitScreen(page, "title");
  await page.mouse.click(320, 180);
  await H((h) => h.setSeed(1977));
  await waitScreen(page, null, 600_000);
  await page.mouse.click(320, 180);
  await H((h) => {
    h.manual(true);
    h.setState({ god: true });
  });

  const sites = await H((h) => {
    const w = h.app.stage.world;
    const spawn = w.spawn;
    const outward = Math.hypot(spawn.x, spawn.z) || 1;
    const ox = spawn.x / outward;
    const oz = spawn.z / outward;
    const walk = (target) => {
      let best = { x: spawn.x, z: spawn.z, d: Infinity };
      for (const sign of [1, -1]) {
        for (let r = 0; r <= 420; r += 2) {
          const x = spawn.x + ox * r * sign;
          const z = spawn.z + oz * r * sign;
          const probe = h.oceanAt(x, z);
          const err = Math.abs(probe.distance - target);
          if (err < best.d) best = { x, z, d: err, probe };
        }
      }
      return best;
    };
    const beach = walk(6);
    const inland40 = walk(40);
    const inland150 = walk(150);
    const city = { x: w.city.x, z: w.city.z };
    return { beach, inland40, inland150, city, spawn };
  });

  const measure = async (name, x, z) => {
    await H((h, at) => {
      h.setState({ x: at.x, z: at.z, god: true });
      h.step(1.2, false);
    }, { x, z });
    const probe = await H((h, at) => h.oceanAt(at.x, at.z), { x, z });
    const live = await H((h) => h.app.audio.oceanDebug());
    readings[name] = {
      x: +probe.x.toFixed(1),
      z: +probe.z.toFixed(1),
      y: +probe.y.toFixed(2),
      distance: +probe.distance.toFixed(1),
      sea: +probe.sea.toFixed(4),
      gain: +probe.gain.toFixed(5),
      liveGain: +live.gain.toFixed(5),
      cutoffHz: Math.round(probe.cutoffHz),
      pan: +probe.seaPan.toFixed(3),
      occlusion: +probe.seaOcclusion.toFixed(3),
      biome: probe.biome,
    };
    console.log(`${name}  dist=${readings[name].distance}m  gain=${readings[name].gain}  live=${readings[name].liveGain}  biome=${readings[name].biome}`);
  };

  await measure("beach", sites.beach.x, sites.beach.z);
  await measure("inland40", sites.inland40.x, sites.inland40.z);
  await measure("inland150", sites.inland150.x, sites.inland150.z);
  await measure("city", sites.city.x, sites.city.z);

  const attract = await H((h) => {
    const cam = h.app.stage.camera;
    return h.oceanAt(cam.position.x, cam.position.z, cam.position.y);
  });
  readings.attract = { distance: +attract.distance.toFixed(1), gain: +attract.gain.toFixed(5), sea: +attract.sea.toFixed(4) };

  const fail = [];
  if (!(readings.beach.gain > 0.08)) fail.push("beach gain too low");
  if (!(readings.beach.distance <= 18)) fail.push("beach sample is not near the waterline");
  if (!(readings.inland40.gain < readings.beach.gain * 0.9)) fail.push("40 m inland is not quieter than the beach");
  if (!(readings.inland150.gain < 0.002)) fail.push("150 m inland still has ocean gain");
  if (!(readings.city.gain < 0.004)) fail.push("city still has ocean gain");
  if (errors.length) fail.push(`console errors: ${errors.slice(0, 3).join(" | ")}`);

  const report = { game: "aegis-island", seed: 1977, readings, fail, errors };
  await writeFile(path.join(outDir, "ocean-shore-gain.json"), `${JSON.stringify(report, null, 2)}\n`);
  if (fail.length) {
    console.error(fail.join("\n"));
    process.exitCode = 1;
  } else {
    console.log("ocean shore QA passed");
  }
} finally {
  await browser.close();
  srv.stop();
}

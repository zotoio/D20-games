import { writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { ARGS, hooks, open, serve, waitScreen } from "./lib.mjs";

/** Ultra herd fps on the local GPU. */
const root = path.resolve(import.meta.dirname, "..");
const port = Number(process.env.CAPTURE_PORT ?? 5298);
const server = await serve(port);
const browser = await chromium.launch({
  headless: true,
  args: [...ARGS, "--enable-features=Vulkan", "--mute-audio", "--no-sandbox"],
});

try {
  const { page } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: 1920, height: 1080 });
  await waitScreen(page, "title", 180_000);
  await hooks(page, (h) => {
    h.settings({ quality: "ultra", weather: "clear", shadows: true, startKit: "all", grain: 0, temper: "tame", creatures: 0.82 });
    h.setSeed(1977);
  });
  await page.waitForTimeout(400);
  await waitScreen(page, null, 300_000);
  const placeHerd = (h) => {
    const g = h.app.game;
    const w = g.stage.world;
    g.sys.fauna.wildlife.clear();
    h.setState({ x: w.forest.x, z: w.forest.z, yaw: 0.2, time: 0.36, god: true });
    const ids = ["moss-tapir", "thornback", "fernstrider"];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 7 + (i % 3) * 2.2;
      h.spawn(ids[i % ids.length], w.forest.x + Math.sin(a) * r, w.forest.z + Math.cos(a) * r, 1, 0);
    }
  };
  await hooks(page, (h) => {
    const g = h.app.game;
    const w = g.stage.world;
    g.sys.fauna.wildlife.clear();
    h.setState({ x: w.forest.x, z: w.forest.z, yaw: 0.2, time: 0.36, god: true });
  });
  await page.waitForTimeout(600);
  await hooks(page, (h) => h.manual(false));
  const baseline = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        const tick = () => {
          frames++;
          if (performance.now() - t0 < 3000) requestAnimationFrame(tick);
          else resolve((frames * 1000) / (performance.now() - t0));
        };
        requestAnimationFrame(tick);
      }),
  );
  await hooks(page, (h) => h.manual(true));
  await hooks(page, placeHerd);
  await page.waitForTimeout(800);
  await hooks(page, (h) => {
    h.manual(true);
    for (let i = 0; i < 40; i++) h.step(0.05, true);
  });
  await page.waitForTimeout(400);
  await hooks(page, (h) => h.manual(false));
  await page.evaluate((fps) => {
    window.__WILDLIFE_BASELINE__ = fps;
  }, baseline);
  const sample = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        const tick = () => {
          frames++;
          if (performance.now() - t0 < 6000) requestAnimationFrame(tick);
          else {
            const ms = performance.now() - t0;
            const h = window.__GAME_TEST_HOOKS__;
            const gl = h.app.renderer.getContext();
            const ext = gl.getExtension("WEBGL_debug_renderer_info");
            resolve({
              fps: (frames * 1000) / ms,
              frames,
              ms,
              creatures: h.app.game.sys.fauna.wildlife.list.length,
              gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
              heroes: h.app.game.stage.wildlifeHeroes.group.children.length,
              baselineFps: window.__WILDLIFE_BASELINE__,
            });
          }
        };
        requestAnimationFrame(tick);
      }),
  );
  const out = path.join(root, "docs/qa/wildlife/fps.json");
  await writeFile(out, JSON.stringify(sample, null, 2));
  console.log(JSON.stringify(sample));
} finally {
  await browser.close();
  server.stop();
}

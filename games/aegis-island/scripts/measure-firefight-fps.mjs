import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

const PORT = 5198;
const server = await serve(PORT);
const browser = await launch();
const quality = process.env.FPS_QUALITY === "mobile" ? "mobile" : "ultra";
const width = quality === "mobile" ? 844 : 1920;
const height = quality === "mobile" ? 390 : 1080;
const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width, height });
const H = (fn, arg) => hooks(page, fn, arg);

try {
  await waitScreen(page, "title");
  await page.mouse.click(width / 2, height / 2);
  await H((h, q) => {
    h.settings({ quality: q, shadows: q !== "mobile", startKit: "all", infiniteAmmo: true, autosave: 300, pursuit: 0, damageTaken: 0.2, gore: true, frameCap: "none" });
    h.setSeed(1977);
  }, quality);
  await waitScreen(page, null, 600_000);
  await page.mouse.click(width / 2, height / 2);
  await H((h) => h.setState({ time: 0.42, god: true }));
  await H((h) => {
    const g = h.app.game;
    const p = g.player;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.sys.machines.hunt(i === 0 ? "stalker" : "drone", { x: p.x + Math.cos(a) * 10, y: p.y, z: p.z + Math.sin(a) * 10 });
    }
  });
  const sample = await page.evaluate(async () => {
    const h = window.__GAME_TEST_HOOKS__;
    h.app.input.engaged = true;
    const frames = [];
    const start = performance.now();
    await new Promise((resolve) => {
      const tick = (now) => {
        frames.push(now);
        h.app.input.fire = frames.length % 3 !== 0;
        if (now - start < 3000) requestAnimationFrame(tick);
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
    return {
      quality: h.app.settings().quality,
      frames: frames.length,
      medianMs,
      p95Ms,
      fps: medianMs ? 1000 / medianMs : 0,
      pacedFps: h.app.fpsNow ?? null,
      targetFps: h.app.quality?.targetFps ?? null,
      alive: h.app.game.sys.machines.list.filter((e) => e.alive).length,
    };
  });
  console.log(JSON.stringify({ sample, errors }, null, 2));
} finally {
  await browser.close();
  server.stop();
}

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa/aegis-blue-sight");
await mkdir(outDir, { recursive: true });

const srv = await serve(5194);
const browser = await launch();

async function enter(page) {
  const H = (fn, arg) => hooks(page, fn, arg);
  await waitScreen(page, "title");
  await page.getByRole("button", { name: "New Island" }).click();
  await page.fill("#seed", "1977");
  await page.getByRole("button", { name: "Land" }).click({ timeout: 180_000 });
  await waitScreen(page, null);
  await H((h) => {
    h.manual(true);
    h.settings({
      quality: "ultra",
      weather: "clear",
      shadows: true,
      startKit: "all",
      infiniteAmmo: true,
      grain: 0,
      fringe: 0,
      showClock: false,
      weaponLaser: false,
    });
    const sp = h.app.stage.world.spawn;
    h.setState({ x: sp.x + 10, z: sp.z + 14, yaw: 0.4, pitch: 0.02, time: 0.36, god: true });
    h.app.game.sys.arsenal.weapons.equip("rifle");
    h.step(0.5);
  });
  return H;
}

const metrics = { gpu: null, ultraFps: null, frames: [] };

try {
  {
    const { page, errors } = await open(browser, `${srv.base}/play/?qa=1&seed=1977`, { width: 1920, height: 1080 });
    const H = await enter(page);
    metrics.gpu = await H((h) => {
      const gl = h.app.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
    await page.screenshot({ path: path.join(outDir, "hip-1920-laser-off.png") });
    metrics.frames.push("docs/qa/aegis-blue-sight/hip-1920-laser-off.png");
    await H((h) => {
      h.settings({ weaponLaser: true });
      h.step(0.25);
    });
    await page.screenshot({ path: path.join(outDir, "hip-1920-laser-on.png") });
    metrics.frames.push("docs/qa/aegis-blue-sight/hip-1920-laser-on.png");
    await H((h) => {
      h.app.input.setTouchAim(true);
      h.step(1.2);
    });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(outDir, "ads-1920.png") });
    metrics.frames.push("docs/qa/aegis-blue-sight/ads-1920.png");
    await page.screenshot({
      path: path.join(outDir, "ads-1920-window-crop.png"),
      clip: { x: 860, y: 400, width: 220, height: 280 },
    });
    metrics.frames.push("docs/qa/aegis-blue-sight/ads-1920-window-crop.png");
    await H((h) => {
      h.app.input.setTouchAim(false);
      h.step(0.4);
    });
    await page.screenshot({
      path: path.join(outDir, "laser-on-muzzle-crop.png"),
      clip: { x: 1100, y: 500, width: 680, height: 420 },
    });
    metrics.frames.push("docs/qa/aegis-blue-sight/laser-on-muzzle-crop.png");

    const fps = await page.evaluate(async () => {
      const h = window.__GAME_TEST_HOOKS__;
      h.manual(false);
      const samples = [];
      let last = performance.now();
      await new Promise((resolve) => {
        const tick = (now) => {
          samples.push(1000 / Math.max(1, now - last));
          last = now;
          if (samples.length >= 90) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      h.manual(true);
      samples.sort((a, b) => a - b);
      return { median: samples[Math.floor(samples.length / 2)], min: samples[0], n: samples.length };
    });
    metrics.ultraFps = fps;
    if (errors.length) metrics.desktopErrors = errors;
    await page.context().close();
  }

  {
    const { page, errors } = await open(browser, `${srv.base}/play/?qa=1&seed=1977`, {
      width: 844,
      height: 390,
      hasTouch: true,
      isMobile: true,
    });
    const H = await enter(page);
    await H((h) => {
      h.settings({ weaponLaser: true, quality: "ultra" });
      h.step(0.25);
    });
    await page.screenshot({ path: path.join(outDir, "landscape-844x390.png") });
    metrics.frames.push("docs/qa/aegis-blue-sight/landscape-844x390.png");
    await H((h) => {
      h.app.input.setTouchAim(true);
      h.step(1.2);
    });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(outDir, "ads-844x390.png") });
    metrics.frames.push("docs/qa/aegis-blue-sight/ads-844x390.png");
    if (errors.length) metrics.mobileErrors = errors;
    await page.context().close();
  }
} finally {
  await browser.close();
  srv.stop();
}

await writeFile(path.join(outDir, "metrics.json"), JSON.stringify(metrics, null, 2));
console.log(JSON.stringify(metrics, null, 2));

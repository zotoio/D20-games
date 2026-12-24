import { hooks, launch, open, serve } from "./lib.mjs";

/**
 * Times frames in the places that cost most, at each level of detail, with no limit on the frame rate.
 * Without a limit the browser queues frames in bursts and then waits, so the middle gap between two of them says little:
 * "fps" counts every frame over six seconds, and "drawn ms" is one frame of game and picture with the card made to finish.
 * Usage: pnpm build && QA_GPU=1 pnpm pace      Numbers from a software renderer say nothing about players' machines.
 */
const { base, stop } = await serve();
const browser = await launch(["--disable-gpu-vsync", "--disable-frame-rate-limit"]);
const { page } = await open(browser, `${base}/?qa=1&seed=1977`, { width: 1920, height: 1080 });
const H = (fn, arg) => hooks(page, fn, arg);

const PLACES = {
  "orbit, cockpit": (h) => h.travel("vitrea"),
  "jungle, on foot": (h) => {
    h.travel("verdance");
    h.descend(h.app.game.place.planet.sites[0].id);
    h.out(20);
  },
  "ruins, on foot": (h) => {
    h.travel("carthage");
    h.descend(h.app.game.place.planet.sites[0].id);
    h.out(20);
  },
  "asteroid ring": (h) => h.travel("shards"),
  "aboard the Horizon": (h) => {
    h.travel("vitrea");
    h.give("horizon");
    h.stand("scan");
  },
};

try {
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  });
  console.log(renderer);
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.view.ready, null, { timeout: 90_000 });
  await page.getByRole("button", { name: "New career" }).click();
  const rows = [];
  for (const [place, go] of Object.entries(PLACES))
    for (const quality of ["low", "medium", "high"]) {
      await H((h, quality) => {
        h.manual(true);
        h.app.change("quality", quality);
        h.give("dart");
      }, quality);
      await H(go);
      await H((h) => {
        h.settle();
        h.manual(false);
      });
      await page.waitForTimeout(2000);
      const { mean, gaps } = await page.evaluate(
        () =>
          new Promise((done) => {
            const out = [];
            const start = performance.now();
            let last = start;
            const tick = (t) => {
              out.push(t - last);
              last = t;
              if (t - start < 6000) requestAnimationFrame(tick);
              else done({ mean: (last - start) / (out.length - 1), gaps: out.slice(1).sort((a, b) => a - b) });
            };
            requestAnimationFrame(tick);
          }),
      );
      const d = await H((h) => ({ triangles: h.getDiagnostics().triangles, scale: h.app.stage.scale, page: h.app.pageId }));
      const drawn = await H((h) => {
        h.manual(true);
        const out = [];
        for (let i = 0; i < 240; i++) {
          const t = performance.now();
          h.step(1 / 60);
          out.push(performance.now() - t);
        }
        return out.sort((a, b) => a - b);
      });
      const at = (ms, q) => +(ms[Math.floor((ms.length - 1) * q)] ?? Number.NaN).toFixed(2);
      rows.push({ place, quality, fps: Math.round(1000 / mean), "mean ms": +mean.toFixed(2), "median gap": at(gaps, 0.5), "p99 gap": at(gaps, 0.99), "drawn ms": at(drawn, 0.5), "drawn p99": at(drawn, 0.99), ...d });
    }
  console.table(rows);
} finally {
  await browser.close();
  stop();
}

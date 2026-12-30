// One mobile touch pass: portrait phone, tap through the title, confirm the canvas is alive.
import { launch, open, serve } from "./lib.mjs";

const { base, stop } = await serve();
const browser = await launch();
try {
  const { page, errors } = await open(browser, `${base}/play/?qa=1&seed=1977`, {
    width: 390,
    height: 844,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  });
  const diag = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  if (!diag.webgl) throw new Error("Helios Drift did not start WebGL on mobile");
  const quality = await page.evaluate(() => window.__ADAPTIVE_QUALITY__ ?? null);
  if (!quality?.preset) throw new Error("adaptive quality snapshot missing");
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(`ok helios mobile preset=${quality.preset} targetFps=${quality.targetFps}`);
} finally {
  await browser.close();
  stop();
}

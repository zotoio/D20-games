// One mobile touch pass: portrait phone, confirm the race canvas and quality snapshot.
import { launch, open, serve } from "./lib.mjs";

const server = await serve();
const browser = await launch();
try {
  const { page, errors } = await open(browser, `${server.base}/play/?qa=1`, {
    width: 390,
    height: 844,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  });
  const diag = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  if (!diag.page) throw new Error("Prism Overdrive did not boot on mobile");
  const quality = await page.evaluate(() => window.__ADAPTIVE_QUALITY__ ?? null);
  if (!quality?.preset) throw new Error("adaptive quality snapshot missing");
  if (errors.filter((e) => !/TensorFlow Lite|ERR_ABORTED/.test(e)).length) throw new Error(errors.join("\n"));
  console.log(`ok prism mobile preset=${quality.preset} targetFps=${quality.targetFps}`);
} finally {
  await browser.close();
  server.stop();
}

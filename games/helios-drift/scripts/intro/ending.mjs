/**
 * Films what follows the picture: the title card, the eyes opening and the live menu, one frame at a time from the
 * production build, into artifacts/tmp/ending. Only `mux.mjs` needs it, to make a copy of the whole opening for people
 * to watch outside the game.
 */
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { CUES, FPS, seconds } from "../../src/content/intro.ts";
import { launch, open, serve } from "../lib.mjs";
import { RATE, TAIL, tmp } from "./plan.mjs";

const out = path.join(tmp, "ending");
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const { base, stop } = await serve();
const browser = await launch();
try {
  const { page, errors } = await open(browser, `${base}/?qa=1&seed=1977&intro=1`, { width: 1920, height: 1080 });
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.view.ready && window.__GAME_TEST_HOOKS__.app.film?.phase === "playing", null, { timeout: 120_000 });
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    h.app.change("quality", "high");
    const { video, root } = h.app.film;
    video.pause();
    video.style.visibility = "hidden";
    root.querySelector(":scope > button").style.visibility = "hidden";
    Object.defineProperty(video, "currentTime", { get: () => window.clock });
    Object.defineProperty(video, "paused", { get: () => false });
  });
  const step = FPS / RATE;
  let n = 0;
  for (let f = CUES.black; f < CUES.end + TAIL; f += step) {
    await page.evaluate(([t, dt]) => {
      window.clock = t;
      window.__GAME_TEST_HOOKS__.app.frame(dt);
    }, [seconds(f), step / FPS]);
    await page.screenshot({ path: path.join(out, `${String(n++).padStart(4, "0")}.jpg`), type: "jpeg", quality: 97, timeout: 180_000 });
    if (n % 50 === 0) console.log(n);
  }
  console.log(`${n} frames`, errors);
} finally {
  await browser.close();
  stop();
}

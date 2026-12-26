// Plays the production build in a real browser. Run `pnpm build` first.
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const { CHROME_PATH } = process.env;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], ...(CHROME_PATH ? { executablePath: CHROME_PATH } : {}) });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

let failed = 0;
const check = (name, pass, detail) => {
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${JSON.stringify(detail)}`);
  if (!pass) failed++;
};

await page.goto(`${server.resolvedUrls.local[0]}?qa=1&seed=7`);
await page.waitForFunction(() => window.__GAME_TEST_HOOKS__);
const step = (seconds) =>
  page.evaluate((s) => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    h.step(s);
    return h.getDiagnostics();
  }, seconds);
const first = await step(0.1);
check("draws", first.calls > 2, first);
await page.keyboard.down("KeyD");
await step(2);
const moved = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.game.player.x);
await page.keyboard.up("KeyD");
check("steers", moved > 5, moved);
const end = await step(62);
check("ends", end.over && (await page.locator(".card").isVisible()), end);
for (let i = 0; i < 3; i++) await page.keyboard.press("KeyR");
const again = await step(0.1);
const drawn = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.game.stage.beacons.length + 2);
check("restarts without leaking", !again.over && again.geometries <= drawn, again);
if (process.env.QA_SHOT) await page.screenshot({ path: process.env.QA_SHOT });
check("console is clean", errors.length === 0, errors);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

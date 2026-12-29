// Capture Facetfall title, play, faces, help, mobile, and finale states. Loopback only.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa");
await mkdir(outDir, { recursive: true });
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  headless: true,
  args: ["--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--disable-focus-on-load"],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");

async function shot(page, name) {
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
}

async function boot(viewport, query = "", mobile = false) {
  const page = await browser.newPage({ viewport, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  await page.goto(`${baseUrl}/play/?qa=1&seed=1977${query}`);
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.manual(true));
  return page;
}

const desktop = await boot({ width: 1280, height: 720 }, "&qaGpu=NVIDIA%20GeForce%20RTX%204090");
await desktop.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, true));
await shot(desktop, "desktop-title");
await desktop.evaluate(() => {
  window.__GAME_TEST_HOOKS__.start();
  window.__GAME_TEST_HOOKS__.paintWell();
  window.__GAME_TEST_HOOKS__.step(0.45, true);
});
await shot(desktop, "desktop-play");
await desktop.evaluate(() => {
  window.__GAME_TEST_HOOKS__.forceChapter(6);
  window.__GAME_TEST_HOOKS__.paintWell();
  window.__GAME_TEST_HOOKS__.setFocus("dusk");
  window.__GAME_TEST_HOOKS__.step(0.4, true);
});
await shot(desktop, "desktop-dusk");
await desktop.evaluate(() => {
  window.__GAME_TEST_HOOKS__.forceChapter(6);
  window.__GAME_TEST_HOOKS__.paintWell();
  window.__GAME_TEST_HOOKS__.setFocus("void");
  window.__GAME_TEST_HOOKS__.step(0.4, true);
});
await shot(desktop, "desktop-void");
await desktop.evaluate(() => {
  window.__GAME_TEST_HOOKS__.forceChapter(6);
  window.__GAME_TEST_HOOKS__.paintWell();
  window.__GAME_TEST_HOOKS__.step(0.3, true);
});
await shot(desktop, "desktop-six");
await desktop.keyboard.press("KeyH");
await shot(desktop, "desktop-help");
await desktop.keyboard.press("KeyH");
await desktop.evaluate(() => {
  window.__GAME_TEST_HOOKS__.forceFinale(true);
  window.__GAME_TEST_HOOKS__.step(0.45, true);
});
await shot(desktop, "desktop-finale-win");
await desktop.close();

const loss = await boot({ width: 1280, height: 720 }, "&qaGpu=NVIDIA%20GeForce%20RTX%204090");
await loss.evaluate(() => {
  window.__GAME_TEST_HOOKS__.start();
  window.__GAME_TEST_HOOKS__.forceFinale(false);
  window.__GAME_TEST_HOOKS__.step(0.45, true);
});
await shot(loss, "desktop-finale-loss");
await loss.close();

const low = await boot({ width: 1280, height: 720 }, "&qaGpu=Intel%20UHD%20Graphics%20630");
await low.evaluate(() => {
  window.__GAME_TEST_HOOKS__.start();
  window.__GAME_TEST_HOOKS__.forceChapter(6);
  window.__GAME_TEST_HOOKS__.paintWell();
  window.__GAME_TEST_HOOKS__.step(0.3, true);
});
await shot(low, "desktop-low");
await low.close();

const phone = await boot({ width: 390, height: 844 }, "", true);
await phone.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, true));
await shot(phone, "phone-title");
await phone.evaluate(() => {
  window.__GAME_TEST_HOOKS__.start();
  window.__GAME_TEST_HOOKS__.paintWell();
  window.__GAME_TEST_HOOKS__.step(0.45, true);
});
await shot(phone, "phone-play");
await phone.close();

const land = await boot({ width: 844, height: 390 }, "", true);
await land.evaluate(() => {
  window.__GAME_TEST_HOOKS__.start();
  window.__GAME_TEST_HOOKS__.forceChapter(2);
  window.__GAME_TEST_HOOKS__.paintWell();
  window.__GAME_TEST_HOOKS__.step(0.3, true);
});
await shot(land, "phone-landscape");
await land.close();

await browser.close();
await server.close();
console.log(`wrote captures to ${outDir}`);

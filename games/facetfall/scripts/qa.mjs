// Plays the production build of Facetfall and writes QA evidence. Loopback only.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "artifacts/qa");
await mkdir(outDir, { recursive: true });
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const { CHROME_PATH } = process.env;
const browser = await chromium.launch({
  headless: true,
  args: ["--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--disable-focus-on-load"],
  ...(CHROME_PATH ? { executablePath: CHROME_PATH } : {}),
});
const errors = [];
const check = (name, pass, detail) => {
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${JSON.stringify(detail)}`);
  if (!pass) failed++;
};
let failed = 0;
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");

async function runViewport(name, viewport) {
  const page = await browser.newPage({ viewport, hasTouch: viewport.width < 500 });
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  await page.goto(`${baseUrl}/`);
  check(`${name} showcase`, (await page.title()).includes("Facetfall"), { title: await page.title() });
  await page.goto(`${baseUrl}/play/?qa=1&seed=1977`);
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.manual(true);
    window.__GAME_TEST_HOOKS__.start();
    window.__GAME_TEST_HOOKS__.paintWell();
  });
  const diag = await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.4, true));
  await page.screenshot({ path: path.join(outDir, `${name}-play.png`) });
  const look = await page.evaluate(() => window.__GAME_TEST_HOOKS__.look());
  check(`${name} draws`, diag.screen === "play" && diag.calls > 0, diag);
  check(`${name} not blank`, look && look.mean > 12 && look.black < 0.9 && look.spread > 2, look);
  await page.keyboard.press("ArrowRight");
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, true));
  await page.keyboard.press("KeyL");
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, true));
  const cleared = await page.evaluate(() => window.__GAME_TEST_HOOKS__.fillAndClear());
  check(`${name} fillAndClear`, cleared.cleared === true, cleared);
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.forceChapter(2);
    window.__GAME_TEST_HOOKS__.rotateCube(1);
    window.__GAME_TEST_HOOKS__.paintWell();
  });
  const after = await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.2, true));
  await page.screenshot({ path: path.join(outDir, `${name}-rotated.png`) });
  check(`${name} cube rotate`, after.focus === "tide" && after.faces >= 2, after);
  await page.keyboard.press("KeyH");
  await page.screenshot({ path: path.join(outDir, `${name}-help.png`) });
  await page.close();
}

await runViewport("desktop", { width: 1280, height: 720 });
await runViewport("mobile", { width: 390, height: 844 });
check("zero console errors", errors.length === 0, errors);
await writeFile(
  path.join(root, "artifacts/evidence.json"),
  `${JSON.stringify({ failed, errors, captures: ["desktop-play", "mobile-play"] }, null, 2)}\n`,
);
await browser.close();
await server.close();
if (failed) process.exit(1);

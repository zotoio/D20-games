// Plays the production build of Beach Cows in a real browser and captures gameplay screenshots. Run `pnpm build` first.
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });

function resolveBrowserExecutable() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  try {
    const bundled = chromium.executablePath();
    if (bundled && existsSync(bundled)) return bundled;
  } catch {
    // Fall back to system Chrome/Chromium below.
  }
  for (const candidate of ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium"]) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

const executablePath = resolveBrowserExecutable();
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  ...(executablePath ? { executablePath } : {}),
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

let failed = 0;
const check = (name, pass, detail) => {
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${JSON.stringify(detail)}`);
  if (!pass) failed++;
};

const baseUrl = server.resolvedUrls.local[0];
await page.goto(`${baseUrl}play/?qa=1&seed=7`);
await page.waitForFunction(() => window.__GAME_TEST_HOOKS__);

const diag = () => page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
await page.evaluate(() => {
  window.__GAME_TEST_HOOKS__.manual(true);
  window.__GAME_TEST_HOOKS__.step(0.2, true);
});
const first = await diag();
check("draws grey-box scene", first.calls > 10 && first.cowsAlive === 3, first);

// Verify direct keyboard steering works.
await page.keyboard.down("KeyD");
await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.8, false));
const movedX = (await diag()).playerX;
await page.keyboard.up("KeyD");
check("keyboard steers player", movedX > 2.5, { movedX });

// Drive the core loop through the greedy bot for 18s to show active feeding, gulls, tide, and rival farmers!
await page.evaluate(() => window.__GAME_TEST_HOOKS__.playBot("greedy", 18, true));
// Step briefly until a rival farmer is aiming so the gameplay screenshot captures the clear shotgun warning cone too (if triggered within 8s).
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  for (let i = 0; i < 80; i++) {
    if (h.app.sim.rivals.some((r) => r.state === "aim") || h.app.sim.over) break;
    h.playBot("greedy", 0.1, false);
  }
  h.app.stage.sync(h.app.sim);
  h.app.stage.render();
  h.app.frame(0, true);
});
const mid = await diag();
check("core loop feeds cows and scores", mid.playerFeeds >= 2 && mid.score > 20, mid);

const shotDir = path.join(root, "artifacts/qa");
await mkdir(shotDir, { recursive: true });
const shotPath = process.env.QA_SHOT ?? path.join(shotDir, "gameplay.png");
await page.screenshot({ path: shotPath });

// Finish the round via careful bot and verify win/lose end card appears.
await page.evaluate(() => window.__GAME_TEST_HOOKS__.playBot("careful", 65, true));
const finished = await diag();
const cardVisible = await page.locator(".card").isVisible();
check("round finishes with end card", Boolean(finished.over) && cardVisible, { over: finished.over, score: finished.score, cardVisible });

// Restart three times and verify GPU geometries do not leak.
const baselineGeos = first.geometries;
for (let i = 0; i < 3; i++) await page.keyboard.press("KeyR");
await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.1, true));
const afterRestart = await diag();
check("restarts cleanly without geometry leaks", !afterRestart.over && afterRestart.geometries <= baselineGeos + 2, {
  baselineGeos,
  afterGeos: afterRestart.geometries,
  seed: afterRestart.seed,
});

// Verify showcase page loads cleanly too.
await page.goto(baseUrl);
const showcaseTitle = await page.title();
check("showcase page loads", showcaseTitle.includes("Beach Cows"), { showcaseTitle });

check("console is clean", errors.length === 0, errors);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

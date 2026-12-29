// Plays the production build of Beach Cows in a real browser and captures a first-person gameplay screenshot.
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
const farm = await diag();
check("starts in farmyard intro (first person)", farm.chapter === "farm_feed" && farm.playerZ < -24 && farm.calls > 5, farm);

// Walk through a shortened intro via chapter skipping helpers, then verify beach contest.
await page.evaluate(() => {
  window.__GAME_TEST_HOOKS__.skipToBeach();
  window.__GAME_TEST_HOOKS__.step(0.3, true);
});
const beach = await diag();
check("skipToBeach reaches beach contest", beach.chapter === "beach_play" && beach.cowsAlive === 3, beach);

await page.keyboard.down("KeyW");
await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.7, false));
const moved = await diag();
await page.keyboard.up("KeyW");
check("WASD moves in first person", Math.abs(moved.playerZ - beach.playerZ) > 1.5 || Math.abs(moved.playerX - beach.playerX) > 1.5, {
  before: { x: beach.playerX, z: beach.playerZ },
  after: { x: moved.playerX, z: moved.playerZ },
});

// Short active beach play for a readable first-person screenshot (before the win card).
await page.evaluate(() => window.__GAME_TEST_HOOKS__.playBot("greedy", 8, true));
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  for (let i = 0; i < 60; i++) {
    if (h.app.sim.rivals.some((r) => r.state === "aim") || h.app.sim.gateOpen || h.app.sim.over) break;
    h.playBot("greedy", 0.08, false);
  }
  // Face toward beach center / cows and tip the camera down for readable FP indicators.
  const cow = h.app.sim.cows.find((c) => c.state !== "departed") ?? h.app.sim.cows[0];
  if (cow) {
    h.app.sim.player.yaw = Math.atan2(cow.x - h.app.sim.player.x, cow.z - h.app.sim.player.z);
  }
  h.app.sim.player.pitch = -0.22;
  h.app.frame(0, true);
});
const mid = await diag();
check("core loop feeds cows from first person", mid.playerFeeds >= 1 && mid.score > 5 && !mid.over, mid);

const shotDir = path.join(root, "artifacts/qa");
await mkdir(shotDir, { recursive: true });
const shotPath = process.env.QA_SHOT ?? path.join(shotDir, "gameplay.png");
await page.screenshot({ path: shotPath });

// Drive careful bot long enough to open the gate and leave (or at least finish somehow).
await page.evaluate(() => window.__GAME_TEST_HOOKS__.playBot("careful", 120, true));
const finished = await diag();
const cardVisible = await page.locator(".card").isVisible();
check("round finishes with end card", Boolean(finished.over) && cardVisible, {
  over: finished.over,
  chapter: finished.chapter,
  score: finished.score,
  gateOpen: finished.gateOpen,
  cardVisible,
});

const baselineGeos = beach.geometries;
for (let i = 0; i < 3; i++) await page.keyboard.press("KeyR");
await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.15, true));
const afterRestart = await diag();
check("restarts cleanly without geometry leaks", afterRestart.chapter === "farm_feed" && afterRestart.geometries <= baselineGeos + 8, {
  baselineGeos,
  afterGeos: afterRestart.geometries,
  chapter: afterRestart.chapter,
});

await page.goto(baseUrl);
const showcaseTitle = await page.title();
check("showcase page loads", showcaseTitle.includes("Beach Cows"), { showcaseTitle });

check("console is clean", errors.length === 0, errors);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

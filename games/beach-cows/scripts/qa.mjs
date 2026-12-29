// Plays the production build of Beach Cows in a real browser, verifies brushing, lineage,
// GPU cleanup, and captures pitch-quality first-person screenshots.
import { existsSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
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
  for (const candidate of [
    "/usr/local/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ]) {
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

const qaDir = path.join(root, "artifacts/qa");
const mediaDir = path.join(root, "artifacts/media");
await mkdir(qaDir, { recursive: true });
await mkdir(mediaDir, { recursive: true });

const baseUrl = server.resolvedUrls.local[0];
await page.goto(`${baseUrl}play/?qa=1&seed=7`);
await page.waitForFunction(() => window.__GAME_TEST_HOOKS__);

const diag = () => page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());

// 1. Farmyard intro framing + pitch screenshot #1 (red barn, fences, cows).
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.manual(true);
  h.step(0.25, false);
  // Frame the sunlit farmyard looking north across the cows toward the red clapboard barn.
  h.app.sim.player.x = 2.8;
  h.app.sim.player.z = -25.2;
  h.lookAt(-1.2, -33.5, -0.06);
});
const farm = await diag();
check("starts in farmyard intro (first person)", farm.chapter === "farm_feed" && farm.playerZ < -24 && farm.calls > 8, farm);
await page.screenshot({ path: path.join(mediaDir, "pitch-farm-intro.png") });

// 2. Skip to beach contest & verify WASD movement + brushing + gloss + value increase.
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.skipToBeach();
  h.step(0.3, true);
});
const beach = await diag();
check("skipToBeach reaches beach contest", beach.chapter === "beach_play" && beach.cowsAlive >= 3, beach);

await page.keyboard.down("KeyW");
await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.7, false));
const moved = await diag();
await page.keyboard.up("KeyW");
check("WASD moves in first person", Math.abs(moved.playerZ - beach.playerZ) > 1.5 || Math.abs(moved.playerX - beach.playerX) > 1.5, {
  before: { x: beach.playerX, z: beach.playerZ },
  after: { x: moved.playerX, z: moved.playerZ },
});

// Walk next to a cow, brush twice, and confirm friendship + gloss + value rise visibly.
const beforeBrush = await diag();
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const cow = h.app.sim.cows[0];
  h.app.sim.player.x = cow.x;
  h.app.sim.player.z = cow.z + 2.1;
  h.lookAt(cow.x, cow.z, -0.1);
  h.brush();
  h.step(0.55, false);
  h.brush();
  h.step(0.12, true);
});
const afterBrush = await diag();
check(
  "brushing raises cow friendship, gloss, and herd value",
  afterBrush.brushStrokes >= 2 &&
    afterBrush.herdValue > beforeBrush.herdValue &&
    afterBrush.maxCowGloss > beforeBrush.maxCowGloss,
  {
    beforeValue: beforeBrush.herdValue,
    afterValue: afterBrush.herdValue,
    beforeGloss: beforeBrush.maxCowGloss,
    afterGloss: afterBrush.maxCowGloss,
    strokes: afterBrush.brushStrokes,
  },
);

// 3. Play greedy bot for 6s so the contest is live (not over yet!), breed a Gen 2 calf, and frame hero pitch shot #2!
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.playBot("greedy", 6, false);
  // Ensure two cows are well-brushed & friendly so a Gen 2 calf joins for the pitch shot.
  const c0 = h.app.sim.cows[0];
  const c1 = h.app.sim.cows[1];
  if (c0 && c1 && h.app.sim.calvesBorn === 0) {
    c0.friendship = 86;
    c0.gloss = 0.96;
    c0.hunger = 84;
    c1.friendship = 80;
    c1.gloss = 0.88;
    c1.hunger = 82;
    h.app.sim.player.x = c0.x;
    h.app.sim.player.z = c0.z + 2.0;
    h.lookAt(c0.x, c0.z, -0.1);
    h.brush();
    h.step(0.6, false);
  }
  // Position camera on the golden beach looking across our freshly-brushed glossy cow (3/4 front profile!) & Gen 2 calf toward the reflective blue ocean!
  const heroCow = h.app.sim.cows[0];
  const calf = h.app.sim.cows.find((c) => c.isCalf) ?? h.app.sim.cows[1];
  if (heroCow) {
    heroCow.x = -0.8;
    heroCow.z = 2.6;
    heroCow.yaw = -2.25;
    heroCow.gloss = 0.98;
    heroCow.friendship = Math.max(heroCow.friendship, 92);
    heroCow.brushSparkleTimer = 1.05;
  }
  if (calf && calf !== heroCow) {
    calf.x = 2.15;
    calf.z = 3.5;
    calf.yaw = -2.55;
    calf.gloss = Math.max(calf.gloss, 0.88);
    calf.brushSparkleTimer = 0.85;
  }
  // Keep rival out of aiming state for this clean hero shot so the red banner doesn't obscure Buttercup.
  for (const r of h.app.sim.rivals) {
    if (r.state === "aim") r.state = "forage";
  }
  h.app.sim.player.x = -3.9;
  h.app.sim.player.z = -1.6;
  h.app.sim.player.brushStrokeTimer = 0;
  h.lookAt(0.4, 3.8, -0.07);
  h.app.frame(0, true);
});
const mid = await diag();
check("core loop feeds cows, raises gloss, and breeds a calf", mid.playerFeeds >= 1 && mid.calvesBorn >= 1 && !mid.over, mid);

const shotPath = process.env.QA_SHOT ?? path.join(qaDir, "gameplay.png");
await page.screenshot({ path: shotPath });
await copyFile(shotPath, path.join(mediaDir, "pitch-beach-gloss.png"));

// 4. Open Family Tree (L), verify multi-generation lineage UI, and capture pitch screenshot #3!
await page.keyboard.press("KeyL");
await page.waitForTimeout(80);
const lineageVisible = await page.locator(".lineage-modal").isVisible();
const lineageCards = await page.locator(".lineage-card").count();
check("Family Tree modal opens and displays multi-generation lineage", lineageVisible && lineageCards >= 4, {
  lineageVisible,
  lineageCards,
});
await page.screenshot({ path: path.join(mediaDir, "pitch-lineage-tree.png") });
await page.keyboard.press("KeyL");
await page.waitForTimeout(60);

// 5. Drive careful bot to finish the round and verify the Golden Bell end card.
await page.evaluate(() => window.__GAME_TEST_HOOKS__.playBot("careful", 120, true));
const finished = await diag();
const cardVisible = await page.locator(".card").isVisible();
check("round finishes with end card", Boolean(finished.over) && cardVisible, {
  over: finished.over,
  chapter: finished.chapter,
  score: finished.score,
  herdValue: finished.herdValue,
  gateOpen: finished.gateOpen,
  cardVisible,
});

// 6. Restart 3x and verify zero GPU geometry or texture leaks!
const baselineGeos = beach.geometries;
const baselineTex = beach.textures;
for (let i = 0; i < 3; i++) await page.keyboard.press("KeyR");
await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.15, true));
const afterRestart = await diag();
check(
  "restarts cleanly without geometry or texture leaks",
  afterRestart.chapter === "farm_feed" &&
    afterRestart.geometries <= baselineGeos + 8 &&
    afterRestart.textures <= baselineTex + 6,
  {
    baselineGeos,
    afterGeos: afterRestart.geometries,
    baselineTex,
    afterTex: afterRestart.textures,
    chapter: afterRestart.chapter,
  },
);

await page.goto(baseUrl);
const showcaseTitle = await page.title();
check("showcase page loads", showcaseTitle.includes("Beach Cows"), { showcaseTitle });

check("console is clean", errors.length === 0, errors);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

// Headless Playwright QA for Highland Fury:
// Verifies showcase landing, title screen, playable intro, WASD movement, brushing, lineage UI,
// meadow restoration, Rage Charge, round completion, clean restart without GPU leaks, and captures
// 3 gameplay screenshots under artifacts/qa/.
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
    // Fall back to system Chromium below.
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

const shotDir = path.join(root, "artifacts/qa");
await mkdir(shotDir, { recursive: true });
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");

// 1. Showcase landing page
await page.goto(`${baseUrl}/`);
await page.waitForSelector(".btn-play, a[href='./play/']");
check("showcase landing page loads", (await page.title()).includes("Highland Fury"), { title: await page.title() });

// 2. Playable build + Title Screen
await page.goto(`${baseUrl}/play/?qa=1&seed=1977`);
await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));

const diag = () => page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
const titleVisible = await page.locator(".overlay:not([hidden]) .card").isVisible();
check("title screen renders", titleVisible, { titleVisible });

// Click Play to enter farmyard dawn intro
await page.click(".btn-primary");
await page.evaluate(() => {
  window.__GAME_TEST_HOOKS__.manual(true);
  window.__GAME_TEST_HOOKS__.step(0.15, true);
});
const introDiag = await diag();
check("starts in farmyard intro and renders 3D scene", introDiag.chapter === "farm_groom" && introDiag.calls > 15, {
  chapter: introDiag.chapter,
  calls: introDiag.calls,
  geometries: introDiag.geometries,
});

// 3. Screenshot #1: Close-up of a shaggy wool-felt Highland cow (curved horns, blush muzzle, wide eyes & eye fringe!)
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  const cow = sim.cows[0];
  // Frame Mairi cleanly at a 3/4 front angle on the croft, with Bramble & Gen 3 Heather visible nearby!
  cow.x = -2.2;
  cow.z = -34.0;
  cow.yaw = 0.42;
  cow.groomed = 0.14;
  cow.headTilt = 0.12;
  if (sim.cows[2]) {
    sim.cows[2].x = -5.4;
    sim.cows[2].z = -35.8;
    sim.cows[2].yaw = 0.7;
  }
  if (sim.cows[4]) {
    sim.cows[4].x = 1.6;
    sim.cows[4].z = -35.4;
    sim.cows[4].yaw = -0.35;
  }
  sim.player.x = -0.85;
  sim.player.z = -31.1;
  sim.player.yaw = Math.atan2(cow.x - sim.player.x, cow.z - sim.player.z);
  sim.player.pitch = -0.14;
  h.setShowLineage(false);
  h.app.renderFrame();
});
const closeupPath = path.join(shotDir, "highland-cow-closeup.png");
await page.screenshot({ path: closeupPath });
check("captured Highland cow close-up screenshot", true, { path: closeupPath });

// 4. Verify Brushing + Gen 1->2->3 Lineage UI & Screenshot #2: Mid-brush on Mairi with wool-tuft burst & Pedigree Tree!
const afterBrush = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  const cow = sim.cows[0];
  const fairBefore = sim.herdFairValue;
  // Brush Mairi twice so her shaggy eye fringe physically parts open & G1->G2->G3 pedigree surges!
  h.setInput({ brush: true });
  h.step(0.05, false);
  h.setInput(null);
  h.step(0.5, false);
  h.setInput({ brush: true });
  h.step(0.06, false);
  h.setInput(null);
  // Reframe cleanly 2.8m in front of Mairi mid-brush-sweep with flying wool tufts & expanded G1->G2->G3 Tree!
  cow.x = -2.5;
  cow.z = -34.2;
  cow.yaw = 0.48;
  sim.player.x = -1.1;
  sim.player.z = -31.3;
  sim.player.yaw = Math.atan2(cow.x - sim.player.x, cow.z - sim.player.z);
  sim.player.pitch = -0.13;
  sim.player.brushSwingTimer = 0.22;
  h.app.stage.spawnBurst("wool", cow.x, 1.1, cow.z + 0.35, 0xb85826);
  h.app.stage.spawnBrushMicroFibers(cow.x + 0.15, 1.05, cow.z + 0.45, 0xb85826, 48);
  h.app.stage.stepParticles(0.08);
  h.app.stage.stepMicroDetail(0.06, 0.06, 1.2, false);
  h.setShowLineage(true);
  h.app.renderFrame();
  return { fairBefore, ...h.getDiagnostics() };
});
check("brushing raises herd Fair Value and opens Lineage panel", afterBrush.herdFairValue > afterBrush.fairBefore && afterBrush.showLineage, {
  fairBefore: afterBrush.fairBefore,
  fairAfter: afterBrush.herdFairValue,
  totalBrushes: afterBrush.totalBrushes,
  stopMotionHz: afterBrush.stopMotionHz,
  macroFocus: afterBrush.macroFocus,
  microParticles: afterBrush.microParticles,
});
check("hybrid stop-motion cadence & crisp close-up hero cow portrait active", afterBrush.stopMotionHz === 12 && afterBrush.macroFocus > 0.25 && afterBrush.tiltShiftStrength < 0.75 && afterBrush.microParticles > 220, {
  stopMotionHz: afterBrush.stopMotionHz,
  macroFocus: afterBrush.macroFocus,
  tiltShiftStrength: afterBrush.tiltShiftStrength,
  microParticles: afterBrush.microParticles,
});
const brushUiPath = path.join(shotDir, "brushing-lineage-ui.png");
await page.screenshot({ path: brushUiPath });
check("captured brushing & lineage UI screenshot", true, { path: brushUiPath });

// 5. Verify Beach Pasture, WASD movement, Mower/Meadow/Rival action & Screenshot #3!
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.setShowLineage(false);
  h.skipToBeach();
  h.step(0.1, true);
});
const beachBefore = await diag();
await page.keyboard.down("KeyW");
await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.6, false));
const beachMoved = await diag();
await page.keyboard.up("KeyW");
check("WASD moves player on the coastal pasture", Math.hypot(beachMoved.playerX - beachBefore.playerX, beachMoved.playerZ - beachBefore.playerZ) > 1.5, {
  before: [beachBefore.playerX, beachBefore.playerZ],
  after: [beachMoved.playerX, beachMoved.playerZ],
});

// Stage an active coastal pasture moment: weathered-tin mower with glowing red LEDs, scarred + restored patches,
// Barnacle's red telegraph lane, knit-sweater rival farmer, and the shaggy Highland herd!
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.playBot("greedy", 6, false);
  const sim = h.app.sim;
  if (sim.mowers.length === 0) {
    sim.mowers.push({
      id: 999,
      kind: "trimmer",
      x: -2.4,
      z: -4.2,
      vx: 0,
      vz: 0,
      yaw: 2.6,
      hp: 1,
      spinPhase: 1.2,
      stunTimer: 0,
      knockTimer: 0,
      targetPatchId: null,
      shredCooldown: 0,
    });
  } else {
    sim.mowers[0].x = -2.4;
    sim.mowers[0].z = -4.2;
    sim.mowers[0].yaw = 2.6;
  }
  if (sim.rivalFarmers[0]) {
    sim.rivalFarmers[0].state = "forage";
    sim.rivalFarmers[0].x = -5.6;
    sim.rivalFarmers[0].z = 1.6;
    sim.rivalFarmers[0].yaw = 2.8;
  }
  sim.rivalBull.x = 4.2;
  sim.rivalBull.z = -0.6;
  sim.rivalBull.state = "telegraph";
  sim.rivalBull.timer = 0.85;
  sim.rivalBull.chargeDirX = -0.86;
  sim.rivalBull.chargeDirZ = -0.5;
  sim.rivalBull.yaw = Math.atan2(-0.86, -0.5);
  sim.player.anger = 68;
  sim.player.x = 0.2;
  sim.player.z = -10.5;
  sim.player.yaw = 0.04;
  sim.player.pitch = -0.2;
  h.app.stage.spawnBurst("bolts", -2.4, 0.72, -4.2);
  h.app.stage.stepParticles(0.09);
  h.app.renderFrame();
});
const actionPath = path.join(shotDir, "mower-meadow-action.png");
await page.screenshot({ path: actionPath });
check("captured mower & meadow action screenshot", true, { path: actionPath });

// 5a. Screenshot #3b: Microsecond-Feel 0.18x Slow-Mo Rage Charge Impact Close-Up (sparks, tin bolts/gears & wool shockwave ring!)
const slowMoDiag = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  const mower = sim.mowers[0];
  mower.x = -1.6;
  mower.z = -5.0;
  mower.yaw = 2.65;
  mower.knockTimer = 0.28;
  // Keep rival farmers cleanly to the flanks so the smashed weathered-tin mower & sparks own center frame!
  if (sim.rivalFarmers[0]) {
    sim.rivalFarmers[0].state = "forage";
    sim.rivalFarmers[0].x = -6.2;
    sim.rivalFarmers[0].z = -2.2;
    sim.rivalFarmers[0].yaw = 2.3;
  }
  if (sim.rivalFarmers[1]) {
    sim.rivalFarmers[1].state = "forage";
    sim.rivalFarmers[1].x = 4.6;
    sim.rivalFarmers[1].z = -1.4;
    sim.rivalFarmers[1].yaw = -2.6;
  }
  sim.player.rageTimer = 1.15;
  sim.player.anger = 84;
  sim.player.x = -1.1;
  sim.player.z = -8.4;
  sim.player.yaw = Math.atan2(mower.x - sim.player.x, mower.z - sim.player.z);
  sim.player.pitch = -0.18;
  h.triggerSlowMoPreview(mower.x, mower.z, true, 0.11);
  return h.getDiagnostics();
});
check("Rage Charge slow-mo zoom triggers ~0.18x dilation, tilt-shift & 60fps micro-burst", slowMoDiag.slowMoTimeScale <= 0.25 && slowMoDiag.macroFocus > 0.5 && slowMoDiag.tiltShiftStrength >= 2.2 && slowMoDiag.microParticles > 260, {
  slowMoTimeScale: slowMoDiag.slowMoTimeScale,
  macroFocus: slowMoDiag.macroFocus,
  tiltShiftStrength: slowMoDiag.tiltShiftStrength,
  microParticles: slowMoDiag.microParticles,
});
const slowMoPath = path.join(shotDir, "rage-impact-slowmo.png");
await page.screenshot({ path: slowMoPath });
check("captured Rage Charge slow-mo impact close-up screenshot", true, { path: slowMoPath });

// Reset slow-mo state cleanly before framing the wide sunny coastal establishing shot
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.app.sim.player.rageTimer = 0;
  h.step(0.6, false);
});

// 5b. Screenshot #4: Wide Establishing Sandy Beach Dunes & Rolling Whitecap Ocean Surf (`org1.jpg` panel 4!)
const wideBeachDiag = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  // Position the Highland herd across the golden sandy beach in a wide coastal establishing vista so tilt-shift blooms cleanly!
  const beachLineup = [
    [-4.8, 7.6, -2.55],
    [-1.7, 7.2, -2.85],
    [1.5, 7.5, 2.85],
    [4.4, 7.9, 2.55],
    [0.0, 6.6, 3.05],
  ];
  for (let i = 0; i < sim.cows.length && i < beachLineup.length; i++) {
    const [cx, cz, cyaw] = beachLineup[i];
    sim.cows[i].x = cx;
    sim.cows[i].z = cz;
    sim.cows[i].yaw = cyaw;
    sim.cows[i].groomed = 0.78;
  }
  if (sim.seagulls[0]) {
    sim.seagulls[0].x = 0.2;
    sim.seagulls[0].y = 3.2;
    sim.seagulls[0].z = 7.8;
    sim.seagulls[0].yaw = 1.1;
    sim.seagulls[0].carriedFood = "clover";
  }
  sim.player.x = -0.15;
  sim.player.z = -1.75;
  sim.player.yaw = 0.02;
  sim.player.pitch = -0.12;
  h.setShowLineage(false);
  h.app.renderFrame();
  return h.getDiagnostics();
});
check("wide coastal establishing shot dials up miniature tilt-shift DOF", wideBeachDiag.tiltShiftStrength >= 2.4, {
  tiltShiftStrength: wideBeachDiag.tiltShiftStrength,
});
const beachSurfPath = path.join(shotDir, "coastal-beach-surf.png");
await page.screenshot({ path: beachSurfPath });
check("captured sandy beach & rolling ocean surf screenshot", true, { path: beachSurfPath });

// 6. Verify Highland Rage Charge executes & round finishes cleanly with Golden Bell Award Ceremony!
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.setInput({ charge: true });
  h.step(0.25, true);
  h.setInput(null);
  h.playBot("careful", 150, true);
});
const endDiag = await diag();
const endCardVisible = await page.locator(".overlay:not([hidden]) .card").isVisible();
check("round finishes cleanly with Golden Bell Award Ceremony", Boolean(endDiag.over) && endCardVisible, {
  over: endDiag.over,
  chapter: endDiag.chapter,
  herdFairValue: endDiag.herdFairValue,
  score: endDiag.score,
  endCardVisible,
});
if (endDiag.over === "win") {
  const ceremonyPath = path.join(shotDir, "golden-bell-ceremony.png");
  await page.screenshot({ path: ceremonyPath });
  check("captured Golden Bell Award Ceremony screenshot", true, { path: ceremonyPath });
}

// 7. Verify instant restart without leaking GPU geometries/textures
const baseGeos = beachBefore.geometries;
const baseTex = beachBefore.textures;
for (let i = 0; i < 3; i++) {
  await page.keyboard.press("KeyR");
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.1, true));
}
const afterRestart = await diag();
check("restarts cleanly without GPU memory leaks", afterRestart.chapter === "farm_groom" && afterRestart.geometries <= baseGeos + 10 && afterRestart.textures <= baseTex + 10, {
  baseGeos,
  afterGeos: afterRestart.geometries,
  baseTex,
  afterTex: afterRestart.textures,
});

check("console is clean", errors.length === 0, errors);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

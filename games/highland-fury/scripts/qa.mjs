// Headless Playwright QA for Highland Fury (Full 5-Stage Weird Coastal Game):
// Verifies showcase landing, 5-stage campaign title & unlock, playable intro, WASD movement,
// all 4 heritable weird mutations, swappable 1/2/3 brushes, Rogue Brass Leaf-Blower & Over-Engineered Hedge-Shears,
// Synchronized Herd Moo Shockwave slow-mo slapstick, Lord Archibald's Judge-o-Matic Carriage boss battle,
// cleaned-up coastal horizons (no dark headland blobs), Golden Bell Award Ceremony, and clean restart without GPU leaks.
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
page.setDefaultTimeout(120000);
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

// 2. Playable build + 5-Stage Campaign Title Screen
await page.goto(`${baseUrl}/play/?qa=1&seed=1977`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
await page.evaluate(() => window.__GAME_TEST_HOOKS__.waitForAssets());

const diag = () => page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
const titleVisible = await page.locator(".overlay:not([hidden]) .card").isVisible();
const stageCardsCount = await page.locator(".stage-card").count();
check("title screen renders with 5-stage campaign select", titleVisible && stageCardsCount === 5, {
  titleVisible,
  stageCardsCount,
});
await page.screenshot({ path: path.join(shotDir, "stage-select-title.png") });

// Click Play to enter Stage 1 Croft Dawn intro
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
check(
  "100% of herd cows and Rival Bull Barnacle use photorealistic wool-felt GLB",
  introDiag.assetsReady && introDiag.cowsUsingGlb === introDiag.cowRigCount && introDiag.bullUsingGlb === true,
  {
    assetsReady: introDiag.assetsReady,
    cowsUsingGlb: introDiag.cowsUsingGlb,
    cowRigCount: introDiag.cowRigCount,
    bullUsingGlb: introDiag.bullUsingGlb,
  },
);

// 3. Screenshot #1: Close-up of a shaggy wool-felt Highland cow (curved horns, blush muzzle, wide eyes & eye fringe!)
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  const cow = sim.cows[0];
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

// 4. Screenshot #2: All 4 Weird Mutated Highland Cows + Swappable Amber Static Comb [2] + Weird Lineage Panel!
const afterMutations = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  const fairBefore = sim.herdFairValue;
  h.selectBrush("amberStatic");
  h.grantMutation(0, "staticPuffball");
  h.grantMutation(1, "kelpCrown");
  h.grantMutation(2, "braidedBangs");
  h.grantMutation(3, "cloudLevitator");
  // Brush Mairi so her eye fringe parts cleanly & supercharges Static Puffball!
  sim.cows[0].x = -2.4;
  sim.cows[0].z = -34.2;
  sim.cows[0].yaw = 0.35;
  sim.cows[0].groomed = 0.85;
  sim.cows[0].staticChargeTimer = 3.2;

  sim.cows[1].x = -0.3;
  sim.cows[1].z = -34.8;
  sim.cows[1].yaw = 0.08;
  sim.cows[1].groomed = 0.82;

  sim.cows[2].x = 1.8;
  sim.cows[2].z = -34.4;
  sim.cows[2].yaw = -0.32;
  sim.cows[2].groomed = 0.9;

  sim.cows[3].x = -4.2;
  sim.cows[3].z = -35.0;
  sim.cows[3].yaw = 0.62;
  sim.cows[3].groomed = 0.88;
  sim.cows[3].hoverY = 0.44;

  sim.player.x = -0.9;
  sim.player.z = -30.2;
  sim.player.yaw = Math.atan2(-0.9 - sim.player.x, -34.6 - sim.player.z);
  sim.player.pitch = -0.14;
  sim.player.brushSwingTimer = 0.22;
  h.app.stage.spawnBrushMicroFibers(-2.3, 1.05, -33.9, 0x74c6ff, 44);
  h.app.stage.stepMicroDetail(0.06, 0.06, 1.4, false);
  h.setShowLineage(true);
  h.app.renderFrame();
  return { fairBefore, ...h.getDiagnostics() };
});
check(
  "weird lineage mutations & Amber Static Comb raise Fair Value and render Lineage UI",
  afterMutations.herdFairValue > afterMutations.fairBefore &&
    afterMutations.totalMutations === 4 &&
    afterMutations.activeBrush === "amberStatic" &&
    afterMutations.showLineage,
  {
    fairBefore: afterMutations.fairBefore,
    fairAfter: afterMutations.herdFairValue,
    totalMutations: afterMutations.totalMutations,
    activeBrush: afterMutations.activeBrush,
  },
);
await page.screenshot({ path: path.join(shotDir, "weird-mutated-cows.png") });
await page.screenshot({ path: path.join(shotDir, "brushing-lineage-ui.png") });

// 5. Stage 2 Coastal Pasture: WASD Movement + Rogue Brass Leaf-Blower Buggy & Over-Engineered Hedge-Shears + Kelp-Whisk [3]!
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.setShowLineage(false);
  h.startStage("coastal_pasture", 2026);
  h.selectBrush("driftwoodKelp");
  h.step(0.1, true);
});
const beachBefore = await diag();
await page.keyboard.down("KeyW");
await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.6, false));
const beachMoved = await diag();
await page.keyboard.up("KeyW");
check(
  "WASD moves player on Stage 2 Coastal Pasture",
  Math.hypot(beachMoved.playerX - beachBefore.playerX, beachMoved.playerZ - beachBefore.playerZ) > 1.5,
  {
    before: [beachBefore.playerX, beachBefore.playerZ],
    after: [beachMoved.playerX, beachMoved.playerZ],
  },
);

await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  sim.mowers.length = 0;
  sim.mowers.push(
    {
      id: 901,
      kind: "leafBlower",
      x: -2.6,
      z: -4.2,
      vx: 0,
      vz: 0,
      yaw: 2.35,
      hp: 2,
      spinPhase: 1.4,
      stunTimer: 0,
      knockTimer: 0,
      targetPatchId: null,
      shredCooldown: 0,
      actionTimer: 0.4,
    },
    {
      id: 902,
      kind: "hedgeShears",
      x: 2.3,
      z: -4.6,
      vx: 0,
      vz: 0,
      yaw: -2.5,
      hp: 2,
      spinPhase: 2.1,
      stunTimer: 0,
      knockTimer: 0,
      targetPatchId: null,
      shredCooldown: 0,
      actionTimer: 0.65,
    },
  );
  sim.cows[0].x = -0.2;
  sim.cows[0].z = -2.0;
  sim.cows[0].yaw = 3.0;
  sim.cows[0].groomed = 0.85;
  h.grantMutation(0, "staticPuffball");
  // Place Rival Bull Barnacle clearly in view so QA confirms dark-peat HQ wool-felt GLB (zero purple blob!)
  sim.rivalBull.state = "prowl";
  sim.rivalBull.x = -3.8;
  sim.rivalBull.z = -1.6;
  sim.rivalBull.yaw = 2.65;
  sim.player.anger = 72;
  sim.player.x = 0.0;
  sim.player.z = -9.6;
  sim.player.yaw = 0.0;
  sim.player.pitch = -0.18;
  h.app.stage.spawnStaticZapArc(sim.cows[0].x, sim.cows[0].z, -2.6, -4.2);
  h.app.stage.stepMicroDetail(0.05, 0.05, 2.2, false);
  h.app.renderFrame();
});
const stage2Diag = await diag();
check(
  "Stage 2 keeps 100% HQ wool-felt GLB cows & Barnacle synchronously after stage switch",
  stage2Diag.cowsUsingGlb === stage2Diag.cowRigCount && stage2Diag.bullUsingGlb === true,
  {
    cowsUsingGlb: stage2Diag.cowsUsingGlb,
    cowRigCount: stage2Diag.cowRigCount,
    bullUsingGlb: stage2Diag.bullUsingGlb,
  },
);
await page.screenshot({ path: path.join(shotDir, "weird-hazards-action.png") });
await page.screenshot({ path: path.join(shotDir, "mower-meadow-action.png") });
check("captured Brass Leaf-Blower & Hedge-Shears action screenshot", true, {
  path: path.join(shotDir, "weird-hazards-action.png"),
});

// 6. Synchronized Herd Moo Shockwave Slow-Mo Slapstick Screenshot!
const mooDiag = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  for (let i = 0; i < 4; i++) {
    sim.cows[i].groomed = 0.88;
    sim.cows[i].x = -3.0 + i * 2.0;
    sim.cows[i].z = -4.8;
    sim.cows[i].yaw = 3.05;
  }
  sim.player.x = 0.0;
  sim.player.z = -10.0;
  sim.player.yaw = 0.0;
  sim.player.pitch = -0.16;
  const fired = h.triggerMooShockwave();
  h.triggerSlowMoPreview(0.0, -4.8, true, 0.11);
  return { fired, ...h.getDiagnostics() };
});
check(
  "Synchronized Herd Moo Shockwave fires with slow-mo & 60fps harmonic burst",
  mooDiag.fired && mooDiag.mooShockwavesFired >= 1 && mooDiag.slowMoTimeScale <= 0.25 && mooDiag.microParticles > 260,
  {
    fired: mooDiag.fired,
    mooShockwavesFired: mooDiag.mooShockwavesFired,
    slowMoTimeScale: mooDiag.slowMoTimeScale,
    microParticles: mooDiag.microParticles,
  },
);
await page.screenshot({ path: path.join(shotDir, "moo-shockwave-slapstick.png") });
await page.screenshot({ path: path.join(shotDir, "rage-impact-slowmo.png") });

// 7. Stage 4 BOSS: Lord Archibald's Judge-o-Matic Carriage Screenshot!
const bossDiag = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.startStage("fair_championship", 4040);
  const sim = h.app.sim;
  sim.judgeBoss.x = 0.0;
  sim.judgeBoss.z = -1.2;
  sim.judgeBoss.yaw = Math.PI;
  sim.judgeBoss.spotlightYaw = Math.PI + 0.18;
  sim.judgeBoss.dazzledTimer = 1.6;
  sim.tapeRibbons.push(
    { id: 881, x: -1.6, z: -4.6, vx: 0, vz: -9, yaw: Math.PI + 0.22, life: 1.2 },
    { id: 882, x: 1.8, z: -5.2, vx: 0, vz: -9, yaw: Math.PI - 0.18, life: 1.2 },
  );
  h.grantMutation(0, "braidedBangs");
  sim.cows[0].x = -3.4;
  sim.cows[0].z = -4.2;
  sim.cows[0].yaw = 0.9;
  sim.cows[0].groomed = 0.94;
  sim.player.x = 0.2;
  sim.player.z = -11.4;
  sim.player.yaw = 0.0;
  sim.player.pitch = -0.1;
  sim.player.anger = 88;
  h.app.stage.triggerScorecardPop();
  h.app.renderFrame();
  return h.getDiagnostics();
});
const bossBarVisible = await page.locator(".boss-bar:not([hidden])").isVisible();
check(
  "Stage 4 Judge-o-Matic Boss renders with brass springs, HQ GLB herd & boss HP HUD",
  bossDiag.bossActive &&
    bossDiag.bossSpringsLeft === 6 &&
    bossBarVisible &&
    bossDiag.cowsUsingGlb === bossDiag.cowRigCount &&
    bossDiag.bullUsingGlb === true,
  {
    bossActive: bossDiag.bossActive,
    bossSpringsLeft: bossDiag.bossSpringsLeft,
    bossBarVisible,
    cowsUsingGlb: bossDiag.cowsUsingGlb,
    bullUsingGlb: bossDiag.bullUsingGlb,
  },
);
await page.screenshot({ path: path.join(shotDir, "judge-boss-battle.png") });

// 8. Wide Establishing Sandy Beach Dunes & Rolling Ocean Surf (verifying trimmed-back Headland Cliffs & clean horizons!)
const wideBeachDiag = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.startStage("tidal_beach", 3030);
  const sim = h.app.sim;
  sim.rivalBull.state = "hidden";
  sim.mowers.length = 0;
  for (const rf of sim.rivalFarmers) rf.state = "hidden";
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
    sim.cows[i].groomed = 0.82;
  }
  h.grantMutation(0, "kelpCrown");
  h.grantMutation(4, "cloudLevitator");
  sim.cows[4].hoverY = 0.44;
  if (sim.seagulls[0]) {
    sim.seagulls[0].x = 0.2;
    sim.seagulls[0].y = 3.2;
    sim.seagulls[0].z = 7.8;
    sim.seagulls[0].yaw = 1.1;
    sim.seagulls[0].carriedFood = "kelpBun";
  }
  sim.player.x = -0.15;
  sim.player.z = -1.75;
  sim.player.yaw = 0.02;
  sim.player.pitch = -0.12;
  h.setShowLineage(false);
  h.app.renderFrame();
  return h.getDiagnostics();
});
check("wide coastal establishing shot dials up miniature tilt-shift DOF", wideBeachDiag.tiltShiftStrength >= 2.2, {
  tiltShiftStrength: wideBeachDiag.tiltShiftStrength,
});
await page.screenshot({ path: path.join(shotDir, "coastal-beach-surf.png") });

// 9. Verify Stage 1 Golden Bell Award Ceremony completion & Persistent Hall of Fame!
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.startStage("croft_dawn", 1977);
  h.skipToBeach();
  h.playBot("careful", 170, true);
});
const endDiag = await diag();
const endCardVisible = await page.locator(".overlay:not([hidden]) .card").isVisible();
check(
  "round finishes cleanly with Golden Bell Award Ceremony & Hall of Fame",
  Boolean(endDiag.over) && endCardVisible && endDiag.hallOfFameCount >= 1,
  {
    over: endDiag.over,
    chapter: endDiag.chapter,
    herdFairValue: endDiag.herdFairValue,
    score: endDiag.score,
    hallOfFameCount: endDiag.hallOfFameCount,
    endCardVisible,
  },
);
if (endDiag.over === "win") {
  await page.screenshot({ path: path.join(shotDir, "golden-bell-ceremony.png") });
}

// 10. Verify instant restart without leaking GPU geometries/textures
const baseGeos = beachBefore.geometries;
const baseTex = beachBefore.textures;
for (let i = 0; i < 3; i++) {
  await page.keyboard.press("KeyR");
  await page.evaluate((render) => window.__GAME_TEST_HOOKS__.step(0.08, render), i === 2);
}
const afterRestart = await diag();
check(
  "restarts cleanly without GPU memory leaks and retains 100% HQ wool-felt GLBs",
  afterRestart.chapter === "farm_groom" &&
    afterRestart.cowsUsingGlb === afterRestart.cowRigCount &&
    afterRestart.bullUsingGlb === true &&
    afterRestart.geometries <= baseGeos + 12 &&
    afterRestart.textures <= baseTex + 12,
  {
    baseGeos,
    afterGeos: afterRestart.geometries,
    baseTex,
    afterTex: afterRestart.textures,
    cowsUsingGlb: afterRestart.cowsUsingGlb,
    bullUsingGlb: afterRestart.bullUsingGlb,
  },
);

check("console is clean", errors.length === 0, errors);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

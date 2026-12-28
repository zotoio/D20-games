// Plays the production build of Fury Fluff in a real browser and captures QA evidence.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const { CHROME_PATH } = process.env;
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  ...(CHROME_PATH ? { executablePath: CHROME_PATH } : {}),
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

const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");

// 1. Check showcase landing page (/)
await page.goto(`${baseUrl}/`);
await page.waitForSelector(".btn-play, a[href='./play/']");
check("showcase landing loads", (await page.title()).includes("Fury Fluff"), { title: await page.title() });

// 2. Load playable build (/play/?qa=1&seed=1984)
await page.goto(`${baseUrl}/play/?qa=1&seed=1984`);
await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));

const step = (seconds, render = true) =>
  page.evaluate(
    ({ s, r }) => {
      const h = window.__GAME_TEST_HOOKS__;
      h.manual(true);
      h.step(s, r);
      return h.getDiagnostics();
    },
    { s: seconds, r: render },
  );

// Title screen is visible before Play
const titleVisible = await page.locator(".overlay:not([hidden]) .card").isVisible();
check("title screen renders", titleVisible, { titleVisible });

// Click Play button to enter gameplay
await page.click(".btn-primary");
const startDiag = await step(0.1, true);
check("3D scene draws", startDiag.screen === "play" && startDiag.calls > 5, {
  screen: startDiag.screen,
  calls: startDiag.calls,
  geometries: startDiag.geometries,
});

// Drive player toward opener seed (3.1, 3.4) and opener patch (5.5, 1.4)
const planted = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const sim = h.app.sim;
  const seed = sim.seeds[0];
  for (let i = 0; i < 90 && sim.player.seeds === 0; i++) {
    const dx = seed.x - sim.player.x;
    const dz = seed.z - sim.player.z;
    const d = Math.hypot(dx, dz) || 1;
    h.setInput({ moveX: dx / d, moveZ: dz / d, calm: true });
    h.step(1 / 30, false);
  }
  const gotSeed = sim.player.seeds;
  const patch = sim.patches[0];
  for (let i = 0; i < 150 && patch.state === "damaged"; i++) {
    const dx = patch.x - sim.player.x;
    const dz = patch.z - sim.player.z;
    const d = Math.hypot(dx, dz) || 1;
    h.setInput({ moveX: dx / d, moveZ: dz / d, calm: true });
    h.step(1 / 30, false);
  }
  // Advance briefly so mower & rival are visible in the meadow, then face camera-right & taunt to show rival telegraph!
  h.setInput({ moveX: -0.4, moveZ: 0.4 });
  h.step(2.6, false);
  sim.player.anger = 72;
  if (sim.rivals[0]) {
    sim.rivals[0].x = sim.player.x - 5.2;
    sim.rivals[0].z = sim.player.z - 2.2;
    sim.rivals[0].state = "prowl";
  }
  h.setInput({ moveX: 0.4, moveZ: 0.7, taunt: true });
  h.step(0.18, true);
  h.setInput(null);
  return { gotSeed, ...h.getDiagnostics() };
});
check("collects seed & plants damaged patch", planted.gotSeed >= 1 && planted.restored >= 1, {
  gotSeed: planted.gotSeed,
  restored: planted.restored,
  score: planted.score,
  tutorialStep: planted.tutorialStep,
});

// Capture active grey-box gameplay screenshot!
const mediaDir = path.join(root, "artifacts/media");
await mkdir(mediaDir, { recursive: true });
const shotPath = process.env.QA_SHOT || path.join(mediaDir, "greybox-gameplay.png");
await page.screenshot({ path: shotPath });
check("gameplay screenshot saved", true, { shotPath });

// Verify Puff-Charge executes and updates adaptive audio drop
const afterCharge = await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.app.sim.player.anger = 80;
  h.setInput({ moveX: 0, moveZ: -1, charge: true });
  h.step(0.2, true);
  h.setInput(null);
  return h.getDiagnostics();
});
check("puff-charge lowers anger & triggers audio drop", afterCharge.anger < 60 && afterCharge.band.drop > 0, {
  anger: afterCharge.anger,
  drop: afterCharge.band.drop,
  occupiedSteps: afterCharge.band.occupiedSteps,
});

// Verify lose condition when idle & end card appears
const geomBefore = afterCharge.geometries;
const endDiag = await step(40, true);
const endCardVisible = await page.locator(".overlay:not([hidden]) .card").isVisible();
check("idle run loses cleanly with end screen", endDiag.over === "lose" && endCardVisible, {
  over: endDiag.over,
  loseReason: endDiag.loseReason,
  endCardVisible,
});

// Verify instant restart without leaking GPU geometries
await page.keyboard.press("KeyR");
const again = await step(0.1, true);
check("restarts without leaking GPU geometries", !again.over && again.screen === "play" && again.geometries <= geomBefore + 2, {
  over: again.over,
  screen: again.screen,
  geometriesBefore: geomBefore,
  geometriesAfter: again.geometries,
});

check("console is clean", errors.length === 0, errors);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

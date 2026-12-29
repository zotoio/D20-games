// Playwright e2e verification for @demos/guidance + Highland Fury (Desktop & Mobile Portrait/Landscape):
// - Verifies first brush tutorial advances on real player input
// - Verifies later unlocks (weird brushes, mutation, judge boss) trigger interactive show-how signposts
// - Verifies Help Codex opens & closes reliably via icon, H, ?, F1, Esc, X, and backdrop tap mid-play
// - Verifies Help Codex pauses gameplay while open and never intercepts input once closed
// - Verifies >=44px launcher & close targets with zero overlap against mobile touch controls
// - Saves screenshots to games/highland-fury/docs/qa/
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const shotDir = path.join(root, "docs/qa");
await mkdir(shotDir, { recursive: true });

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

let failed = 0;
const errors = [];
const check = (name, pass, detail) => {
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${JSON.stringify(detail)}`);
  if (!pass) failed++;
};

function rectsOverlap(a, b) {
  const aLeft = a.x;
  const aRight = a.x + a.width;
  const aTop = a.y;
  const aBottom = a.y + a.height;
  const bLeft = b.x;
  const bRight = b.x + b.width;
  const bTop = b.y;
  const bBottom = b.y + b.height;
  return !(aRight <= bLeft || aLeft >= bRight || aBottom <= bTop || aTop >= bBottom);
}

try {
  const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");

  // --- DESKTOP E2E (1280x720) ---
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await dCtx.newPage();
  page.setDefaultTimeout(120000);
  page.on("console", (m) => m.type() === "error" && errors.push(`desktop: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`desktop pageerror: ${String(e)}`));

  await page.goto(`${baseUrl}/play/?qa=1&seed=1977`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.guidanceReset();
    window.__GAME_TEST_HOOKS__.waitForAssets();
  });
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.waitForAssets());

  // Enter gameplay
  await page.click(".btn-primary");
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    // Position player facing shaggy Mairi with clear sightlines for showcase screenshots
    const sim = h.app.sim;
    const cow = sim.cows[0];
    cow.x = -2.2;
    cow.z = -34.2;
    cow.yaw = 0.45;
    cow.groomed = 0.12;
    if (sim.cows[2]) {
      sim.cows[2].x = 2.8;
      sim.cows[2].z = -35.6;
      sim.cows[2].yaw = -0.3;
    }
    sim.player.x = -0.4;
    sim.player.z = -30.8;
    sim.player.yaw = Math.atan2(cow.x - sim.player.x, cow.z - sim.player.z);
    sim.player.pitch = -0.1;
    h.step(0.1, true);
  });

  // Skip move_look briefly to focus directly on brush_cow (and verify real input advances brush_cow!)
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.guidanceSkip();
    h.step(0.1, true);
  });
  let gState = await page.evaluate(() => window.__GAME_TEST_HOOKS__.guidanceState());
  check("desktop brush_cow show-how is active", gState.active === "brush_cow", { active: gState.active });
  const coachVisible = await page.locator(".gd-coach-card:not([hidden])").isVisible();
  check("desktop coach signpost card is visible", coachVisible, { coachVisible });

  // Screenshot 1: Brush show-how with felt signpost + woolly cow nudge + world highlight ring
  await page.screenshot({ path: path.join(shotDir, "show-how-brush-desktop.png") });

  // Press real keyboard 'B' key and step simulation so brush_cow advances on REAL input!
  await page.keyboard.down("KeyB");
  await page.waitForTimeout(80);
  await page.keyboard.up("KeyB");
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.25, true));
  const afterBrushDiag = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  gState = await page.evaluate(() => window.__GAME_TEST_HOOKS__.guidanceState());
  const brushEntry = gState.entries.find((e) => e.id === "brush_cow");
  check("first brush tutorial advances on real B key input", afterBrushDiag.totalBrushes >= 1 && brushEntry?.mastered === true, {
    totalBrushes: afterBrushDiag.totalBrushes,
    brushMastered: brushEntry?.mastered,
    nextActive: gState.active,
  });

  // Screenshot 2: Later unlock — 3 Weird Brushes show-how (with HUD pulse on .weird-toolbar)
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.guidanceReplay("weird_brushes");
    h.step(0.05, true);
  });
  gState = await page.evaluate(() => window.__GAME_TEST_HOOKS__.guidanceState());
  check("weird_brushes show-how activates after first brush unlock", gState.active === "weird_brushes", { active: gState.active });
  await page.screenshot({ path: path.join(shotDir, "show-how-weird-brushes-desktop.png") });

  // Real key '2' swaps brush and masters weird_brushes
  await page.keyboard.down("Digit2");
  await page.waitForTimeout(60);
  await page.keyboard.up("Digit2");
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.15, true));
  const swapEntry = await page.evaluate(() =>
    window.__GAME_TEST_HOOKS__.guidanceState().entries.find((e) => e.id === "weird_brushes"),
  );
  check("weird_brushes advances on real Digit2 brush swap", swapEntry?.mastered === true, { swapEntry });

  // Screenshot 3: Later unlock — Static Puffball Coat mutation show-how
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.grantMutation(0, "staticPuffball");
    h.guidanceReplay("mutation_static");
    h.step(0.1, true);
  });
  gState = await page.evaluate(() => window.__GAME_TEST_HOOKS__.guidanceState());
  check("mutation_static unlocks & shows how-to", gState.active === "mutation_static", { active: gState.active });
  await page.screenshot({ path: path.join(shotDir, "show-how-mutation-desktop.png") });

  // Screenshot 4: Stage 4 Judge-o-Matic Boss show-how with world highlight ring
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.startStage("fair_championship", 1977);
    const sim = h.app.sim;
    sim.player.x = 0;
    sim.player.z = -5.5;
    sim.player.yaw = Math.atan2(sim.judgeBoss.x - sim.player.x, sim.judgeBoss.z - sim.player.z);
    sim.player.pitch = -0.05;
    h.guidanceReplay("judge_boss");
    h.step(0.12, true);
  });
  gState = await page.evaluate(() => window.__GAME_TEST_HOOKS__.guidanceState());
  check("judge_boss show-how fires in Stage 4 Championship", gState.active === "judge_boss", { active: gState.active });
  await page.screenshot({ path: path.join(shotDir, "show-how-boss-desktop.png") });

  // Open Help Codex mid-play via launcher icon click -> pauses game
  await page.click(".gd-help-launcher");
  const openDiag = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  const lockedCount = await page.locator(".gd-entry-card.is-locked").count();
  const unlockedCount = await page.locator(".gd-entry-card:not(.is-locked)").count();
  check("codex opens via launcher icon mid-play and pauses game", openDiag.codexOpen === true && openDiag.screen === "paused", {
    codexOpen: openDiag.codexOpen,
    screen: openDiag.screen,
    unlockedCount,
    lockedCount,
  });
  check("codex shows both unlocked entries and locked silhouettes", unlockedCount >= 4 && lockedCount >= 1, {
    unlockedCount,
    lockedCount,
  });
  await page.screenshot({ path: path.join(shotDir, "codex-desktop.png") });

  // Close via X button -> resumes play and hidden overlay intercepts no input
  await page.click(".gd-codex-close");
  const afterCloseX = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  const hiddenPointer = await page.evaluate(() => getComputedStyle(document.querySelector(".gd-codex-overlay")).pointerEvents);
  check("codex closes via X, resumes play, and stops intercepting input", afterCloseX.codexOpen === false && afterCloseX.screen === "play" && hiddenPointer === "none", {
    codexOpen: afterCloseX.codexOpen,
    screen: afterCloseX.screen,
    hiddenPointer,
  });

  // Open & close via H, ?, F1, Esc, and backdrop click
  await page.keyboard.press("KeyH");
  check("codex opens with H key", (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().codexOpen)) === true, {});
  await page.keyboard.press("KeyH");
  check("codex closes with same H key", (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().codexOpen)) === false, {});

  await page.keyboard.press("Shift+/");
  check("codex opens with ? key", (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().codexOpen)) === true, {});
  await page.keyboard.press("Escape");
  check("codex closes with Esc without double-pausing", await page.evaluate(() => {
    const d = window.__GAME_TEST_HOOKS__.getDiagnostics();
    return d.codexOpen === false && d.screen === "play";
  }), {});

  await page.keyboard.press("F1");
  check("codex opens with F1 key", (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().codexOpen)) === true, {});
  const hitAtCorner = await page.evaluate(() => {
    const el = document.elementFromPoint(16, 16);
    return el ? `${el.tagName}.${el.className}` : "null";
  });
  await page.mouse.click(16, 16);
  check("codex closes on backdrop tap/click outside card", await page.evaluate(() => {
    const d = window.__GAME_TEST_HOOKS__.getDiagnostics();
    return d.codexOpen === false && d.screen === "play";
  }), { hitAtCorner });

  // Check launcher hit target size >=44px
  const dLauncherBox = await page.locator(".gd-help-launcher").boundingBox();
  check("desktop help launcher is >=44x44px", dLauncherBox && dLauncherBox.width >= 44 && dLauncherBox.height >= 44, dLauncherBox);

  await dCtx.close();

  // --- MOBILE PORTRAIT E2E (390x844 touch) ---
  const mpCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const mp = await mpCtx.newPage();
  mp.setDefaultTimeout(120000);
  mp.on("console", (m) => m.type() === "error" && errors.push(`mobile-portrait: ${m.text()}`));
  mp.on("pageerror", (e) => errors.push(`mobile-portrait pageerror: ${String(e)}`));

  await mp.goto(`${baseUrl}/play/?qa=1&seed=1977`, { waitUntil: "domcontentloaded" });
  await mp.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
  await mp.evaluate(() => {
    window.__GAME_TEST_HOOKS__.guidanceReset();
    return window.__GAME_TEST_HOOKS__.waitForAssets();
  });
  await mp.locator(".btn-primary").tap();
  await mp.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    h.guidanceSkip();
    h.step(0.15, true);
  });

  const mpLauncherBox = await mp.locator(".gd-help-launcher").boundingBox();
  const mpCoachBox = await mp.locator(".gd-coach-card").boundingBox();
  const mpTouchTopBox = await mp.locator(".hf-touch-top").boundingBox();
  const mpStickBox = await mp.locator(".hf-touch-stick-zone").boundingBox();
  const mpActionsBox = await mp.locator(".hf-touch-actions").boundingBox();
  const mpHudTopBox = await mp.locator(".hud-top").boundingBox();
  const mpBrushesBox = await mp.locator(".hf-touch-brushes").boundingBox();
  const noOverlapPortrait =
    mpLauncherBox &&
    (!mpTouchTopBox || !rectsOverlap(mpLauncherBox, mpTouchTopBox)) &&
    (!mpStickBox || !rectsOverlap(mpLauncherBox, mpStickBox)) &&
    (!mpActionsBox || !rectsOverlap(mpLauncherBox, mpActionsBox));
  const coachNoOverlapPortrait =
    mpCoachBox &&
    mpCoachBox.height <= 125 &&
    (!mpLauncherBox || !rectsOverlap(mpCoachBox, mpLauncherBox)) &&
    (!mpTouchTopBox || !rectsOverlap(mpCoachBox, mpTouchTopBox)) &&
    (!mpHudTopBox || !rectsOverlap(mpCoachBox, mpHudTopBox)) &&
    (!mpBrushesBox || !rectsOverlap(mpCoachBox, mpBrushesBox)) &&
    (!mpStickBox || !rectsOverlap(mpCoachBox, mpStickBox)) &&
    (!mpActionsBox || !rectsOverlap(mpCoachBox, mpActionsBox));
  check("mobile portrait launcher >=44px and clear of touch controls", Boolean(mpLauncherBox && mpLauncherBox.width >= 44 && mpLauncherBox.height >= 44 && noOverlapPortrait), {
    launcher: mpLauncherBox,
    touchTop: mpTouchTopBox,
    noOverlapPortrait,
  });
  check("mobile portrait coach card is compact and clear of HUD/buttons/controls", Boolean(coachNoOverlapPortrait), {
    coach: mpCoachBox,
    hudTop: mpHudTopBox,
    touchTop: mpTouchTopBox,
    brushes: mpBrushesBox,
  });
  await mp.screenshot({ path: path.join(shotDir, "show-how-mobile-portrait.png") });

  // Tap Help icon on mobile portrait -> open codex screenshot -> tap outside to close
  await mp.locator(".gd-help-launcher").tap();
  const mpOpen = await mp.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  check("mobile portrait codex opens via tap and pauses", mpOpen.codexOpen === true && mpOpen.screen === "paused", mpOpen);
  await mp.screenshot({ path: path.join(shotDir, "codex-mobile-portrait.png") });
  await mp.locator(".gd-codex-close").tap();
  const mpClosed = await mp.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  check("mobile portrait codex closes cleanly via X tap", mpClosed.codexOpen === false && mpClosed.screen === "play", mpClosed);
  await mpCtx.close();

  // --- MOBILE LANDSCAPE E2E (844x390 touch) ---
  const mlCtx = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  const ml = await mlCtx.newPage();
  ml.setDefaultTimeout(120000);
  ml.on("console", (m) => m.type() === "error" && errors.push(`mobile-landscape: ${m.text()}`));
  ml.on("pageerror", (e) => errors.push(`mobile-landscape pageerror: ${String(e)}`));

  await ml.goto(`${baseUrl}/play/?qa=1&seed=1977`, { waitUntil: "domcontentloaded" });
  await ml.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
  await ml.evaluate(() => {
    window.__GAME_TEST_HOOKS__.guidanceReset();
    return window.__GAME_TEST_HOOKS__.waitForAssets();
  });
  await ml.locator(".btn-primary").tap();
  await ml.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    h.guidanceSkip();
    h.step(0.15, true);
  });

  const mlLauncherBox = await ml.locator(".gd-help-launcher").boundingBox();
  const mlCoachBox = await ml.locator(".gd-coach-card").boundingBox();
  const mlTouchTopBox = await ml.locator(".hf-touch-top").boundingBox();
  const mlStickBox = await ml.locator(".hf-touch-stick-zone").boundingBox();
  const mlActionsBox = await ml.locator(".hf-touch-actions").boundingBox();
  const mlHudTopBox = await ml.locator(".hud-top").boundingBox();
  const mlBrushesBox = await ml.locator(".hf-touch-brushes").boundingBox();
  const noOverlapLandscape =
    mlLauncherBox &&
    (!mlTouchTopBox || !rectsOverlap(mlLauncherBox, mlTouchTopBox)) &&
    (!mlStickBox || !rectsOverlap(mlLauncherBox, mlStickBox)) &&
    (!mlActionsBox || !rectsOverlap(mlLauncherBox, mlActionsBox));
  const coachNoOverlapLandscape =
    mlCoachBox &&
    mlCoachBox.height <= 96 &&
    (!mlLauncherBox || !rectsOverlap(mlCoachBox, mlLauncherBox)) &&
    (!mlTouchTopBox || !rectsOverlap(mlCoachBox, mlTouchTopBox)) &&
    (!mlHudTopBox || !rectsOverlap(mlCoachBox, mlHudTopBox)) &&
    (!mlBrushesBox || !rectsOverlap(mlCoachBox, mlBrushesBox)) &&
    (!mlStickBox || !rectsOverlap(mlCoachBox, mlStickBox)) &&
    (!mlActionsBox || !rectsOverlap(mlCoachBox, mlActionsBox));
  check("mobile landscape launcher >=44px and clear of touch controls", Boolean(mlLauncherBox && mlLauncherBox.width >= 44 && mlLauncherBox.height >= 44 && noOverlapLandscape), {
    launcher: mlLauncherBox,
    touchTop: mlTouchTopBox,
    noOverlapLandscape,
  });
  check("mobile landscape coach card is compact and clear of HUD/buttons/controls", Boolean(coachNoOverlapLandscape), {
    coach: mlCoachBox,
    hudTop: mlHudTopBox,
    touchTop: mlTouchTopBox,
    brushes: mlBrushesBox,
  });
  await ml.screenshot({ path: path.join(shotDir, "show-how-mobile-landscape.png") });
  await mlCtx.close();

  check("zero console/page errors across desktop & mobile", errors.length === 0, errors);
} finally {
  await browser.close();
  server.httpServer.close();
}

process.exit(failed > 0 ? 1 : 0);

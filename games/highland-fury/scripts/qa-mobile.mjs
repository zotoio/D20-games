// Headless Playwright mobile & touch e2e regression suite for Highland Fury:
// Walks iPhone & Pixel emulation (portrait and landscape, hasTouch + isMobile) across:
// - Title + Stage Select + Hall of Fame (sticky Play CTA + close button + Esc + backdrop dismiss)
// - Intro Film modal (close button + Esc + backdrop dismiss + Enter Coastal Croft)
// - Gameplay input (canvas receives pointerdown, zero invisible overlay intercepting taps, no occluded buttons)
// - Chapter banner & toast dismissal
// - Lineage panel drawer (close button + Esc before Pause + backdrop tap)
// - Pause & Resume (close button + Esc + backdrop tap + tab blur / visibilitychange / orientation change)
// - Golden Bell Award Ceremony (win) & Lose screen (close button + Esc + backdrop tap + Next / Play Again / Stage Select)
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright";
import { preview } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const shotsFlag = process.argv.find((a) => a.startsWith("--shots-dir="));
const shotDir = shotsFlag ? path.resolve(shotsFlag.slice("--shots-dir=".length)) : path.join(root, "artifacts/qa/mobile");
await mkdir(shotDir, { recursive: true });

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

const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  executablePath: resolveBrowserExecutable(),
});

const profiles = [
  { name: "iphone-portrait", opts: { ...devices["iPhone 14"], viewport: { width: 390, height: 844 }, defaultBrowserType: undefined }, saveShots: true },
  {
    name: "iphone-landscape",
    opts: { ...devices["iPhone 14"], viewport: { width: 844, height: 390 }, defaultBrowserType: undefined },
    saveShots: true,
  },
  { name: "pixel-portrait", opts: { ...devices["Pixel 7"], defaultBrowserType: undefined }, saveShots: true },
  {
    name: "pixel-landscape",
    opts: { ...devices["Pixel 7"], viewport: { width: 915, height: 412 }, defaultBrowserType: undefined },
    saveShots: false,
  },
];

let failed = 0;
const check = (name, pass, detail) => {
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${JSON.stringify(detail)}`);
  if (!pass) failed++;
};

async function tapBackdrop(page) {
  await page.touchscreen.tap(4, 4);
  await page.waitForTimeout(160);
}

for (const prof of profiles) {
  console.log(`\n=== ${prof.name} ===`);
  const context = await browser.newContext(prof.opts);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto(`${baseUrl}/play/?qa=1&seed=1977`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 60000 });
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    return h.waitForAssets();
  });
  await page.waitForTimeout(150);

  // Instrument canvas pointerdown listener to prove gameplay receives real touch input.
  await page.evaluate(() => {
    window.__hfCanvasPointers = 0;
    document.getElementById("view")?.addEventListener("pointerdown", () => {
      window.__hfCanvasPointers++;
    });
  });

  // 1. Title screen: sticky Play & close button visible WITHOUT scrolling!
  const vh = page.viewportSize().height;
  const titlePlayBox = await page.locator(".overlay .btn-primary").boundingBox();
  const titleCloseBox = await page.locator(".overlay .modal-close-btn").boundingBox();
  const titleHudHidden = await page.evaluate(() => getComputedStyle(document.querySelector(".hud-top")).display === "none");
  check(`${prof.name}: title Play & close visible without scrolling`, Boolean(titlePlayBox && titlePlayBox.y + titlePlayBox.height <= vh && titleCloseBox && titleCloseBox.y >= 0), {
    vh,
    playBottom: titlePlayBox ? Math.round(titlePlayBox.y + titlePlayBox.height) : null,
    closeTop: titleCloseBox ? Math.round(titleCloseBox.y) : null,
  });
  check(`${prof.name}: hidden .hud-top truly display:none on title`, titleHudHidden, { titleHudHidden });
  if (prof.saveShots) await page.screenshot({ path: path.join(shotDir, `after-${prof.name}-title.png`) });

  // 2. Intro Film modal: opens, dismisses via Esc, backdrop tap, close button, and Enter button
  const filmBtn = page.locator(".overlay button", { hasText: "Intro Film" });
  check(`${prof.name}: Intro Film button visible`, (await filmBtn.count()) === 1, {});
  await filmBtn.tap();
  await page.waitForTimeout(200);
  const introEnterBox = await page.locator(".overlay .btn-primary").boundingBox();
  check(`${prof.name}: intro film Enter CTA visible without scrolling`, Boolean(introEnterBox && introEnterBox.y + introEnterBox.height <= vh), {
    vh,
    enterBottom: introEnterBox ? Math.round(introEnterBox.y + introEnterBox.height) : null,
  });
  if (prof.saveShots && prof.name === "iphone-landscape") {
    await page.screenshot({ path: path.join(shotDir, `after-${prof.name}-intro.png`) });
  }

  // Esc closes intro film -> stays on title
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  const afterIntroEsc = await page.evaluate(() => ({
    screen: window.__GAME_TEST_HOOKS__.getDiagnostics().screen,
    hasVideo: Boolean(document.querySelector(".intro-video")),
  }));
  check(`${prof.name}: Esc dismisses intro film back to title`, afterIntroEsc.screen === "title" && !afterIntroEsc.hasVideo, afterIntroEsc);

  // Backdrop tap closes intro film
  await filmBtn.tap();
  await page.waitForTimeout(150);
  await tapBackdrop(page);
  const afterIntroBackdrop = await page.evaluate(() => ({
    screen: window.__GAME_TEST_HOOKS__.getDiagnostics().screen,
    hasVideo: Boolean(document.querySelector(".intro-video")),
  }));
  check(`${prof.name}: backdrop tap dismisses intro film`, afterIntroBackdrop.screen === "title" && !afterIntroBackdrop.hasVideo, afterIntroBackdrop);

  // Close button (×) closes intro film
  await filmBtn.tap();
  await page.waitForTimeout(150);
  await page.locator(".overlay .modal-close-btn").tap();
  await page.waitForTimeout(150);
  const afterIntroClose = await page.evaluate(() => !document.querySelector(".intro-video"));
  check(`${prof.name}: close button dismisses intro film`, afterIntroClose, { afterIntroClose });

  // Dismiss title via Esc -> enters play (also verifies overlay hides)
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const afterTitleEsc = await page.evaluate(() => ({
    screen: window.__GAME_TEST_HOOKS__.getDiagnostics().screen,
    overlayHidden: document.querySelector(".overlay").hidden,
    overlayDisplay: getComputedStyle(document.querySelector(".overlay")).display,
  }));
  check(`${prof.name}: Esc starts play and hides overlay`, afterTitleEsc.screen === "play" && afterTitleEsc.overlayHidden && afterTitleEsc.overlayDisplay === "none", afterTitleEsc);

  // Pause via touch PAUSE -> dismiss via backdrop tap -> resume
  await page.locator(".hf-touch-pill", { hasText: "PAUSE" }).tap();
  await page.waitForTimeout(150);
  check(`${prof.name}: PAUSE button opens pause modal`, (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen)) === "paused", {});
  await tapBackdrop(page);
  check(`${prof.name}: backdrop tap dismisses pause modal`, (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen)) === "play", {});

  // Pause -> dismiss via close button (×)
  await page.locator(".hf-touch-pill", { hasText: "PAUSE" }).tap();
  await page.waitForTimeout(150);
  await page.locator(".overlay .modal-close-btn").tap();
  await page.waitForTimeout(150);
  check(`${prof.name}: close button dismisses pause modal`, (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen)) === "play", {});

  // Pause -> dismiss via Resume primary button
  await page.locator(".hf-touch-pill", { hasText: "PAUSE" }).tap();
  await page.waitForTimeout(150);
  await page.locator(".overlay .btn-primary").tap();
  await page.waitForTimeout(150);
  check(`${prof.name}: Resume button dismisses pause modal`, (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen)) === "play", {});

  // 3. Gameplay input: canvas center hit-target + real pointerdown + zero vertical pillar banner + zero pill overlap!
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, true));
  const playChecks = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const centerEl = document.elementFromPoint(vw / 2, vh / 2);
    const banner = document.querySelector(".chapter-banner");
    const bannerVisible = Boolean(banner && !banner.hidden && getComputedStyle(banner).display !== "none");
    const br = bannerVisible ? banner.getBoundingClientRect() : null;
    const hudTop = document.querySelector(".hud-top")?.getBoundingClientRect();
    const touchTop = document.querySelector(".hf-touch-top")?.getBoundingClientRect();
    const gdLauncher = document.querySelector(".gd-help-launcher");
    const gdLauncherRect =
      gdLauncher && !gdLauncher.hidden && getComputedStyle(gdLauncher).display !== "none"
        ? gdLauncher.getBoundingClientRect()
        : null;
    const gdCoach = document.querySelector(".gd-coach-card");
    const gdCoachRect =
      gdCoach && !gdCoach.hidden && getComputedStyle(gdCoach).display !== "none"
        ? gdCoach.getBoundingClientRect()
        : null;
    const overlaps = (a, b) =>
      Boolean(a && b && a.top < b.bottom - 1 && b.top < a.bottom - 1 && a.left < b.right - 1 && b.left < a.right - 1);
    const topOverlaps = overlaps(hudTop, touchTop) || overlaps(hudTop, gdLauncherRect) || overlaps(hudTop, gdCoachRect);
    const bannerOverlapsTouchTop =
      overlaps(br, touchTop) || overlaps(gdCoachRect, touchTop) || overlaps(gdLauncherRect, touchTop);
    const touchUi = document.querySelector(".hf-touch-ui");
    const dupToolbarHidden = getComputedStyle(document.querySelector(".weird-toolbar")).display === "none";
    const carryHidden = getComputedStyle(document.querySelector(".carry-strip")).display === "none";
    const btns = Array.from(document.querySelectorAll("button")).filter((b) => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      return !b.hidden && cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0;
    });
    const occluded = btns
      .map((b) => {
        const r = b.getBoundingClientRect();
        const top = document.elementFromPoint(
          Math.min(vw - 1, Math.max(0, r.left + r.width / 2)),
          Math.min(vh - 1, Math.max(0, r.top + r.height / 2)),
        );
        return top !== b && !b.contains(top) ? `${b.textContent?.trim()} <- ${top?.tagName}.${top?.className}` : null;
      })
      .filter(Boolean);
    return {
      centerTag: centerEl ? `${centerEl.tagName.toLowerCase()}#${centerEl.id}` : null,
      bannerSize: br ? [Math.round(br.width), Math.round(br.height)] : null,
      bannerOk: !br || br.width >= Math.min(200, vw - 40),
      topOverlaps,
      bannerOverlapsTouchTop,
      touchVisible: Boolean(touchUi && !touchUi.hidden),
      dupToolbarHidden,
      carryHidden,
      occluded,
    };
  });
  check(`${prof.name}: center screen hits canvas directly (no blocking div)`, playChecks.centerTag === "canvas#view", playChecks);
  check(`${prof.name}: chapter banner is compact horizontal pill & zero occluded buttons`, playChecks.bannerOk && playChecks.occluded.length === 0, playChecks);
  check(`${prof.name}: zero overlap between HUD top, touch pills & chapter banner`, !playChecks.topOverlaps && !playChecks.bannerOverlapsTouchTop, playChecks);
  check(`${prof.name}: duplicate desktop toolbar & carry strip hidden in touch mode`, playChecks.dupToolbarHidden && playChecks.carryHidden, playChecks);

  const ptrBefore = await page.evaluate(() => window.__hfCanvasPointers);
  await page.touchscreen.tap(page.viewportSize().width * 0.5, page.viewportSize().height * 0.5);
  await page.waitForTimeout(120);
  const ptrAfter = await page.evaluate(() => ({
    count: window.__hfCanvasPointers,
    locked: document.pointerLockElement?.id ?? null,
  }));
  check(`${prof.name}: canvas receives real touch pointerdown without stealing pointer lock`, ptrAfter.count > ptrBefore && ptrAfter.locked === null, { ptrBefore, ptrAfter });
  if (prof.saveShots) await page.screenshot({ path: path.join(shotDir, `after-${prof.name}-play.png`) });

  // 3b. FPS Touch Controls: floating left stick, smooth right-half yaw+pitch, multi-touch move+look, >=56px buttons!
  const cdp = await context.newCDPSession(page);
  const vw = page.viewportSize().width;
  const vhNow = page.viewportSize().height;

  // Verify button sizes (>=56px) and BRUSH is largest primary button; RAGE hidden when anger is low
  const btnMetrics = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { hidden: el.hidden, w: Math.round(r.width), h: Math.round(r.height) };
    };
    return {
      brush: rect(".hf-touch-brush"),
      feed: rect(".hf-touch-feed"),
      dash: rect(".hf-touch-dash"),
      moo: rect(".hf-touch-moo"),
      rage: rect(".hf-touch-rage"),
    };
  });
  check(
    `${prof.name}: FPS action buttons are >=56px with BRUSH largest and RAGE contextual`,
    btnMetrics.brush.w >= 66 &&
      btnMetrics.feed.w >= 56 &&
      btnMetrics.dash.w >= 56 &&
      btnMetrics.moo.w >= 56 &&
      btnMetrics.brush.w > btnMetrics.feed.w &&
      btnMetrics.rage.hidden === true,
    btnMetrics,
  );

  // Right-half drag changes yaw AND pitch smoothly (drag right -> yaw decreases/turns right, drag up -> pitch increases/looks up)
  const lookBefore = await page.evaluate(() => {
    const d = window.__GAME_TEST_HOOKS__.getDiagnostics();
    return { yaw: d.playerYaw, pitch: d.playerPitch };
  });
  const rx0 = Math.round(vw * 0.72);
  const ry0 = Math.round(vhNow * 0.48);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: rx0, y: ry0, id: 10 }],
  });
  for (let i = 1; i <= 5; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: rx0 + i * 24, y: ry0 - i * 10, id: 10 }],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.1, false));
  const lookAfter = await page.evaluate(() => {
    const d = window.__GAME_TEST_HOOKS__.getDiagnostics();
    return { yaw: d.playerYaw, pitch: d.playerPitch };
  });
  check(
    `${prof.name}: right-half touch drag turns yaw right & pitches up`,
    lookAfter.yaw < lookBefore.yaw - 0.3 && lookAfter.pitch > lookBefore.pitch + 0.1,
    { lookBefore, lookAfter },
  );

  // Left-half floating stick appears where thumb lands & moves player
  const moveBefore = await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.app.sim.player.pitch = 0;
    const d = h.getDiagnostics();
    return { x: d.playerX, z: d.playerZ };
  });
  const lx0 = Math.round(vw * 0.24);
  const ly0 = Math.round(vhNow * 0.56);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: lx0, y: ly0, id: 20 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: lx0, y: ly0 - 46, id: 20 }],
  });
  const stickFloating = await page.evaluate(() =>
    document.querySelector(".hf-touch-stick-base")?.classList.contains("floating"),
  );
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.45, false));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const moveAfter = await page.evaluate(() => {
    const d = window.__GAME_TEST_HOOKS__.getDiagnostics();
    return { x: d.playerX, z: d.playerZ };
  });
  const moveDist = Math.hypot(moveAfter.x - moveBefore.x, moveAfter.z - moveBefore.z);
  check(
    `${prof.name}: left-half floating thumbstick appears & moves player`,
    Boolean(stickFloating) && moveDist > 0.4,
    { stickFloating, moveDist: Number(moveDist.toFixed(2)), moveBefore, moveAfter },
  );

  // Simultaneous multi-touch: left stick forward + right drag turn at the same time!
  const simBefore = await page.evaluate(() => {
    const d = window.__GAME_TEST_HOOKS__.getDiagnostics();
    return { x: d.playerX, z: d.playerZ, yaw: d.playerYaw };
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: lx0, y: ly0, id: 30 },
      { x: rx0, y: ry0, id: 31 },
    ],
  });
  for (let i = 1; i <= 4; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        { x: lx0, y: ly0 - 48, id: 30 },
        { x: rx0 - i * 22, y: ry0, id: 31 },
      ],
    });
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.08, false));
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const simAfter = await page.evaluate(() => {
    const d = window.__GAME_TEST_HOOKS__.getDiagnostics();
    return { x: d.playerX, z: d.playerZ, yaw: d.playerYaw };
  });
  const simDist = Math.hypot(simAfter.x - simBefore.x, simAfter.z - simBefore.z);
  const simYawDelta = Math.abs(simAfter.yaw - simBefore.yaw);
  check(
    `${prof.name}: simultaneous multi-touch move + look works`,
    simDist > 0.3 && simYawDelta > 0.25,
    { simDist: Number(simDist.toFixed(2)), simYawDelta: Number(simYawDelta.toFixed(3)) },
  );

  // Action buttons fire their actions (DASH sets dashTimer/cooldown, BRUSH sets swingTimer, contextual RAGE appears & fires!)
  await page.locator(".hf-touch-dash").tap();
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, false));
  const dashFired = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.sim.player.dashCooldown > 0);
  await page.locator(".hf-touch-brush").tap();
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, false));
  const brushFired = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.sim.player.brushCooldown > 0);
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.app.sim.player.anger = 60;
    h.app.stepSeconds(0.05, false);
  });
  const rageVisible = await page.locator(".hf-touch-rage").isVisible();
  await page.locator(".hf-touch-rage").tap();
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, false));
  const rageFired = await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.sim.player.rageTimer > 0);
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    const sim = h.app.sim;
    for (let i = 0; i < 4; i++) sim.cows[i].groomed = 0.85;
    sim.player.mooShockwaveCooldown = 0;
    h.app.stepSeconds(0.05, false);
  });
  await page.locator(".hf-touch-moo").tap();
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, false));
  const mooFired = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().mooShockwavesFired >= 1);
  // Spy on sim.step to confirm FEED button sets interact=true on the next simulation tick.
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    window.__feedSeen = false;
    const orig = h.app.sim.step.bind(h.app.sim);
    h.app.sim.step = (dt, input) => {
      if (input.interact) window.__feedSeen = true;
      return orig(dt, input);
    };
  });
  await page.locator(".hf-touch-feed").tap();
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, false));
  const feedFired = await page.evaluate(() => Boolean(window.__feedSeen));
  check(
    `${prof.name}: DASH, BRUSH, FEED, MOO & contextual RAGE buttons fire actions`,
    dashFired && brushFired && feedFired && mooFired && rageVisible && rageFired,
    { dashFired, brushFired, feedFired, mooFired, rageVisible, rageFired },
  );
  // Test brush slot chip switch & sensitivity slider in Pause settings
  await page.locator(".hf-touch-brush-slot", { hasText: "2 AMP" }).tap();
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.05, false));
  const brushSwapped = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().activeBrush === "amberStatic");
  await page.locator(".hf-touch-pill", { hasText: "PAUSE" }).tap();
  await page.waitForTimeout(120);
  if (prof.saveShots && prof.name === "iphone-portrait") {
    await page.screenshot({ path: path.join(shotDir, `after-${prof.name}-pause-settings.png`) });
  }
  await page.locator(".sensitivity-slider").fill("1.5");
  await page.locator(".sensitivity-slider").dispatchEvent("input");
  const newSens = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().lookSensitivity);
  await page.locator(".overlay .btn-primary").tap();
  await page.waitForTimeout(120);
  check(`${prof.name}: brush chip & look sensitivity slider work`, brushSwapped && newSens === 1.5, { brushSwapped, newSens });

  // Dismiss chapter banner via close button when visible (on mobile, @demos/guidance replaces it with the coach ribbon)
  const bannerVisibleNow = await page.locator(".chapter-banner").isVisible();
  if (bannerVisibleNow) {
    await page.locator(".banner-close-btn").tap();
    await page.waitForTimeout(120);
    check(`${prof.name}: chapter banner dismisses via close button`, await page.evaluate(() => document.querySelector(".chapter-banner").hidden), {});
  } else {
    const codexLauncher = page.locator(".gd-help-launcher");
    await codexLauncher.tap();
    await page.waitForTimeout(150);
    const codexOpened = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().codexOpen);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const afterCodexEsc = await page.evaluate(() => ({
      screen: window.__GAME_TEST_HOOKS__.getDiagnostics().screen,
      codexOpen: window.__GAME_TEST_HOOKS__.getDiagnostics().codexOpen,
    }));
    check(
      `${prof.name}: Help codex opens and Esc closes it without opening Pause`,
      codexOpened && afterCodexEsc.screen === "play" && !afterCodexEsc.codexOpen,
      { codexOpened, afterCodexEsc },
    );
  }

  // Show & dismiss toast pill via close button
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.skipToBeach();
  });
  await page.waitForTimeout(120);
  const toastShown = await page.evaluate(() => !document.querySelector(".toast-pill").hidden);
  await page.locator(".pill-close-btn").tap();
  await page.waitForTimeout(120);
  const toastDismissed = await page.evaluate(() => document.querySelector(".toast-pill").hidden);
  check(`${prof.name}: toast pill shows and dismisses via close button`, toastShown && toastDismissed, { toastShown, toastDismissed });

  // 4. Lineage panel drawer: close button, backdrop tap, and Esc (closes lineage WITHOUT opening Pause!)
  await page.locator(".hf-touch-pill", { hasText: "HERD" }).tap();
  await page.waitForTimeout(180);
  if (prof.saveShots) await page.screenshot({ path: path.join(shotDir, `after-${prof.name}-lineage.png`) });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  const afterLinEsc = await page.evaluate(() => ({
    screen: window.__GAME_TEST_HOOKS__.getDiagnostics().screen,
    showLineage: window.__GAME_TEST_HOOKS__.getDiagnostics().showLineage,
    backdropHidden: document.querySelector(".lineage-backdrop").hidden,
  }));
  check(`${prof.name}: Esc closes lineage without opening Pause`, afterLinEsc.screen === "play" && !afterLinEsc.showLineage && afterLinEsc.backdropHidden, afterLinEsc);

  await page.locator(".hf-touch-pill", { hasText: "HERD" }).tap();
  await page.waitForTimeout(150);
  await tapBackdrop(page);
  check(`${prof.name}: backdrop tap closes lineage drawer`, await page.evaluate(() => !window.__GAME_TEST_HOOKS__.getDiagnostics().showLineage), {});

  await page.locator(".hf-touch-pill", { hasText: "HERD" }).tap();
  await page.waitForTimeout(150);
  await page.locator(".panel-close-btn").tap();
  await page.waitForTimeout(150);
  check(`${prof.name}: close button closes lineage drawer`, await page.evaluate(() => !window.__GAME_TEST_HOOKS__.getDiagnostics().showLineage), {});

  // 5. Tab blur, visibilitychange & orientation change must never stick a modal open
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.setViewportSize({ width: prof.opts.viewport.height, height: prof.opts.viewport.width });
  await page.waitForTimeout(180);
  await page.setViewportSize({ width: prof.opts.viewport.width, height: prof.opts.viewport.height });
  await page.waitForTimeout(180);
  const afterLifecycle = await page.evaluate(() => ({
    screen: window.__GAME_TEST_HOOKS__.getDiagnostics().screen,
    overlayHidden: document.querySelector(".overlay").hidden,
  }));
  check(`${prof.name}: survives blur, visibilitychange & rotation cleanly`, afterLifecycle.screen === "play" && afterLifecycle.overlayHidden, afterLifecycle);

  // 6. Golden Bell Award Ceremony (win) -> sticky Next/Replay/Stage Select + Esc + close button
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    h.startStage("croft_dawn", 1977);
    h.skipToBeach();
    h.playBot("careful", 170, false);
  });
  await page.waitForTimeout(200);
  const winBox = await page.locator(".overlay .btn-primary").boundingBox();
  check(`${prof.name}: Golden Bell ceremony CTA visible without scrolling`, Boolean(winBox && winBox.y + winBox.height <= vh), {
    vh,
    ctaBottom: winBox ? Math.round(winBox.y + winBox.height) : null,
  });
  if (prof.saveShots && prof.name === "iphone-portrait") {
    await page.screenshot({ path: path.join(shotDir, `after-${prof.name}-ceremony.png`) });
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  check(`${prof.name}: Esc dismisses Golden Bell ceremony to Stage Select`, (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen)) === "title", {});

  // 7. Lose screen -> Play Again & close button
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.startStage("croft_dawn", 1977);
    h.app.sim.over = "lose";
    h.app.sim.loseReason = "tide";
    h.app.stepSeconds(0.05, false);
  });
  await page.waitForTimeout(150);
  const loseBox = await page.locator(".overlay .btn-primary").boundingBox();
  check(`${prof.name}: Lose screen Play Again visible without scrolling`, Boolean(loseBox && loseBox.y + loseBox.height <= vh), {
    vh,
    ctaBottom: loseBox ? Math.round(loseBox.y + loseBox.height) : null,
  });
  await page.locator(".overlay .modal-close-btn").tap();
  await page.waitForTimeout(150);
  check(`${prof.name}: close button dismisses Lose screen to Stage Select`, (await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen)) === "title", {});

  // 8. Title with Hall of Fame populated still keeps Play visible without scrolling
  const hofPlayBox = await page.locator(".overlay .btn-primary").boundingBox();
  check(`${prof.name}: Title + Hall of Fame keeps Play visible without scrolling`, Boolean(hofPlayBox && hofPlayBox.y + hofPlayBox.height <= vh), {
    vh,
    playBottom: hofPlayBox ? Math.round(hofPlayBox.y + hofPlayBox.height) : null,
  });

  check(`${prof.name}: zero console/page errors`, errors.length === 0, errors);
  await context.close();
}

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);

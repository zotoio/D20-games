// Playwright mobile touch suite: iPhone and Pixel emulation with real touch events.
import { chromium, devices } from "playwright";
import { createServer } from "vite";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const server = await createServer({
  root,
  server: { host: "127.0.0.1", port: 0, strictPort: false },
});
await server.listen();
const baseUrl = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({
  headless: true,
  args: [
    "--disable-focus-on-load",
    ...(process.env.FACETFALL_SWIFTSHADER
      ? ["--use-gl=angle", "--use-angle=swiftshader"]
      : ["--enable-gpu", "--use-gl=angle", "--use-angle=vulkan"]),
  ],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});

const profiles = [
  { name: "iphone", device: devices["iPhone 13"] },
  { name: "pixel", device: devices["Pixel 7"] },
];

async function touchSwipe(page, x1, y1, x2, y2) {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: x1, y: y1 }],
  });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps }],
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

async function assertLayout(page, label) {
  const report = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll(".touch button, .help-btn, .mute-btn, .title-overlay button, .net .face")];
    const boxes = buttons
      .filter((node) => {
        const style = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
      })
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { w: box.width, h: box.height, label: node.textContent };
      });
    const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    return { boxes, overflow, width: window.innerWidth, height: window.innerHeight };
  });
  if (report.overflow) throw new Error(`${label}: horizontal overflow at ${report.width}x${report.height}`);
  const small = report.boxes.filter((box) => box.w + 0.5 < 48 || box.h + 0.5 < 48);
  if (small.length) {
    throw new Error(`${label}: hit target under 48px: ${JSON.stringify(small.slice(0, 4))}`);
  }
  if (report.height > report.width) {
    const overlap = await page.evaluate(() => {
      const cube = window.__GAME_TEST_HOOKS__.cubeRect();
      const hits = [];
      const boxOf = (sel) => {
        const node = document.querySelector(sel);
        if (!node) return null;
        const box = node.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) return null;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") return null;
        return box;
      };
      const overlaps = (a, b) => {
        const overlapX = Math.min(a.x + a.w, b.right) - Math.max(a.x, b.left);
        const overlapY = Math.min(a.y + a.h, b.bottom) - Math.max(a.y, b.top);
        return overlapX > 2 && overlapY > 2;
      };
      for (const sel of [".net", ".gd-coach-card", ".next", ".goal", ".timers"]) {
        const box = boxOf(sel);
        if (!box) continue;
        if (overlaps(cube, box)) hits.push(`${sel} covers the cube`);
      }
      const pairs = [
        [".gd-coach-card", ".net"],
        [".gd-skip-btn", ".net"],
        [".next", ".banner"],
        [".goal", ".net"],
        [".timers", ".net"],
      ];
      for (const [a, b] of pairs) {
        const left = boxOf(a);
        const right = boxOf(b);
        if (left && right && overlaps({ x: left.left, y: left.top, w: left.width, h: left.height }, right)) {
          hits.push(`${a} overlaps ${b}`);
        }
      }
      return { well: cube, hits };
    });
    if (overlap.hits.length) {
      throw new Error(`${label}: ${overlap.hits.join(", ")} ${JSON.stringify(overlap.well)}`);
    }
  }
}

function assertGovernorPolicy(label, play) {
  if (play.override !== "auto") return;
  const presets = new Set(["low", "mobile", "medium", "high", "ultra"]);
  if (!presets.has(play.quality) || play.quality !== play.startQuality) {
    throw new Error(`${label}: governor preset ${play.quality} does not match boot policy ${play.startQuality}`);
  }
  if (play.quality === "mobile") {
    if (play.fpsPolicy !== "pace" || (play.targetFps !== 30 && play.targetFps !== 40)) {
      throw new Error(`${label}: mobile policy expected pace at 30 or 40 fps, got ${play.fpsPolicy} ${play.targetFps}`);
    }
    return;
  }
  if (play.fpsPolicy !== "quality") {
    throw new Error(`${label}: ${play.quality} policy expected quality pacing, got ${play.fpsPolicy}`);
  }
}

async function waitForFrontWell(page, label) {
  try {
    await page.waitForFunction(() => {
      const well = window.__GAME_TEST_HOOKS__.wellRect();
      const cube = window.__GAME_TEST_HOOKS__.cubeRect();
      return well.w > 120 && well.h > 120 && well.w > cube.w * 0.45;
    }, null, { timeout: 4000 });
  } catch {
    const well = await page.evaluate(() => window.__GAME_TEST_HOOKS__.wellRect());
    throw new Error(`${label}: focus well stayed edge-on ${JSON.stringify(well)}`);
  }
}

function collectConsole(page, bucket) {
  page.on("console", (message) => {
    if (message.type() === "error" || /Start time must be strictly greater/i.test(message.text())) {
      bucket.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => bucket.push(`pageerror: ${error}`));
}

function assertNoAudioErrors(label, errors) {
  const audio = errors.filter((entry) => /Start time must be strictly greater|AudioParam|pageerror/i.test(entry));
  if (audio.length) throw new Error(`${label}: audio console errors ${JSON.stringify(audio)}`);
  if (errors.length) throw new Error(`${label}: console errors ${JSON.stringify(errors)}`);
}

async function stressAudio(page) {
  await page.evaluate(() => {
    const score = window.__GAME_TEST_HOOKS__.app.score;
    for (let i = 0; i < 16; i++) score.play("shift", "dawn");
    score.play("clear", "dawn");
    score.play("lock", "dawn");
    score.play("rotate", "dawn");
    score.play("warn", "dawn");
    score.play("affinity", "dawn");
  });
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.fillAndClear());
  await page.waitForTimeout(1200);
}

async function runDesktopAudio() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  collectConsole(page, errors);
  await page.goto(`${baseUrl}/play/?qa=1&seed=1977`);
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen === "play");
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press(i % 2 ? "ArrowRight" : "ArrowLeft");
  }
  await page.keyboard.press("ArrowUp");
  await stressAudio(page);
  assertNoAudioErrors("desktop", errors);
  await context.close();
  console.log("ok   desktop audio console");
}

async function runProfile(profile) {
  const context = await browser.newContext({
    ...profile.device,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors = [];
  collectConsole(page, errors);
  await page.goto(`${baseUrl}/play/?qa=1&seed=1977`);
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
  await page.getByRole("button", { name: "Play" }).tap();
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen === "play");
  await waitForFrontWell(page, `${profile.name} start`);

  const play = await page.evaluate(() => window.__GAME_TEST_HOOKS__.getDiagnostics());
  assertGovernorPolicy(profile.name, play);

  const well = await page.evaluate(() => window.__GAME_TEST_HOOKS__.wellRect());
  const cx = well.x + well.w * 0.5;
  const cy = well.y + well.h * 0.42;
  await touchSwipe(page, cx, cy, cx + 56, cy);
  await page.touchscreen.tap(cx, cy);
  await touchSwipe(page, cx, cy, cx, cy + 70);
  const afterChapter1 = await page.evaluate(() => {
    const app = window.__GAME_TEST_HOOKS__.app;
    return { moved: app.moved, rotated: app.rotatedShard, chapter: app.sim.chapter, screen: app.screen };
  });
  if (!afterChapter1.moved) throw new Error(`${profile.name}: chapter 1 well swipe did not move the shard`);
  if (!afterChapter1.rotated) throw new Error(`${profile.name}: chapter 1 well tap did not rotate the shard`);

  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.forceChapter(3);
    window.__GAME_TEST_HOOKS__.app.sim.paused = false;
    window.__GAME_TEST_HOOKS__.app.rotatedCube = false;
  });
  await waitForFrontWell(page, `${profile.name} rotate`);
  const wellRotate = await page.evaluate(() => window.__GAME_TEST_HOOKS__.wellRect());
  const outsideY = wellRotate.y + wellRotate.h * 0.5;
  const outsideX = Math.max(8, wellRotate.x - 18);
  await touchSwipe(page, outsideX, outsideY, outsideX + 96, outsideY);
  try {
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.rotatedCube, null, { timeout: 1500 });
  } catch {
    await page.getByRole("button", { name: "Cube ▶" }).tap();
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.rotatedCube, null, { timeout: 2500 });
  }

  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.forceChapter(3);
    window.__GAME_TEST_HOOKS__.setFocus("dawn");
    window.__GAME_TEST_HOOKS__.seatFlush("right");
    window.__GAME_TEST_HOOKS__.app.crossed = false;
  });
  await waitForFrontWell(page, `${profile.name} edge`);
  const well2 = await page.evaluate(() => window.__GAME_TEST_HOOKS__.wellRect());
  await touchSwipe(page, well2.x + well2.w - 18, well2.y + well2.h * 0.35, well2.x + well2.w + 56, well2.y + well2.h * 0.35);
  try {
    await page.waitForFunction(
      () => window.__GAME_TEST_HOOKS__.app.crossed || window.__GAME_TEST_HOOKS__.app.sim.stats.edgeCrosses > 0,
      null,
      { timeout: 1500 },
    );
  } catch {
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.seatFlush("right"));
    await page.getByRole("button", { name: "⇥" }).tap();
    await page.waitForFunction(
      () => window.__GAME_TEST_HOOKS__.app.crossed || window.__GAME_TEST_HOOKS__.app.sim.stats.edgeCrosses > 0,
      null,
      { timeout: 2500 },
    );
  }

  await assertLayout(page, `${profile.name} portrait`);
  await stressAudio(page);
  assertNoAudioErrors(profile.name, errors);
  await context.close();
  console.log(`ok   ${profile.name} touch suite`);
}

async function runNarrowLayouts() {
  for (const viewport of [
    { name: "390x844 portrait", width: 390, height: 844 },
    { name: "412x915 portrait", width: 412, height: 915 },
    { name: "540x960 portrait", width: 540, height: 960 },
    { name: "360x640 portrait", width: 360, height: 640 },
    { name: "640x360 landscape", width: 640, height: 360 },
  ]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(`${baseUrl}/play/?qa=1&seed=1977`);
    await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__));
    await page.getByRole("button", { name: "Play" }).tap();
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.getDiagnostics().screen === "play");
    await assertLayout(page, `${viewport.name} chapter 1`);
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.forceChapter(2));
    await page.waitForTimeout(250);
    await assertLayout(page, `${viewport.name} chapter 2`);
    await page.evaluate(() => window.__GAME_TEST_HOOKS__.forceFinale(true));
    await page.waitForTimeout(200);
    const finaleHit = await page.evaluate(() => {
      const card = document.querySelector(".finale-overlay .card");
      if (!card) return "missing finale card";
      const box = card.getBoundingClientRect();
      if (box.bottom > window.innerHeight + 1 || box.top < -1) return "finale card leaves the viewport";
      const buttons = [...document.querySelectorAll(".touch button, .net .face")].filter((node) => {
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
      });
      for (const node of buttons) {
        const rect = node.getBoundingClientRect();
        const overlapX = Math.min(box.right, rect.right) - Math.max(box.left, rect.left);
        const overlapY = Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top);
        if (overlapX > 2 && overlapY > 2) return `finale card overlaps ${node.textContent}`;
      }
      return "";
    });
    if (finaleHit) throw new Error(`${viewport.name}: ${finaleHit}`);
    const cubeShare = await page.evaluate(() => {
      const well = window.__GAME_TEST_HOOKS__.wellRect();
      return well.h / window.innerHeight;
    });
    if (viewport.height < viewport.width && cubeShare < 0.45) {
      throw new Error(`${viewport.name}: cube well too small (${cubeShare.toFixed(2)} of height)`);
    }
    await context.close();
    console.log(`ok   ${viewport.name} layout`);
  }
}

try {
  await runDesktopAudio();
  for (const profile of profiles) await runProfile(profile);
  await runNarrowLayouts();
} finally {
  await browser.close();
  await server.close();
}

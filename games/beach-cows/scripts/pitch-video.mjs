// High-production pitch trailer capture for Beach Cows (Highland Cows + Photo-Gloss + Brushing + Lineage).
// Steps the real production build frame-by-frame synced to a 120 BPM sequenced soundtrack (pitch-music.mjs),
// encodes videos/pitch-trailer.mp4, and writes artifacts/media/trailer-poster.jpg.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";
import { BAR_SEC, FPS, TOTAL_FRAMES, renderPitchMusic } from "./pitch-music.mjs";

const root = path.resolve(import.meta.dirname, "..");
const tmpDir = path.join(root, "artifacts/tmp/pitch-frames");
const wavPath = path.join(root, "artifacts/tmp/pitch-music.wav");
const mp4Path = path.join(root, "videos/pitch-trailer.mp4");
const posterPath = path.join(root, "artifacts/media/trailer-poster.jpg");

const WIDTH = 1280;
const HEIGHT = 720;
const BAR_F = Math.round(BAR_SEC * FPS); // exact frames per bar (40 @ 20 FPS, 120 BPM)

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

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}:\n${stderr.slice(-1500)}`));
    });
  });
}

await rm(tmpDir, { recursive: true, force: true });
await mkdir(tmpDir, { recursive: true });
await mkdir(path.dirname(mp4Path), { recursive: true });
await mkdir(path.dirname(posterPath), { recursive: true });

// 1. Render beat-locked 120 BPM sequenced soundtrack + synchronized SFX events.
const brushFrames = [8.5, 10.5, 12.5, 14.5].map((s) => Math.round(s * FPS));
const calfFrame = Math.round(16.5 * FPS);
const shotgunBlastFrame = Math.round(25.0 * FPS);
console.log("Synthesizing 120 BPM sequenced soundtrack...");
await renderPitchMusic(wavPath, {
  brushTimes: brushFrames.map((fr) => fr / FPS),
  calfTime: calfFrame / FPS,
  shotgunTime: shotgunBlastFrame / FPS,
});

// 2. Serve the production build & launch headless Chromium.
const server = await preview({ root, preview: { host: "127.0.0.1", port: 0 } });
const executablePath = resolveBrowserExecutable();
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  ...(executablePath ? { executablePath } : {}),
});
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
const cdp = await page.context().newCDPSession(page);

const baseUrl = server.resolvedUrls.local[0];
await page.goto(`${baseUrl}play/?qa=1&seed=7`);
await page.waitForFunction(() => window.__GAME_TEST_HOOKS__);

// Inject clean studio trailer overlays (hiding pointer-lock/control hints so lower-thirds never collide with HUD).
await page.evaluate(() => {
  const style = document.createElement("style");
  style.textContent = `
    .hud-look-hint, .hud-controls { display: none !important; }
    #pitch-vignette {
      position: fixed; inset: 0; pointer-events: none; z-index: 40;
      background:
        linear-gradient(180deg, rgba(10,20,26,0.28) 0%, rgba(10,20,26,0) 18%, rgba(10,20,26,0) 76%, rgba(10,20,26,0.52) 100%),
        radial-gradient(ellipse at center, rgba(0,0,0,0) 64%, rgba(8,16,22,0.34) 100%);
    }
    #pitch-title {
      position: fixed; inset: 0; pointer-events: none; z-index: 50;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; opacity: 0;
      background: radial-gradient(ellipse at center, rgba(12,24,32,0.52) 0%, rgba(12,24,32,0.12) 60%, rgba(12,24,32,0) 100%);
    }
    #pitch-title .kicker {
      font-family: "IBM Plex Mono", monospace; font-size: 14px; font-weight: 600;
      letter-spacing: 0.24em; text-transform: uppercase; color: #f6d57c;
      margin-bottom: 10px; text-shadow: 0 2px 10px rgba(0,0,0,0.65);
    }
    #pitch-title h1 {
      font-family: "Unbounded", system-ui, sans-serif; font-size: 74px; font-weight: 700;
      letter-spacing: 0.04em; color: #fffaf0;
      text-shadow: 0 8px 34px rgba(8,18,26,0.78), 0 2px 0 rgba(180,132,48,0.65);
      margin-bottom: 12px;
    }
    #pitch-title .sub {
      font-family: "Barlow Condensed", system-ui, sans-serif; font-size: 26px; font-weight: 600;
      letter-spacing: 0.14em; text-transform: uppercase; color: #e8f4f8;
      background: rgba(15,29,36,0.78); border: 1px solid rgba(242,206,122,0.58);
      border-radius: 999px; padding: 7px 22px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.35);
    }
    #pitch-chyron {
      position: fixed; left: 22px; bottom: 26px; pointer-events: none; z-index: 48;
      background: rgba(14,27,34,0.86); border-left: 4px solid #f5d47a;
      border-top: 1px solid rgba(242,206,122,0.38); border-right: 1px solid rgba(242,206,122,0.22);
      border-bottom: 1px solid rgba(242,206,122,0.22);
      border-radius: 0 11px 11px 0; padding: 10px 18px; opacity: 0;
      box-shadow: 0 10px 28px rgba(4,10,14,0.42);
    }
    #pitch-chyron .tag {
      font-family: "IBM Plex Mono", monospace; font-size: 11px; font-weight: 600;
      letter-spacing: 0.14em; text-transform: uppercase; color: #f6d57c; margin-bottom: 3px;
    }
    #pitch-chyron .headline {
      font-family: "Unbounded", system-ui, sans-serif; font-size: 17px; font-weight: 600;
      color: #fff9ee; letter-spacing: 0.02em;
    }
    #pitch-fade {
      position: fixed; inset: 0; pointer-events: none; z-index: 60;
      background: #0b161c; opacity: 0;
    }
  `;
  document.head.append(style);

  const vig = document.createElement("div");
  vig.id = "pitch-vignette";

  const title = document.createElement("div");
  title.id = "pitch-title";
  const kicker = document.createElement("div");
  kicker.className = "kicker";
  const h1 = document.createElement("h1");
  const sub = document.createElement("div");
  sub.className = "sub";
  title.append(kicker, h1, sub);

  const chyron = document.createElement("div");
  chyron.id = "pitch-chyron";
  const tag = document.createElement("div");
  tag.className = "tag";
  const headline = document.createElement("div");
  headline.className = "headline";
  chyron.append(tag, headline);

  const fade = document.createElement("div");
  fade.id = "pitch-fade";

  document.body.append(vig, title, chyron, fade);

  window.__PITCH_OVERLAY__ = {
    setTitle(opacity, k, heading, s) {
      title.style.opacity = String(opacity);
      kicker.textContent = k;
      h1.textContent = heading;
      sub.textContent = s;
    },
    setChyron(opacity, t, hl) {
      chyron.style.opacity = String(opacity);
      tag.textContent = t;
      headline.textContent = hl;
    },
    setFade(opacity) {
      fade.style.opacity = String(opacity);
    },
  };
});

async function captureFrame(frameIndex) {
  const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
  await writeFile(path.join(tmpDir, `${String(frameIndex).padStart(5, "0")}.jpg`), Buffer.from(data, "base64"));
}

const smooth = (t) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

function cutDip(i, len, edge = 4) {
  if (i < edge) return 1 - i / edge;
  if (i >= len - edge) return (i - (len - edge)) / edge;
  return 0;
}

console.log(`Capturing ${TOTAL_FRAMES} real-engine Highland Cow frames (${WIDTH}x${HEIGHT} @ ${FPS} FPS)...`);
await page.evaluate(() => window.__GAME_TEST_HOOKS__.manual(true));

let f = 0;

// =========================================================================
// SHOT 1 (Bars 0–2, 0.0–4.0s): Golden-Hour Farmyard & Shaggy Highland Founders
// =========================================================================
const s1 = BAR_F * 2;
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.setHudVisible(false);
  const poses = [
    [-3.2, -31.0, 0.55],
    [0.3, -29.6, -0.3],
    [3.8, -30.6, -0.85],
  ];
  h.app.sim.cows.forEach((c, idx) => {
    const p = poses[idx];
    if (p) {
      c.x = p[0];
      c.z = p[1];
      c.yaw = p[2];
      c.gloss = 0.08;
    }
  });
});

for (let i = 0; i < s1; i++, f++) {
  const p = smooth(i / (s1 - 1));
  const titleOp = i < 8 ? i / 8 : i > s1 - 16 ? Math.max(0, (s1 - 4 - i) / 12) : 1;
  const dip = cutDip(i, s1, 5);
  await page.evaluate(
    ({ p, titleOp, dip, dt }) => {
      const h = window.__GAME_TEST_HOOKS__;
      h.setCinematicCamera({
        x: 6.0 - p * 10.2,
        y: 2.9 - p * 0.55,
        z: -23.4 - p * 1.2,
        lookX: -1.0 + p * 1.2,
        lookY: 1.5,
        lookZ: -32.2,
        fov: 50,
        hideHands: true,
      });
      h.app.frame(dt, true);
      window.__PITCH_OVERLAY__.setTitle(
        titleOp,
        "SEASIDE FAIR · HIGHLAND RUNWAY EDITION",
        "BEACH COWS",
        "COMB THE BANGS · UNLOCK THE SHADES · CLAIM THE GOLDEN BELL",
      );
      window.__PITCH_OVERLAY__.setChyron(0, "", "");
      window.__PITCH_OVERLAY__.setFade(dip);
    },
    { p, titleOp, dip, dt: 1 / FPS },
  );
  await captureFrame(f);
}

// =========================================================================
// SHOT 2 (Bars 2–4, 4.0–8.0s): Sprint Down the Trail Under the SEASIDE FAIR Arch!
// =========================================================================
const s2 = BAR_F * 2;
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.setCinematicCamera(null);
  h.setHudVisible(true);
  h.app.sim.chapter = "coast_path";
  h.app.sim.player.x = 0.0;
  h.app.sim.player.z = -21.2;
  h.app.sim.player.yaw = Math.PI;
  h.app.sim.player.pitch = 0.03;
  const positions = [
    [-2.8, -7.2, 0.2],
    [2.0, -5.6, -0.35],
    [4.4, -3.8, -0.6],
  ];
  h.app.sim.cows.forEach((c, idx) => {
    const pos = positions[idx];
    if (pos) {
      c.x = pos[0];
      c.z = pos[1];
      c.yaw = pos[2];
    }
  });
});

for (let i = 0; i < s2; i++, f++) {
  const t = i / s2;
  const chyronOp = i < 7 ? i / 7 : i > s2 - 10 ? Math.max(0, (s2 - 2 - i) / 8) : 1;
  const dip = cutDip(i, s2, 4);
  await page.evaluate(
    ({ i, t, chyronOp, dip, dt }) => {
      const h = window.__GAME_TEST_HOOKS__;
      h.app.sim.player.yaw = Math.PI + Math.sin(t * Math.PI * 2) * 0.04;
      h.app.sim.player.pitch = 0.03 - t * 0.1;
      h.app.setScriptInput({ x: 0, z: -1, dash: i === Math.round(0.35 * 80), feed: false, brush: false });
      h.app.frame(dt, true);
      window.__PITCH_OVERLAY__.setTitle(0, "", "", "");
      window.__PITCH_OVERLAY__.setChyron(
        chyronOp,
        "01 · SEASIDE FAIR RUNWAY",
        "DASH UNDER THE MIRROR-BALL ARCH TO THE COAST",
      );
      window.__PITCH_OVERLAY__.setFade(dip);
    },
    { i, t, chyronOp, dip, dt: 1 / FPS },
  );
  await captureFrame(f);
}

// =========================================================================
// SHOT 3 (Bars 4–8, 8.0–16.0s): Brushing Highland Buttercup — Fringe Parts & Gloss Gleams!
// =========================================================================
const s3Start = f;
const s3 = BAR_F * 4;
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.skipToBeach();
  const c0 = h.app.sim.cows[0];
  const c1 = h.app.sim.cows[1];
  const c2 = h.app.sim.cows[2];
  // Start Buttercup completely shaggy & matte (gloss 0.02, long fringe over eyes!) at safe 3.55m range (zero clipping!).
  if (c0) {
    c0.x = 0.0;
    c0.z = 3.2;
    c0.yaw = -2.35; // 3/4 front-flank profile showing curved Highland horns, eye fringe, AND broad glossy coat!
    c0.friendship = 22;
    c0.gloss = 0.02;
    c0.hunger = 84;
  }
  if (c1) {
    c1.x = 4.4;
    c1.z = 5.0;
    c1.yaw = -2.2;
    c1.friendship = 58;
    c1.gloss = 0.52;
    c1.hunger = 82;
  }
  if (c2) {
    c2.x = -5.0;
    c2.z = 4.8;
    c2.yaw = 1.6;
    c2.friendship = 54;
    c2.gloss = 0.48;
    c2.hunger = 80;
  }
  for (const r of h.app.sim.rivals) {
    r.state = "forage";
    r.reloadTimer = 15;
    r.x = 13;
    r.z = -5;
  }
});

for (let i = 0; i < s3; i++, f++) {
  const globalF = s3Start + i;
  const doBrush = brushFrames.includes(globalF);
  const t = i / s3;
  const chyronOp = i < 7 ? i / 7 : i > s3 - 10 ? Math.max(0, (s3 - 2 - i) / 8) : 1;
  const dip = cutDip(i, s3, 4);
  await page.evaluate(
    ({ t, doBrush, chyronOp, dip, dt }) => {
      const h = window.__GAME_TEST_HOOKS__;
      const c0 = h.app.sim.cows[0];
      if (c0) {
        c0.x = 0.0;
        c0.z = 3.2;
        c0.yaw = -2.35 + Math.sin(t * Math.PI * 2) * 0.28;
        const orbit = t * 0.52 - 0.36;
        h.app.sim.player.x = c0.x - Math.sin(orbit + 0.35) * 3.55;
        h.app.sim.player.z = c0.z - Math.cos(orbit + 0.35) * 3.55;
        h.app.sim.player.yaw = Math.atan2(-(c0.x - h.app.sim.player.x), -(c0.z - h.app.sim.player.z));
        h.app.sim.player.pitch = -0.1;
      }
      if (h.app.sim.calvesBorn === 0 && h.app.sim.cows[1]) h.app.sim.cows[1].friendship = 58;
      h.app.setScriptInput({ x: 0, z: 0, dash: false, feed: false, brush: doBrush });
      h.app.frame(dt, true);
      window.__PITCH_OVERLAY__.setChyron(
        chyronOp,
        "02 · HIGHLAND GLOW-UP & GROOM GROOVE",
        "PART THE BANGS → POP ON SHADES → EARN THE SHOW CROWN",
      );
      window.__PITCH_OVERLAY__.setFade(dip);
    },
    { t, doBrush, chyronOp, dip, dt: 1 / FPS },
  );
  await captureFrame(f);
}

// =========================================================================
// SHOT 4 (Bars 8–11, 16.0–22.0s): Highland Calf Birth + Family Tree (`L`)
// =========================================================================
const s4Start = f;
const s4 = BAR_F * 3;
for (let i = 0; i < s4; i++, f++) {
  const globalF = s4Start + i;
  const triggerCalf = globalF === calfFrame;
  const openTree = i === Math.round(BAR_F * 1.0); // Bar 9
  const closeTree = i === s4 - 4;
  const chyronOp = i < 7 ? i / 7 : i > s4 - 9 ? Math.max(0, (s4 - 2 - i) / 7) : 1;
  const dip = cutDip(i, s4, 4);
  await page.evaluate(
    ({ triggerCalf, openTree, closeTree, chyronOp, dip, dt }) => {
      const h = window.__GAME_TEST_HOOKS__;
      const c0 = h.app.sim.cows[0];
      const c1 = h.app.sim.cows[1];
      if (triggerCalf && c0 && c1) {
        c0.friendship = 92;
        c0.gloss = 0.96;
        c0.hunger = 88;
        c1.friendship = 84;
        c1.gloss = 0.86;
        c1.hunger = 86;
        h.app.setScriptInput({ x: 0, z: 0, dash: false, feed: false, brush: true });
      } else {
        h.app.setScriptInput({ x: 0, z: 0, dash: false, feed: false, brush: false });
      }
      if (openTree && !h.app.lineageOpen) h.toggleLineage();
      if (closeTree && h.app.lineageOpen) h.toggleLineage();

      if (!h.app.lineageOpen && c0) {
        const calf = h.app.sim.cows.find((c) => c.isCalf);
        if (calf) {
          calf.x = c0.x + 2.25;
          calf.z = c0.z + 0.55;
          calf.yaw = -2.45;
          calf.brushSparkleTimer = Math.max(calf.brushSparkleTimer, 0.9);
        }
        h.app.sim.player.x = c0.x - 1.5;
        h.app.sim.player.z = c0.z - 3.9;
        const tx = calf ? (c0.x + calf.x) * 0.5 : c0.x + 0.6;
        const tz = calf ? (c0.z + calf.z) * 0.5 : c0.z;
        h.app.sim.player.yaw = Math.atan2(-(tx - h.app.sim.player.x), -(tz - h.app.sim.player.z));
        h.app.sim.player.pitch = -0.09;
      }
      h.app.frame(dt, true);
      window.__PITCH_OVERLAY__.setChyron(
        chyronOp,
        "03 · TARTAN HEIRS & PEDIGREE LINEAGE",
        "BREED HIGHLAND ROYALTY · INHERIT TRAITS & BLOODLINE",
      );
      window.__PITCH_OVERLAY__.setFade(dip);
    },
    { triggerCalf, openTree, closeTree, chyronOp, dip, dt: 1 / FPS },
  );
  await captureFrame(f);
}

// =========================================================================
// SHOT 5 (Bars 11–14, 22.0–28.0s): Rivals, Glossy Seaweed & Shotgun Dodge!
// =========================================================================
const s5Start = f;
const s5 = BAR_F * 3;
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  if (h.app.lineageOpen) h.toggleLineage();
  h.app.sim.beachElapsed = 25;
  h.app.sim.player.x = -3.8;
  h.app.sim.player.z = 1.6;
  h.app.sim.player.yaw = -1.35;
  h.app.sim.player.pitch = -0.1;
  const jed = h.app.sim.rivals[0];
  if (jed) {
    jed.x = 2.8;
    jed.z = 2.6;
    jed.state = "forage";
    jed.reloadTimer = 0.2;
  }
  const c0 = h.app.sim.cows[0];
  if (c0) {
    c0.x = 0.4;
    c0.z = 6.2;
    c0.yaw = -2.2;
  }
  h.app.sim.foods.push(
    { id: 7771, kind: "seaweed", x: -0.9, z: 3.4, age: 0, targetedByGullId: null },
    { id: 7772, kind: "seaweed", x: 1.1, z: 4.8, age: 0, targetedByGullId: null },
    { id: 7773, kind: "seaweed", x: -2.4, z: 5.1, age: 0, targetedByGullId: null },
  );
});

for (let i = 0; i < s5; i++, f++) {
  const globalF = s5Start + i;
  const chyronOp = i < 7 ? i / 7 : i > s5 - 9 ? Math.max(0, (s5 - 2 - i) / 7) : 1;
  const dip = cutDip(i, s5, 4);
  await page.evaluate(
    ({ i, globalF, shotgunBlastFrame, fps, chyronOp, dip, dt }) => {
      const h = window.__GAME_TEST_HOOKS__;
      const jed = h.app.sim.rivals[0];
      const warnF = shotgunBlastFrame - Math.round(1.4 * fps);
      const lockF = shotgunBlastFrame - Math.round(0.45 * fps);
      const dashF = shotgunBlastFrame - Math.round(0.32 * fps);
      if (jed && globalF === warnF) {
        jed.state = "aim";
        jed.aimTimer = 1.4;
        jed.aimLocked = false;
        jed.aimYaw = Math.atan2(h.app.sim.player.x - jed.x, h.app.sim.player.z - jed.z);
      }
      if (jed && globalF === lockF) jed.aimLocked = true;
      if (jed && globalF === shotgunBlastFrame) {
        jed.state = "forage";
        jed.blastFlashTimer = 0.28;
        jed.blastYaw = jed.aimYaw;
        jed.reloadTimer = 10;
      }

      if (globalF < dashF) {
        const tx = jed ? jed.x * 0.7 : 2.0;
        const tz = jed ? jed.z * 0.8 + 1.2 : 3.2;
        h.app.sim.player.yaw = Math.atan2(-(tx - h.app.sim.player.x), -(tz - h.app.sim.player.z));
        h.app.sim.player.pitch = -0.14;
        h.app.setScriptInput({ x: 0.4, z: -0.7, dash: false, feed: false, brush: false });
      } else if (globalF === dashF) {
        h.app.setScriptInput({ x: -1, z: -0.3, dash: true, feed: false, brush: false });
      } else {
        const c0 = h.app.sim.cows[0];
        if (c0) {
          h.app.sim.player.yaw = Math.atan2(-(c0.x - h.app.sim.player.x), -(c0.z - h.app.sim.player.z));
          h.app.sim.player.pitch = -0.1;
        }
        h.app.setScriptInput({ x: 0, z: -0.85, dash: false, feed: i === Math.round(fps * 4.5), brush: false });
      }
      h.app.frame(dt, true);
      window.__PITCH_OVERLAY__.setChyron(
        chyronOp,
        "04 · COASTAL CHAOS",
        "BANDIT GULLS · SHOTGUN RIVALS · SURGING HIGH TIDE",
      );
      window.__PITCH_OVERLAY__.setFade(dip);
    },
    { i, globalF, shotgunBlastFrame, fps: FPS, chyronOp, dip, dt: 1 / FPS },
  );
  await captureFrame(f);
}

// =========================================================================
// SHOT 6 (Bars 14–16, 28.0–32.0s): Painted Farm Truck & Lantern-Lit Gate!
// =========================================================================
const s6 = BAR_F * 2;
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  for (const cow of h.app.sim.cows) {
    cow.playerFeeds = Math.max(cow.playerFeeds, 2);
    cow.hunger = 90;
    cow.state = "escort";
  }
  h.app.sim.playerFeeds = 8;
  h.app.sim.score = Math.max(h.app.sim.score, 320);
  h.app.sim.gateOpen = true;
  h.app.sim.chapter = "gate_open";

  h.app.sim.player.x = 1.6;
  h.app.sim.player.z = -1.2;
  h.app.sim.player.yaw = 0.25;
  h.app.sim.player.pitch = 0.02;
  const herdCoords = [
    [-2.4, -5.2, 3.05],
    [1.8, -6.4, 3.2],
    [3.8, -4.6, 3.1],
    [-0.4, -7.2, 3.15],
  ];
  h.app.sim.cows.forEach((c, idx) => {
    const hc = herdCoords[idx];
    if (hc) {
      c.x = hc[0];
      c.z = hc[1];
      c.yaw = hc[2];
    }
  });
});

for (let i = 0; i < s6; i++, f++) {
  const t = i / s6;
  const chyronOp = i < 7 ? i / 7 : i > s6 - 9 ? Math.max(0, (s6 - 2 - i) / 7) : 1;
  const dip = cutDip(i, s6, 4);
  await page.evaluate(
    ({ t, chyronOp, dip, dt }) => {
      const h = window.__GAME_TEST_HOOKS__;
      h.app.sim.player.yaw = 0.24 - t * 0.16;
      h.app.sim.player.pitch = 0.01;
      h.app.setScriptInput({ x: 0, z: -0.65, dash: false, feed: false, brush: false });
      h.app.frame(dt, true);
      window.__PITCH_OVERLAY__.setChyron(
        chyronOp,
        "05 · SEASIDE FAIR FINALE",
        "ESCORT YOUR GLOSSY HIGHLAND HERD FOR THE GOLDEN BELL",
      );
      window.__PITCH_OVERLAY__.setFade(dip);
    },
    { t, chyronOp, dip, dt: 1 / FPS },
  );
  await captureFrame(f);
}

// =========================================================================
// SHOT 7 (Bars 16–18, 32.0–36.0s): Golden Bell Hero Orbit & End Card!
// =========================================================================
const s7 = BAR_F * 2;
await page.evaluate(() => {
  const h = window.__GAME_TEST_HOOKS__;
  h.setHudVisible(false);
  h.app.sim.chapter = "ending";
  h.app.sim.gateOpen = true;
  // Pose gleaming Highland herd & calf flanking the sculpted brass Golden Bell stand at (0, 0, -9.2)!
  const pose = [
    [-2.4, -8.8, 0.55, 0.98],
    [2.4, -8.6, -0.55, 0.95],
    [4.4, -7.2, -0.95, 0.92],
    [-1.1, -6.9, 0.35, 0.94],
  ];
  h.app.sim.cows.forEach((c, idx) => {
    const p = pose[idx];
    if (p) {
      c.x = p[0];
      c.z = p[1];
      c.yaw = p[2];
      c.gloss = p[3];
      c.happyTimer = 3.0;
      c.brushSparkleTimer = 1.1;
    }
  });
});

for (let i = 0; i < s7; i++, f++) {
  const p = smooth(i / (s7 - 1));
  const endCardOp = i < 28 ? 0 : Math.min(1, (i - 28) / 14);
  const dip = i < 4 ? 1 - i / 4 : i > s7 - 11 ? (i - (s7 - 11)) / 11 : 0;
  await page.evaluate(
    ({ p, endCardOp, dip, dt }) => {
      const h = window.__GAME_TEST_HOOKS__;
      const angle = -0.68 + p * 1.36;
      const dist = 6.2 - p * 0.6;
      h.setCinematicCamera({
        x: Math.sin(angle) * dist,
        y: 2.1 + p * 0.65,
        z: -9.2 + Math.cos(angle) * dist,
        lookX: 0,
        lookY: 1.45,
        lookZ: -9.2,
        fov: 48,
        hideHands: true,
      });
      for (const c of h.app.sim.cows) {
        c.happyTimer = 2.0;
        c.brushSparkleTimer = 0.85;
      }
      h.app.frame(dt, true);
      window.__PITCH_OVERLAY__.setChyron(0, "", "");
      window.__PITCH_OVERLAY__.setTitle(
        endCardOp,
        "PLAYABLE NOW IN BROWSER · 60 HZ PBR · ZERO CHILL",
        "BEACH COWS",
        "SHADES ON · CROWN UP · RING THE GOLDEN BELL",
      );
      window.__PITCH_OVERLAY__.setFade(dip);
    },
    { p, endCardOp, dip, dt: 1 / FPS },
  );
  await captureFrame(f);
}

await browser.close();
await server.close();

// 3. Extract a crisp Highland photo-gloss poster frame from Shot 3 (near peak gloss)!
const posterFrame = Math.round(14.0 * FPS);
console.log("Encoding 720p H.264/AAC pitch trailer & poster via ffmpeg...");
await runFfmpeg(["-y", "-i", path.join(tmpDir, `${String(posterFrame).padStart(5, "0")}.jpg`), "-q:v", "2", posterPath]);

// 4. Mux real-capture frames + 48 kHz sequenced soundtrack into videos/pitch-trailer.mp4!
await runFfmpeg([
  "-y",
  "-framerate",
  String(FPS),
  "-i",
  path.join(tmpDir, "%05d.jpg"),
  "-i",
  wavPath,
  "-r",
  "30",
  "-c:v",
  "libx264",
  "-preset",
  "medium",
  "-crf",
  "19",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-ar",
  "48000",
  "-movflags",
  "+faststart",
  "-shortest",
  mp4Path,
]);

const info = await stat(mp4Path);
console.log(`Pitch trailer rendered: ${mp4Path} (${(info.size / (1024 * 1024)).toFixed(2)} MB)`);
console.log(`Poster saved: ${posterPath}`);

await rm(path.join(root, "artifacts/tmp"), { recursive: true, force: true });

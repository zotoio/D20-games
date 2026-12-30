#!/usr/bin/env node
/**
 * Post-fix Quiet Hours audio proof: 3-minute desktop + 4x throttled mobile underrun counts.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { HOST, ROOT, findChrome } from "./lib.mjs";

const PORT = 5207;
const BASE_URL = `http://${HOST}:${PORT}/play/?qa=1`;
const DURATION_MS = Number(process.env.QH_PROOF_MS ?? 180_000);
const OUT = process.env.QH_PROOF_OUT ?? path.join(ROOT, "artifacts", "qa", "audio-proof.json");

async function startPreview() {
  const proc = spawn("pnpm", ["exec", "vite", "preview", "--host", HOST, "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://${HOST}:${PORT}/play/`);
      if (res.ok) return { stop: () => proc.kill("SIGTERM") };
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  proc.kill("SIGKILL");
  throw new Error("preview failed");
}

const INSTRUMENT = `(() => {
  if (window.__QH_AUDIO_DIAG__) return;
  const stats = {
    createOscillator: 0,
    createGain: 0,
    createBufferSource: 0,
    starts: 0,
    lateStarts: 0,
    nonMonotonicStarts: 0,
    lastStartByCtx: new WeakMap(),
    gainValueWrites: 0,
    ctx: null,
  };
  window.__QH_AUDIO_DIAG__ = stats;
  const Orig = window.AudioContext;
  window.AudioContext = class extends Orig {
    constructor(...args) {
      super(...args);
      stats.ctx = this;
    }
  };
  const wrap = (proto, name, key) => {
    const orig = proto[name];
    proto[name] = function (...args) {
      stats[key] += 1;
      return orig.apply(this, args);
    };
  };
  wrap(AudioContext.prototype, "createOscillator", "createOscillator");
  wrap(AudioContext.prototype, "createGain", "createGain");
  wrap(AudioContext.prototype, "createBufferSource", "createBufferSource");
  const startOsc = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when) {
    stats.starts += 1;
    const ctx = this.context;
    const t = when ?? ctx.currentTime;
    if (t < ctx.currentTime - 0.01) stats.lateStarts += 1;
    const last = stats.lastStartByCtx.get(ctx) ?? -1;
    if (t + 1e-6 < last) stats.nonMonotonicStarts += 1;
    stats.lastStartByCtx.set(ctx, Math.max(last, t));
    return startOsc.call(this, when);
  };
  const desc = Object.getOwnPropertyDescriptor(AudioParam.prototype, "value");
  if (desc?.set) {
    Object.defineProperty(AudioParam.prototype, "value", {
      configurable: true,
      enumerable: true,
      get() { return desc.get.call(this); },
      set(v) { stats.gainValueWrites += 1; return desc.set.call(this, v); },
    });
  }
})();`;

async function runProfile(browser, profile) {
  const context = await browser.newContext({
    viewport: profile.viewport,
    deviceScaleFactor: profile.dpr,
    isMobile: profile.mobile,
    hasTouch: profile.mobile,
    userAgent: profile.ua,
  });
  const page = await context.newPage();
  await page.addInitScript(INSTRUMENT);
  if (profile.cpuThrottle) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpuThrottle });
  }
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
  await page.mouse.click(40, 40);
  await page.evaluate(() => {
    window.__GAME_TEST_HOOKS__.app.engine.startNewJourney();
    window.__GAME_TEST_HOOKS__.manual(false);
  });
  const started = Date.now();
  while (Date.now() - started < DURATION_MS) {
    await page.waitForTimeout(1000);
  }
  const result = await page.evaluate(() => {
    const d = window.__QH_AUDIO_DIAG__;
    const ac = d?.ctx;
    return {
      running: window.__GAME_TEST_HOOKS__.getDiagnostics().audioRunning,
      diag: d
        ? {
            createOscillator: d.createOscillator,
            createGain: d.createGain,
            createBufferSource: d.createBufferSource,
            starts: d.starts,
            lateStarts: d.lateStarts,
            nonMonotonicStarts: d.nonMonotonicStarts,
            gainValueWrites: d.gainValueWrites,
          }
        : null,
      playback: ac?.playbackStats
        ? {
            underrunEvents: ac.playbackStats.underrunEvents,
            underrunDuration: ac.playbackStats.underrunDuration,
            totalDuration: ac.playbackStats.totalDuration,
          }
        : null,
      scene: window.__GAME_TEST_HOOKS__.getDiagnostics().sceneId,
    };
  });
  await context.close();
  return {
    profile: profile.name,
    durationSec: DURATION_MS / 1000,
    ...result,
    underrunEvents: result.playback?.underrunEvents ?? 0,
  };
}

async function main() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const server = await startPreview();
  const browser = await chromium.launch({
    headless: true,
    executablePath: findChrome(),
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--autoplay-policy=no-user-gesture-required",
      "--use-gl=angle",
      "--use-angle=vulkan",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
    ],
  });
  try {
    const desktop = await runProfile(browser, {
      name: "desktop-1080p",
      viewport: { width: 1920, height: 1080 },
      dpr: 1,
      mobile: false,
    });
    const mobile = await runProfile(browser, {
      name: "mobile-throttled-4x",
      viewport: { width: 390, height: 844 },
      dpr: 2,
      mobile: true,
      cpuThrottle: 4,
      ua: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    });
    const report = { capturedAt: new Date().toISOString(), durationMs: DURATION_MS, desktop, mobile };
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    if ((desktop.underrunEvents ?? 0) !== 0 || (mobile.underrunEvents ?? 0) !== 0) {
      throw new Error(`Underruns detected: desktop=${desktop.underrunEvents} mobile=${mobile.underrunEvents}`);
    }
  } finally {
    await browser.close();
    server.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// Adaptive quality matrix: low-end mobile, mid-range laptop, and RTX 4090 Ultra.
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(import.meta.dirname, "..");
const req = createRequire(path.join(root, "games/aegis-island/package.json"));
const { chromium } = req("playwright");

const GAMES = [
  "aegis-island",
  "highland-fury",
  "quiet-hours",
  "helios-drift",
  "prism-overdrive",
  "beach-cows",
  "fury-fluff",
  "facetfall",
];

const PROFILES = [
  {
    id: "low-mobile",
    label: "Low-end mobile",
    qaGpu: "Apple GPU",
    cpuThrottle: 6,
    softwareGpu: false,
    context: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      hasTouch: true,
      isMobile: true,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    },
  },
  {
    id: "mid-laptop",
    label: "Mid-range laptop",
    qaGpu: "Intel Iris Xe Graphics",
    cpuThrottle: 4,
    softwareGpu: false,
    context: {
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      hasTouch: false,
      isMobile: false,
    },
  },
  {
    id: "rtx-4090",
    label: "RTX 4090 Ultra",
    qaGpu: "",
    cpuThrottle: 1,
    softwareGpu: false,
    context: {
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      hasTouch: false,
      isMobile: false,
    },
  },
];

let nextPort = 5620;

async function startServer(game) {
  const dir = path.join(root, "games", game);
  const p = nextPort++;
  if (game === "aegis-island") {
    const proc = spawn(process.execPath, [path.join(dir, "server/index.mjs")], {
      cwd: dir,
      env: { ...process.env, PORT: String(p) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("aegis server timeout")), 20000);
      proc.stdout.once("data", () => {
        clearTimeout(t);
        resolve();
      });
      proc.once("exit", (code) => {
        clearTimeout(t);
        reject(new Error(`aegis server exited ${code}`));
      });
    });
    return { url: `http://127.0.0.1:${p}/play/`, stop: () => proc.kill("SIGTERM") };
  }
  const proc = spawn(
    "pnpm",
    ["exec", "vite", "preview", "--host", "127.0.0.1", "--port", String(p), "--strictPort"],
    { cwd: dir, detached: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  const baseUrl = `http://127.0.0.1:${p}`;
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (proc.exitCode != null) throw new Error(`${game} preview exited ${proc.exitCode} on port ${p}`);
    for (const suffix of ["/play/", "/"]) {
      try {
        const r = await fetch(`${baseUrl}${suffix}`);
        if (r.ok && proc.exitCode == null) {
          return {
            url: `${baseUrl}${suffix}`,
            stop: () => {
              try {
                process.kill(-proc.pid, "SIGTERM");
              } catch {}
            },
          };
        }
      } catch {}
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  try {
    process.kill(-proc.pid, "SIGTERM");
  } catch {}
  throw new Error(`${game} preview timeout`);
}

async function enterGame(game, page) {
  await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 90000 }).catch(() => {});
  if (game === "aegis-island") {
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__?.app && !window.__GAME_TEST_HOOKS__.app.busy, null, { timeout: 120000 }).catch(() => {});
    const playBtn = page.getByRole("button", { name: "New Island" });
    if (await playBtn.isVisible().catch(() => false)) {
      await playBtn.click();
      await page.fill("#seed", "1977").catch(() => {});
      await page.getByRole("button", { name: "Land" }).click().catch(() => {});
      await page.waitForFunction(() => !window.__GAME_TEST_HOOKS__.app.busy && window.__GAME_TEST_HOOKS__.app.screen === null, null, { timeout: 120000 }).catch(() => {});
    }
  } else if (game === "highland-fury") {
    await page.evaluate(() => window.__GAME_TEST_HOOKS__?.skipToBeach?.()).catch(() => {});
  } else if (game === "quiet-hours") {
    await page.evaluate(() => {
      const h = window.__GAME_TEST_HOOKS__;
      h?.app?.engine?.startNewJourney?.();
      h?.jumpToScene?.("unreliable_lighthouse", "unspoken_storm");
      h?.setDrawProgress?.(1);
      h?.app?.engine?.dismissHelpIntro?.();
    }).catch(() => {});
  } else if (game === "helios-drift") {
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__?.app?.view?.ready, null, { timeout: 90000 }).catch(() => {});
    const startBtn = page.getByRole("button", { name: "New career" });
    if (await startBtn.isVisible().catch(() => false)) await startBtn.click();
    await page.waitForTimeout(2500);
  } else if (game === "prism-overdrive") {
    const raceBtn = page.getByRole("button", { name: "Race", exact: true });
    if (await raceBtn.isVisible().catch(() => false)) await raceBtn.click();
  } else if (game === "beach-cows" || game === "fury-fluff") {
    const play = page.getByRole("button", { name: /play|start|begin/i }).first();
    if (await play.isVisible().catch(() => false)) await play.click().catch(() => {});
  } else if (game === "facetfall") {
    await page.evaluate(() => {
      const hooks = window.__GAME_TEST_HOOKS__;
      hooks?.manual?.(false);
      hooks?.start?.();
    }).catch(() => {});
  }
  await page.waitForTimeout(1500);
}

async function keepPlaying(game, page) {
  if (game === "facetfall") {
    await page
      .evaluate(() => {
        const hooks = window.__GAME_TEST_HOOKS__;
        const screen = hooks?.app?.screen;
        if (screen === "finale" || screen === "title") {
          hooks.restart?.();
          hooks.start?.();
        }
      })
      .catch(() => {});
    return;
  }
  if (game !== "fury-fluff") return;
  await page
    .evaluate(() => {
      const hooks = window.__GAME_TEST_HOOKS__;
      if (hooks?.getDiagnostics?.().over || hooks?.getDiagnostics?.().screen === "end") {
        hooks.restart?.();
        hooks.start?.();
      }
      const again = [...document.querySelectorAll("button")].find((b) => /play again/i.test(b.textContent ?? ""));
      again?.click();
    })
    .catch(() => {});
}

function summarizeFrames(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const avg = times.length ? times.reduce((s, v) => s + v, 0) / times.length : 0;
  const p90 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.9) - 1)] : 0;
  return {
    frames: times.length,
    fps: avg > 0 ? Math.round((1000 / avg) * 10) / 10 : 0,
    avgMs: Math.round(avg * 100) / 100,
    p90Ms: Math.round(p90 * 100) / 100,
    trace: times.filter((_, i) => i % 8 === 0).slice(0, 80),
  };
}

async function sampleFps(page, seconds) {
  const mark = await page.evaluate(() => {
    const qa = window.__ADAPTIVE_QUALITY__;
    return {
      frameCount: qa?.frameCount ?? 0,
      hasTrace: Array.isArray(qa?.frameTrace),
    };
  });
  if (mark.hasTrace) {
    await page.waitForTimeout(seconds * 1000);
    const times = await page.evaluate((started) => {
      const qa = window.__ADAPTIVE_QUALITY__;
      const gained = Math.max(0, (qa?.frameCount ?? 0) - started);
      const trace = qa?.frameTrace ?? [];
      return trace.slice(-gained).filter((dt) => dt > 0 && dt < 2000);
    }, mark.frameCount);
    return { ...summarizeFrames(times), source: "game-loop" };
  }
  return page.evaluate(async (duration) => {
    const times = [];
    let last = performance.now();
    await new Promise((resolve) => {
      const start = performance.now();
      let count = 0;
      const step = (now) => {
        const dt = now - last;
        last = now;
        if (count > 4 && dt > 0 && dt < 2000) times.push(Math.round(dt * 100) / 100);
        count++;
        if (now - start >= duration * 1000) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const sorted = [...times].sort((a, b) => a - b);
    const avg = times.length ? times.reduce((s, v) => s + v, 0) / times.length : 0;
    const p90 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.9) - 1)] : 0;
    return {
      frames: times.length,
      fps: avg > 0 ? Math.round((1000 / avg) * 10) / 10 : 0,
      avgMs: Math.round(avg * 100) / 100,
      p90Ms: Math.round(p90 * 100) / 100,
      trace: times.filter((_, i) => i % 8 === 0).slice(0, 80),
      source: "raf",
    };
  }, seconds);
}

async function readAdaptive(page) {
  return page.evaluate(() => window.__ADAPTIVE_QUALITY__ ?? null);
}

function launchArgs(softwareGpu) {
  const common = [
    "--no-sandbox",
    "--headless=new",
    "--ignore-gpu-blocklist",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
  ];
  if (softwareGpu) return [...common, "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  return [...common, "--use-gl=angle", "--use-angle=vulkan", "--enable-features=Vulkan"];
}

const onlyGame = process.argv[2] ?? null;
const onlyProfile = process.argv[3] ?? null;
const games = GAMES.filter((g) => !onlyGame || g === onlyGame);
const profiles = PROFILES.filter((p) => !onlyProfile || p.id === onlyProfile);

const outRoot = path.join(root, "docs/qa/adaptive-quality");
await mkdir(outRoot, { recursive: true });
const resultsPath = path.join(outRoot, "results.json");
let results = {};
try {
  results = JSON.parse(await readFile(resultsPath, "utf8"));
} catch {
  results = {};
}

async function saveResults() {
  await writeFile(resultsPath, JSON.stringify(results, null, 2));
}

for (const profile of profiles) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: "/usr/bin/google-chrome",
    args: launchArgs(profile.softwareGpu),
  });
  try {
    for (const game of games) {
      console.log(`\n=== ${game} / ${profile.id} ===`);
      const gameDir = path.join(outRoot, game);
      await mkdir(gameDir, { recursive: true });
      const server = await startServer(game);
      const ctx = await browser.newContext(profile.context);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      const cdp = await ctx.newCDPSession(page);
      if (profile.cpuThrottle > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpuThrottle });
      const qa = new URL(server.url);
      qa.searchParams.set("qa", "1");
      qa.searchParams.set("seed", "1977");
      if (profile.qaGpu) qa.searchParams.set("qaGpu", profile.qaGpu);
      const runOnce = async () => {
        await page.goto(qa.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
        await enterGame(game, page);
        const start = await readAdaptive(page);
        await page.screenshot({ path: path.join(gameDir, `${profile.id}-start.jpg`), type: "jpeg", quality: 80, timeout: 60000 });
        const early = await sampleFps(page, 3);
        const settleMs = profile.id === "rtx-4090" ? 22000 : 90000;
        const settleUntil = Date.now() + settleMs;
        while (Date.now() < settleUntil) {
          await keepPlaying(game, page);
          await page.waitForTimeout(2000);
        }
        await keepPlaying(game, page);
        const settled = await readAdaptive(page);
        await page.waitForTimeout(1000);
        const late = await sampleFps(page, 6);
        await page.screenshot({ path: path.join(gameDir, `${profile.id}-settled.jpg`), type: "jpeg", quality: 80, timeout: 60000 });
        return {
          profile: profile.id,
          label: profile.label,
          startPreset: start?.startPreset ?? start?.preset ?? null,
          settledPreset: settled?.preset ?? null,
          startStep: start?.stepIndex ?? null,
          settledStep: settled?.stepIndex ?? null,
          settledP90Ms: settled?.p90Ms ?? null,
          pixelRatio: settled?.pixelRatio ?? null,
          override: settled?.override ?? start?.override ?? null,
          reasons: start?.reasons ?? [],
          early,
          late,
          errors: errors.length,
          errorMessages: errors.slice(0, 4),
        };
      };
      try {
        let row;
        try {
          row = await runOnce();
        } catch (err) {
          console.error(`  retry after: ${err.message}`);
          await page.goto(qa.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
          row = await runOnce();
        }
        results[game] ??= {};
        results[game][profile.id] = row;
        await saveResults();
        console.log(
          `  start=${row.startPreset} settled=${row.settledPreset} step=${row.startStep}->${row.settledStep} fps=${row.late.fps} p90=${row.late.p90Ms} err=${row.errors}`,
        );
      } catch (err) {
        console.error(`  FAILED: ${err.message}`);
        results[game] ??= {};
        results[game][profile.id] = { error: err.message };
        await saveResults();
      } finally {
        await ctx.close();
        server.stop();
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  } finally {
    await browser.close();
  }
}

await saveResults();
console.log(`\nSaved ${resultsPath}`);

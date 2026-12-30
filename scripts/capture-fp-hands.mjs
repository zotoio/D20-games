#!/usr/bin/env node
/**
 * GPU captures of first-person hands for Helios Drift, Highland Fury, Quiet Hours, and Beach Cows.
 * Usage: QA_GPU=1 node scripts/capture-fp-hands.mjs before|after
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "../games/aegis-island/node_modules/playwright/index.mjs";

const stage = process.argv[2] === "after" ? "after" : "before";
const coverageOnly = process.argv.includes("--coverage-only");
const repo = path.resolve(import.meta.dirname, "..");
const ARGS = [
  "--enable-gpu",
  `--use-angle=${process.env.QA_ANGLE ?? "vulkan"}`,
  "--ignore-gpu-blocklist",
  "--enable-features=Vulkan",
  "--mute-audio",
  "--no-sandbox",
];

function preview(cwd, port) {
  const child = spawn(process.execPath, [path.join(cwd, "node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd,
    stdio: ["ignore", "pipe", "inherit"],
  });
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`preview ${cwd} timed out`)), 30000);
    child.stdout.on("data", (d) => {
      if (String(d).includes(String(port))) {
        clearTimeout(t);
        resolve({ base: `http://127.0.0.1:${port}`, stop: () => child.kill() });
      }
    });
    child.once("exit", () => reject(new Error(`preview ${cwd} exited`)));
  });
}

async function shot(page, file) {
  await page.screenshot({ path: file, type: "jpeg", quality: 90 });
  console.log(file);
}

async function gpuName(page) {
  return page.evaluate(() => {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return "none";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
}

async function recordClip(page, outDir, stepFn) {
  const framesDir = path.join(outDir, "_clip_frames");
  await mkdir(framesDir, { recursive: true });
  for (let i = 0; i < 120; i++) {
    await page.evaluate(stepFn, { i, dt: 1 / 12 });
    await page.screenshot({ path: path.join(framesDir, `f_${String(i).padStart(4, "0")}.jpg`), type: "jpeg", quality: 82 });
  }
  const encoded = spawnSync("python3", [path.join(repo, "scripts/fp-hands-encode-clip.py"), framesDir, path.join(outDir, "clip-10s.webp")], { encoding: "utf8" });
  if (encoded.status !== 0) throw new Error(encoded.stderr || "clip encode failed");
  console.log("clip", path.join(outDir, "clip-10s.webp"));
}

async function measureCoverage(page, hideExpr, outDir, tag) {
  const shown = path.join(outDir, `${tag}-shown.png`);
  const hidden = path.join(outDir, `${tag}-hidden.png`);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0, true));
  await page.screenshot({ path: shown, type: "png" });
  await page.evaluate(hideExpr.hide);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0, true));
  await page.screenshot({ path: hidden, type: "png" });
  await page.evaluate(hideExpr.show);
  await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0, true));
  const result = spawnSync("python3", [path.join(repo, "scripts/fp-hands-coverage.py"), shown, hidden], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "coverage failed");
  return JSON.parse(result.stdout);
}

async function captureHighland(browser, metrics) {
  const root = path.join(repo, "games/highland-fury");
  const out = path.join(root, "docs/qa/fp-hands", stage);
  await mkdir(out, { recursive: true });
  const server = await preview(root, 5610);
  try {
    for (const [tag, w, h] of [["desk", 1920, 1080], ["mobile", 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await page.goto(`${server.base}/play/?qa=1&seed=1977`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
      await page.evaluate(() => window.__GAME_TEST_HOOKS__.waitForAssets());
      await page.click(".btn-primary").catch(() => undefined);
      await page.evaluate(() => {
        const h = window.__GAME_TEST_HOOKS__;
        h.manual(true);
        h.skipToBeach();
        h.step(0.6, true);
      });
      await page.waitForFunction(() => {
        const stage = window.__GAME_TEST_HOOKS__.app.stage;
        return Boolean(stage?.viewModel?.scene?.getObjectByName("Palm_R") || stage?.scene?.getObjectByName("Palm_R"));
      }, null, { timeout: 30000 });
      await page.waitForTimeout(800);
      await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.4, true));
      metrics.gpu = metrics.gpu || (await gpuName(page));
      if (!coverageOnly) await shot(page, path.join(out, `${tag}-boar-hip.jpg`));
      const highlandCov = await measureCoverage(page, {
        hide: () => {
          const vm = window.__GAME_TEST_HOOKS__.app.stage.viewModel;
          if (vm?.scene) vm.scene.visible = false;
        },
        show: () => {
          const vm = window.__GAME_TEST_HOOKS__.app.stage.viewModel;
          if (vm?.scene) vm.scene.visible = true;
        },
      }, out, `${tag}-boar`);
      metrics.games.highland = metrics.games.highland || {};
      metrics.games.highland[tag] = { hip: highlandCov };
      console.log("highland", tag, JSON.stringify(highlandCov));
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.selectBrush("amberStatic");
        window.__GAME_TEST_HOOKS__.step(0.4, true);
      });
      await shot(page, path.join(out, `${tag}-amber-hip.jpg`));
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.selectBrush("driftwoodKelp");
        window.__GAME_TEST_HOOKS__.step(0.4, true);
      });
      await shot(page, path.join(out, `${tag}-kelp-hip.jpg`));
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.selectBrush("oakBoar");
        window.__GAME_TEST_HOOKS__.setInput({ brush: true });
        window.__GAME_TEST_HOOKS__.step(0.2, true);
      });
      await shot(page, path.join(out, `${tag}-boar-use.jpg`));
      if (tag === "desk") {
        await recordClip(page, out, ({ i }) => {
          const h = window.__GAME_TEST_HOOKS__;
          if (i === 36) h.setInput({ brush: true });
          if (i === 84) h.setInput({ brush: false });
          h.step(1 / 12, true);
        });
      }
      await ctx.close();
    }
  } finally {
    server.stop();
  }
}

async function captureQuiet(browser, metrics) {
  const root = path.join(repo, "games/quiet-hours");
  const out = path.join(root, "docs/qa/fp-hands", stage);
  await mkdir(out, { recursive: true });
  const server = await preview(root, 5607);
  try {
    for (const [tag, w, h] of [["desk", 1920, 1080], ["mobile", 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await page.goto(`${server.base}/play/?qa=1`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
      await page.evaluate(() => {
        const h = window.__GAME_TEST_HOOKS__;
        h.manual(true);
        h.app.engine.startNewJourney();
        h.setDrawProgress(null);
        h.step(1.4, true);
      });
      await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__.app.renderer.fpRig.vmScene.getObjectByName("Palm_R")), null, { timeout: 30000 });
      await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.6, true));
      metrics.gpu = metrics.gpu || (await gpuName(page));
      await shot(page, path.join(out, `${tag}-lantern-hip.jpg`));
      const quietCov = await measureCoverage(page, {
        hide: () => {
          window.__GAME_TEST_HOOKS__.app.renderer.fpRig.vmScene.visible = false;
        },
        show: () => {
          window.__GAME_TEST_HOOKS__.app.renderer.fpRig.vmScene.visible = true;
        },
      }, out, `${tag}-lantern`);
      metrics.games.quiet = metrics.games.quiet || {};
      metrics.games.quiet[tag] = { hip: quietCov };
      console.log("quiet", tag, JSON.stringify(quietCov));
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.step(0.8, true);
      });
      await shot(page, path.join(out, `${tag}-lantern-idle.jpg`));
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.app.renderer.fpRig.triggerReach();
        window.__GAME_TEST_HOOKS__.step(0.25, true);
      });
      await shot(page, path.join(out, `${tag}-pencil-use.jpg`));
      if (tag === "desk") {
        await recordClip(page, out, ({ i }) => {
          const h = window.__GAME_TEST_HOOKS__;
          if (i === 40 || i === 80) h.app.renderer.fpRig.triggerReach();
          h.step(1 / 12, true);
        });
      }
      await ctx.close();
    }
  } finally {
    server.stop();
  }
}

async function captureBeach(browser, metrics) {
  const root = path.join(repo, "games/beach-cows");
  const out = path.join(root, "docs/qa/fp-hands", stage);
  await mkdir(out, { recursive: true });
  const server = await preview(root, 5612);
  try {
    for (const [tag, w, h] of [["desk", 1920, 1080], ["mobile", 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await page.goto(`${server.base}/play/?qa=1&seed=7`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
      await page.evaluate(() => {
        const h = window.__GAME_TEST_HOOKS__;
        h.manual(true);
        h.skipToBeach();
        h.step(0.5, true);
      });
      await page.waitForFunction(() => {
        const stage = window.__GAME_TEST_HOOKS__.app?.stage ?? window.__GAME_TEST_HOOKS__.stage;
        return Boolean(stage?.vmCamera?.getObjectByName("Palm_R") || stage?.scene?.getObjectByName("Palm_R") || stage?.camera?.getObjectByName("Palm_R"));
      }, null, { timeout: 30000 });
      await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.4, true));
      metrics.gpu = metrics.gpu || (await gpuName(page));
      await shot(page, path.join(out, `${tag}-brush-hip.jpg`));
      const beachCov = await measureCoverage(page, {
        hide: () => {
          const stage = window.__GAME_TEST_HOOKS__.app?.stage ?? window.__GAME_TEST_HOOKS__.stage;
          if (stage?.vmScene) stage.vmScene.visible = false;
        },
        show: () => {
          const stage = window.__GAME_TEST_HOOKS__.app?.stage ?? window.__GAME_TEST_HOOKS__.stage;
          if (stage?.vmScene) stage.vmScene.visible = true;
        },
      }, out, `${tag}-brush`);
      metrics.games.beach = metrics.games.beach || {};
      metrics.games.beach[tag] = { hip: beachCov };
      console.log("beach", tag, JSON.stringify(beachCov));
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.brush();
        window.__GAME_TEST_HOOKS__.step(0.15, true);
      });
      await shot(page, path.join(out, `${tag}-brush-use.jpg`));
      if (tag === "desk") {
        await recordClip(page, out, ({ i }) => {
          const h = window.__GAME_TEST_HOOKS__;
          if (i === 36 || i === 72) h.brush();
          h.step(1 / 12, true);
        });
      }
      await ctx.close();
    }
  } finally {
    server.stop();
  }
}

async function captureHelios(browser, metrics) {
  const root = path.join(repo, "games/helios-drift");
  const out = path.join(root, "docs/qa/fp-hands", stage);
  await mkdir(out, { recursive: true });
  const server = await preview(root, 5601);
  try {
    for (const [tag, w, h] of [["desk", 1920, 1080], ["mobile", 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await page.goto(`${server.base}/play/?qa=1&seed=1977`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 120000 });
      await page.getByRole("button", { name: "New career" }).click();
      await page.evaluate(() => {
        const h = window.__GAME_TEST_HOOKS__;
        const g = () => h.app.game;
        h.tap = (a) => {
          g().controls.press(a);
          h.step(1 / 60, false);
          g().controls.lift(a);
        };
        h.until = (done, limit) => {
          for (let t = 0; t < limit; t += 0.1) {
            if (done()) return true;
            h.step(0.1, false);
          }
          return done();
        };
        h.descend = (site) => {
          h.hover(site, 90);
          h.settle();
          h.tap("land");
          return h.until(() => g().ship.landed, 60);
        };
        h.out = (back = 16) => {
          const { crew, ship, up } = g();
          crew.mode = "foot";
          crew.pos.copy(ship.pos).addScaledVector(ship.forward, -back).addScaledVector(ship.right, 3);
          crew.pos.setLength(ship.pos.length());
          crew.facing.copy(ship.forward).addScaledVector(up, -ship.forward.dot(up)).normalize();
          crew.pitch = 0;
          crew.vel.set(0, 0, 0);
          h.step(0.4, false);
        };
        h.manual(true);
        h.travel("cinder");
        h.give("dart");
        const site = h.app.game.place.planet.sites[0].id;
        h.descend(site);
        h.out(14);
        h.step(0.6, true);
      });
      await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__.app.stage.vmScene.getObjectByName("Palm_R")), null, { timeout: 30000 });
      await page.evaluate(() => window.__GAME_TEST_HOOKS__.step(0.4, true));
      metrics.gpu = metrics.gpu || (await gpuName(page));
      await shot(page, path.join(out, `${tag}-cutter-hip.jpg`));
      const heliosCov = await measureCoverage(page, {
        hide: () => {
          window.__GAME_TEST_HOOKS__.app.stage.vmScene.visible = false;
        },
        show: () => {
          window.__GAME_TEST_HOOKS__.app.stage.vmScene.visible = true;
        },
      }, out, `${tag}-cutter`);
      metrics.games.helios = metrics.games.helios || {};
      metrics.games.helios[tag] = { cutter: heliosCov };
      console.log("helios", tag, JSON.stringify(heliosCov));
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.app.game.crew.tool = "pulse";
        window.__GAME_TEST_HOOKS__.step(0.4);
      });
      await shot(page, path.join(out, `${tag}-pulse-hip.jpg`));
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__.app.game.crew.tool = "cutter";
        window.__GAME_TEST_HOOKS__.app.game.controls.fire = true;
        window.__GAME_TEST_HOOKS__.step(0.25);
      });
      await shot(page, path.join(out, `${tag}-cutter-use.jpg`));
      if (tag === "desk") {
        await recordClip(page, out, ({ i }) => {
          const h = window.__GAME_TEST_HOOKS__;
          h.app.game.controls.fire = i >= 36 && i < 84;
          if (i === 90) h.app.game.crew.tool = "pulse";
          h.step(1 / 12, false);
        });
      }
      await ctx.close();
    }
  } finally {
    server.stop();
  }
}

const browser = await chromium.launch({ headless: true, args: ARGS });
const metrics = { stage, gpu: "", games: {} };
try {
  await captureHighland(browser, metrics);
  await captureQuiet(browser, metrics);
  await captureBeach(browser, metrics);
  await captureHelios(browser, metrics);
} finally {
  await browser.close();
}
const out = path.join(repo, "docs/qa/fp-hands", `${stage}-other-games.json`);
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(metrics, null, 2));
console.log(JSON.stringify(metrics, null, 2));

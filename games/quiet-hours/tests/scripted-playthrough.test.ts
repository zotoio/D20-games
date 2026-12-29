import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";

const HOST = "127.0.0.1";
const CHROME_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
];

function findChrome(): string | undefined {
  for (const candidate of [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ]) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = 5216;
const BASE_URL = `http://${HOST}:${PORT}/play/?qa=1`;

const STAGE_ACTIONS: Record<string, readonly string[]> = {
  unquiet_bed: ["arrive_window", "breathe", "breathe", "breathe"],
  crowded_table: ["place_0", "place_1", "place_2", "place_3"],
  dark_hall: ["light_0", "light_1", "light_2"],
  storm_pane: ["breathe", "breathe", "breathe", "breathe"],
  open_door: ["walk_out"],
};

async function waitForServer(url: string, timeoutMs = 25_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not start at ${url}`);
}

describe("Playwright scripted playthrough of every night-house stage", () => {
  let server: ReturnType<typeof spawn> | null = null;

  beforeAll(async () => {
    server = spawn("pnpm", ["exec", "vite", "--host", HOST, "--port", String(PORT), "--strictPort"], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForServer(`http://${HOST}:${PORT}/play/`);
  }, 40_000);

  afterAll(() => {
    server?.kill("SIGTERM");
  });

  it("completes all five stages via scripted input and reaches dawn", async () => {
    const executablePath = findChrome();
    const browser = await chromium.launch({ headless: true, executablePath, args: CHROME_ARGS });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await page.waitForFunction(() => Boolean(window.__GAME_TEST_HOOKS__), null, { timeout: 20_000 });
      await page.evaluate(() => {
        window.__GAME_TEST_HOOKS__!.manual(true);
        window.__GAME_TEST_HOOKS__!.app.engine.startNewJourney();
        window.__GAME_TEST_HOOKS__!.setDrawProgress(1);
        window.__GAME_TEST_HOOKS__!.step(1.2, true);
        window.__GAME_TEST_HOOKS__!.app.engine.dismissHelpIntro();
      });

      const stages = ["unquiet_bed", "crowded_table", "dark_hall", "storm_pane", "open_door"] as const;
      for (const id of stages) {
        await page.evaluate((sceneId) => {
          window.__GAME_TEST_HOOKS__!.jumpToScene(sceneId);
          window.__GAME_TEST_HOOKS__!.setDrawProgress(1);
          window.__GAME_TEST_HOOKS__!.step(1.2, true);
          window.__GAME_TEST_HOOKS__!.app.engine.dismissHelpIntro();
        }, id);
        const scene = await page.evaluate(() => window.__GAME_TEST_HOOKS__!.getDiagnostics().sceneId);
        expect(scene).toBe(id);

        for (const actionId of STAGE_ACTIONS[id]!) {
          const pt = await page.evaluate(
            (aid) => window.__GAME_TEST_HOOKS__!.app.renderer.getInteractableClientPoint("action", undefined, aid),
            actionId,
          );
          expect(pt, `visible action ${actionId} on ${id}`).toBeTruthy();
          await page.mouse.click(pt!.x, pt!.y);
          await page.evaluate(() => window.__GAME_TEST_HOOKS__!.step(0.16, true));
        }

        const complete = await page.evaluate(() => window.__GAME_TEST_HOOKS__!.app.engine.snapshot().chapterComplete);
        expect(complete, `${id} should complete from scripted clicks`).toBe(true);
        await page.evaluate(() => window.__GAME_TEST_HOOKS__!.step(1.2, true));
      }

      const ending = await page.evaluate(() => window.__GAME_TEST_HOOKS__!.getDiagnostics());
      expect(ending.activeEnding).toBe("dawn");
      expect(ending.page).toBe("ending");
    } finally {
      await browser.close();
    }
  }, 90_000);
});

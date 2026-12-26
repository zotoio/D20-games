import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright";

/** Draws in software unless QA_GPU=1 asks for the graphics card. QA_ANGLE picks its driver. */
const DRAW = process.env.QA_GPU === "1" ? ["--enable-gpu", `--use-angle=${process.env.QA_ANGLE ?? "vulkan"}`] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
export const ARGS = [...DRAW, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"];

/** Uses an installed Chrome when there is one, otherwise Playwright's own browser. */
export async function launch(headed = false) {
  const executablePath = process.env.CHROME_PATH;
  return chromium.launch({ headless: !headed, args: ARGS, ...(executablePath ? { executablePath } : {}) });
}

/** Serves the production build. */
export async function serve(port) {
  const child = spawn(process.execPath, [path.resolve(import.meta.dirname, "../server/index.mjs")], { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    child.stdout.once("data", resolve);
    child.once("exit", () => reject(new Error("the server did not start; run pnpm build first")));
  });
  return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

/** Opens the game and collects anything that would count as a console failure. */
export async function open(browser, url, { width = 640, height = 360, ...rest } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...rest });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e.stack ?? e)));
  page.on("requestfailed", (r) => errors.push(`${r.url()} ${r.failure()?.errorText}`));
  await page.goto(url);
  return { ctx, page, errors };
}

export const hooks = (page, fn, arg) => page.evaluate(`(${fn})(window.__GAME_TEST_HOOKS__, ${JSON.stringify(arg ?? null)})`);
export const waitScreen = (page, name, timeout = 180000) => page.waitForFunction((n) => window.__GAME_TEST_HOOKS__?.app.screen === n && !window.__GAME_TEST_HOOKS__.app.busy, name, { timeout });

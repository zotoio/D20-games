import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(import.meta.dirname, "..");
/** Draws in software, the same on every machine. QA_GPU=1 uses the graphics card, and QA_ANGLE names a backend for it. */
const DRAW = process.env.QA_GPU ? ["--enable-gpu", `--use-angle=${process.env.QA_ANGLE ?? "vulkan"}`] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
export const ARGS = [...DRAW, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"];

/** Uses an installed Chrome when there is one, otherwise Playwright's own browser. */
export const launch = (extra = []) => chromium.launch({ args: [...ARGS, ...extra], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });

/** Serves the production build, unless QA_URL names a server that is already running. */
export async function serve() {
  if (process.env.QA_URL) return { base: process.env.QA_URL.replace(/\/$/, ""), stop() {} };
  const port = 5206;
  const child = spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => String(d).includes(String(port)) && resolve());
    child.once("exit", () => reject(new Error("the preview server did not start; run pnpm build first")));
  });
  return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

/** Opens the game and collects anything that would count as a console failure, and every request that leaves this machine. */
export async function open(browser, url, { width = 960, height = 540, ...rest } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...rest });
  const page = await ctx.newPage();
  const errors = [];
  const abroad = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e.stack ?? e)));
  page.on("requestfailed", (r) => errors.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on("request", (r) => {
    if (!/^(http:\/\/127\.0\.0\.1[:/]|data:|blob:)/.test(r.url())) abroad.push(r.url());
  });
  await page.goto(url);
  await ready(page);
  return { ctx, page, errors, abroad };
}

/** Waits for the hooks, takes the clock and waits for the first world. */
export async function ready(page) {
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__, null, { timeout: 120_000 });
  await page.evaluate(async () => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    await h.app.ready;
  });
}

export const hooks = (page, fn, arg) => page.evaluate(`(${fn})(window.__GAME_TEST_HOOKS__, ${JSON.stringify(arg ?? null)})`);

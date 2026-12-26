import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const root = path.resolve(import.meta.dirname, "..");
/** Draws in software, the same on every machine. QA_GPU=1 uses the graphics card, and QA_ANGLE names a backend for it. */
const DRAW = process.env.QA_GPU
  ? ["--headless=new", "--enable-gpu", `--use-angle=${process.env.QA_ANGLE ?? "vulkan"}`]
  : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
export const ARGS = [...DRAW, "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"];

const CHROME_CANDIDATES = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const resolveChrome = () => {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (existsSync(chromium.executablePath())) return undefined;
  return CHROME_CANDIDATES.find(existsSync);
};

/** Uses an installed Chrome when there is one, otherwise Playwright's own browser. Never opens a visible window. */
export const launch = (extra = []) => {
  const executablePath = resolveChrome();
  return chromium.launch({ headless: true, args: [...ARGS, ...extra], ...(executablePath ? { executablePath } : {}) });
};

/** Serves the production build on loopback only, unless QA_URL names a server that is already running. */
export async function serve(port = 5206) {
  if (process.env.QA_URL) return { base: process.env.QA_URL.replace(/\/$/, ""), stop() {} };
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

const KIT = `
export * as Tone from "tone";
export { Desk, Foley, Music } from "/src/audio/kit.ts";
export { acidCutoff } from "/src/audio/score.ts";
export { ACTS } from "/src/content/acts.ts";
export { CIRCUITS } from "/src/content/circuits.ts";
export { GROOVE, TIERS } from "/src/content/tuning.ts";
export { tuneOf } from "/src/content/tune.ts";
export { LiveSession } from "@demos/audio";
export { smoothstep } from "@demos/core";
`;
/** Serves the game's own band at /@offline-kit, on loopback, for a page that renders sound without playing it. */
export async function serveKit() {
  const id = "\0prism-offline-kit";
  const vite = await createServer({
    root,
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
    plugins: [{ name: "prism-offline-kit", resolveId: (want) => (want === "/@offline-kit" ? id : null), load: (want) => (want === id ? KIT : null) }],
  });
  await vite.listen();
  return { base: `http://127.0.0.1:${vite.httpServer.address().port}`, stop: () => vite.close() };
}

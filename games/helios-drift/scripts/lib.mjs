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
  const port = 5203;
  const child = spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => String(d).includes(String(port)) && resolve());
    child.once("exit", () => reject(new Error("the preview server did not start; run pnpm build first")));
  });
  return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

/** Opens the game and collects anything that would count as a console failure. */
export async function open(browser, url, { width = 960, height = 540, strict = false, ...rest } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...rest });
  if (strict) await ctx.addInitScript(strictPow);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e.stack ?? e)));
  page.on("requestfailed", (r) => errors.push(`${r.url()} ${r.failure()?.errorText}`));
  await page.goto(url);
  await ready(page);
  return { ctx, page, errors };
}

/**
 * GLSL leaves pow() of a negative number undefined. The software renderer answers with a number, and many graphics
 * cards with NaN, which bloom then spreads over the whole picture. This makes every shader answer as those cards do.
 */
function strictPow() {
  const { shaderSource } = WebGL2RenderingContext.prototype;
  const T = ["float", "vec2", "vec3", "vec4"];
  const each = (t) => (t === "float" ? "nanPow(x, y)" : `${t}(${["x", "y", "z", "w"].slice(0, +t[3]).map((k) => `nanPow(x.${k}, y.${k})`).join(", ")})`);
  const strict = [
    "float nanPow(float x, float y) { return x < 0.0 ? uintBitsToFloat(0x7fc00000u) : pow(x, y); }",
    ...T.map((t) => `${t} strictPow(${t} x, ${t} y) { return ${each(t)}; }`),
    "#define pow strictPow",
  ].join("\n");
  WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
    shaderSource.call(this, shader, source.replace(/precision highp int;/, (m) => `${m}\n${strict}\n`));
  };
}

/** Waits for the hooks and puts the pilot's helpers beside them. */
export async function ready(page) {
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__, null, { timeout: 120_000 });
  await page.evaluate(helpers);
}

export const hooks = (page, fn, arg) => page.evaluate(`(${fn})(window.__GAME_TEST_HOOKS__, ${JSON.stringify(arg ?? null)})`);

/** Things a player does, made of key presses and time. Runs in the page. */
function helpers() {
  const h = window.__GAME_TEST_HOOKS__;
  const g = () => h.app.game;
  h.tap = (a) => {
    g().controls.press(a);
    h.step(1 / 60, false);
    g().controls.lift(a);
  };
  h.until = (done, limit, each) => {
    for (let t = 0; t < limit; t += 0.1) {
      if (done()) return true;
      each?.();
      h.step(0.1, false);
    }
    return done();
  };
  /** Walks a straight line in ship space. */
  h.walk = (x, z, limit = 14) => {
    const { crew, controls } = g();
    controls.press("forward");
    const ok = h.until(() => crew.mode !== "walk" || Math.hypot(crew.pos.x - x, crew.pos.z - z) < 0.45, limit, () => {
      crew.yaw = Math.atan2(-(x - crew.pos.x), -(z - crew.pos.z));
      crew.pitch = 0;
    });
    controls.lift("forward");
    return ok;
  };
  /** Stands in front of the first fixture with this use, looking at it, somewhere the walls allow. */
  h.stand = (use, which = () => true) => {
    const { ship, crew } = g();
    const s = ship.hull.spots.find((o) => o.def.use === use && which(o));
    if (!s) return null;
    const hull = ship.hull;
    crew.mode = "walk";
    for (const far of [1, 0.8, 1.25, 0.6])
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        crew.pos.set(s.reach.x + Math.sin(a) * far, s.y, s.reach.z + Math.cos(a) * far);
        crew.vel.set(0, 0, 0);
        crew.grounded = true;
        crew.yaw = a;
        crew.pitch = Math.atan2(s.reach.y - (s.y + 1.64), far);
        const at = crew.pos.clone();
        h.step(1 / 60, false);
        if (crew.pos.distanceTo(at) < 0.08 && g().sys.boarding.focus?.spot === s && hull) return g().sys.boarding.focus.prompt;
      }
    return null;
  };
  h.descend = (site) => {
    h.hover(site, 90);
    h.settle();
    h.tap("land");
    return h.until(() => g().ship.landed, 60);
  };
  /** Turns whoever is outside to look at a point. */
  h.lookAt = (p) => {
    const { crew, up } = g();
    const eye = g().eye();
    const to = eye.pos.clone().set(p.x, p.y, p.z).sub(eye.pos).normalize();
    crew.pitch = Math.asin(to.dot(up));
    crew.facing.copy(to).addScaledVector(up, -to.dot(up)).normalize();
  };
  /** Steps outside without walking there. */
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
}

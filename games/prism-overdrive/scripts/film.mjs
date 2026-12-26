// Takes the pictures for the README and a short film, both from the build: `pnpm build && pnpm film [stills|film]`.
// The clock is stepped a frame at a time, so the film runs at the game's own speed however long a frame takes to draw.
// The menus are worked with a real mouse and real keys. In the races the computer has the wheel.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { hooks, launch, open, serve } from "./lib.mjs";

const art = path.resolve(import.meta.dirname, "../artifacts");
const [media, tmp] = [path.join(art, "media"), path.join(art, "tmp/frames")];
const FPS = 30;
const what = process.argv[2];
const server = await serve();
const browser = await launch();
const failures = [];

/** Circuit, comfort, seconds into the race, name. */
const STILLS = [
  ["canyon", "full", 42.86, "canyon-warp"],
  ["canyon", "balanced", 8.63, "canyon-pack"],
  ["mirage", "full", 58.66, "mirage-ring"],
  ["mirage", "balanced", 11.26, "mirage-causeway"],
  ["astral", "full", 16.53, "astral-loop"],
  ["astral", "full", 58.66, "astral-crimson"],
];

async function stills() {
  mkdirSync(media, { recursive: true });
  const { page, errors, ctx } = await open(browser, `${server.base}/?qa=1`, { width: 1920, height: 1080 });
  for (const [circuit, comfort, at, name] of STILLS) {
    await hooks(page, async (h, a) => {
      await h.enter(a.circuit);
      h.comfort(a.comfort);
      h.race(true);
      h.step(a.at, false);
      h.step(1 / 30);
    }, { circuit, comfort, at });
    // The fade from the last world runs on the clock, and has to be over.
    await page.evaluate(() => document.getAnimations().forEach((a) => Number.isFinite(a.effect.getComputedTiming().endTime) && a.finish()));
    await page.screenshot({ path: path.join(media, `${name}.png`) });
    console.log(name);
  }
  failures.push(...errors);
  await ctx.close();
}

async function film() {
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const { page, errors, ctx } = await open(browser, `${server.base}/?qa=1`, { width: 1280, height: 720 });
  await page.evaluate(() => {
    const make = (css) => {
      const d = document.createElement("div");
      d.style.cssText = `position:fixed;pointer-events:none;z-index:99999;${css}`;
      document.body.append(d);
      return d;
    };
    const cursor = make("width:18px;height:18px;margin:-9px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px #0009,inset 0 0 0 1px #0009;opacity:0");
    const label = make("left:50%;bottom:26px;translate:-50%;font:700 22px 'Barlow Condensed',sans-serif;color:#0d0a14;background:#f4ecd8;border-radius:7px;padding:5px 15px;opacity:0");
    let left = 0;
    const show = (text, seconds) => {
      label.textContent = text;
      left = seconds;
    };
    addEventListener("mousemove", (e) => Object.assign(cursor.style, { left: `${e.clientX}px`, top: `${e.clientY}px` }), true);
    addEventListener("mousedown", () => (cursor.style.background = "#fff"), true);
    addEventListener("mouseup", () => (cursor.style.background = ""), true);
    addEventListener("keydown", (e) => show(e.key === "Escape" ? "Esc" : e.key.toUpperCase(), 1), true);
    window.film = {
      show,
      frame(seconds) {
        cursor.style.opacity = window.__GAME_TEST_HOOKS__.app.page === "race" ? 0 : 1;
        left -= seconds;
        label.style.opacity = left > 0 ? 1 : 0;
        // Style sheet animations keep the film's time, not the clock's.
        for (const a of document.getAnimations()) {
          a.pause();
          a.currentTime = Number(a.currentTime ?? 0) + seconds * 1000;
        }
        window.__GAME_TEST_HOOKS__.step(seconds);
      },
    };
  });
  let n = 0;
  const frame = async () => {
    await page.evaluate((s) => window.film.frame(s), 1 / FPS);
    await page.screenshot({ path: path.join(tmp, `${String(n++).padStart(5, "0")}.jpg`), type: "jpeg", quality: 92 });
    if (n % 60 === 0) console.log(`${n / FPS} s`);
  };
  const roll = async (seconds) => {
    for (let i = 0; i < seconds * FPS; i++) await frame();
  };
  let mouse = [900, 420];
  const glide = async (to, seconds) => {
    const from = mouse;
    const k = Math.round(seconds * FPS);
    for (let i = 1; i <= k; i++) {
      const e = 1 - (1 - i / k) ** 3;
      mouse = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
      await page.mouse.move(...mouse);
      await frame();
    }
  };
  const middle = async (locator) => {
    const b = await locator.boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2, b];
  };
  const click = async (name) => {
    const [x, y] = await middle(page.getByRole("button", { name, exact: true }));
    await glide([x, y], 0.6);
    await page.mouse.down();
    await roll(0.1);
    await page.mouse.up();
  };
  const cut = (circuit, comfort, at) =>
    hooks(page, async (h, a) => {
      await h.enter(a.circuit);
      h.comfort(a.comfort);
      h.race(true);
      h.step(a.at, false);
      window.film.show("The computer drives", 2);
    }, { circuit, comfort, at });

  await page.mouse.move(...mouse);
  await roll(0.8);
  await click("Race");
  await hooks(page, (h) => {
    h.app.race.autopilot = true;
    window.film.show("The computer drives", 2.5);
    h.step(2.4, false);
  });
  await roll(7);
  await page.keyboard.press("Escape");
  // A race the computer drives runs on behind the pages, as on the title. Here it has to wait, as a player's does.
  await hooks(page, (h) => (h.app.race.autopilot = false));
  await roll(0.4);
  await click("Effects Lab");
  await click("Full Kaleidoscope");
  const [, y, box] = await middle(page.getByLabel("Kaleidoscope"));
  await glide([box.x + box.width * 0.7, y], 0.5);
  await page.mouse.down();
  await glide([box.x + box.width * 0.05, y], 0.7);
  await glide([box.x + box.width * 0.97, y], 0.9);
  await page.mouse.up();
  await click("Close");
  await click("Go on");
  await hooks(page, (h) => (h.app.race.autopilot = true));
  await roll(3);
  await page.keyboard.press("c");
  await roll(1.4);
  await page.keyboard.press("c");
  await roll(1.4);
  await page.keyboard.press("c");
  await roll(0.5);
  await cut("mirage", "full", 8.5);
  await roll(7);
  await cut("astral", "full", 11);
  await roll(8);
  failures.push(...errors);
  await ctx.close();
  mkdirSync(media, { recursive: true });
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-framerate", String(FPS), "-i", path.join(tmp, "%05d.jpg"), "-c:v", "libx264", "-crf", "23", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(art, "tmp/prism-overdrive.mp4")]);
}

try {
  if (what !== "film") await stills();
  if (what !== "stills") await film();
} finally {
  await browser.close();
  server.stop();
}
if (failures.length) console.error(failures);
process.exit(failures.length ? 1 : 0);

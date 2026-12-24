import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { launch, open, serve } from "../lib.mjs";

export const root = path.resolve(import.meta.dirname, "../..");
export const tmp = path.join(root, "artifacts/tmp/intro");
const local = path.join(root, "artifacts/tmp/bin/ffmpeg");
export const FFMPEG = process.env.FFMPEG ?? (existsSync(local) ? local : "ffmpeg");

/** Runs ffmpeg and waits. */
export async function ffmpeg(...args) {
  const p = spawn(FFMPEG, ["-y", "-loglevel", "error", ...args], { stdio: ["ignore", "inherit", "inherit"] });
  const [code] = await once(p, "exit");
  if (code) throw new Error(`ffmpeg ended with ${code}`);
}

/** Opens the game at a size, with the film crew in the page, and a place for them to send pictures. */
export async function lot({ width = 1920, height = 1080, scripts = ["kit.js", "shots.js"], data = {} } = {}) {
  await mkdir(tmp, { recursive: true });
  const { base, stop } = await serve();
  const browser = await launch();
  const { page, errors } = await open(browser, `${base}/?qa=1&seed=1977`, { width, height });
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.view.ready, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const h = window.__GAME_TEST_HOOKS__;
    h.manual(true);
    h.app.change("quality", "high");
    h.app.change("hints", false);
  });
  await page.addStyleTag({ content: "#ui{visibility:hidden}" });
  await page.evaluate((d) => Object.assign(window, d), data);
  for (const s of scripts) await page.addScriptTag({ content: await readFile(path.join(import.meta.dirname, s), "utf8") });
  await page.evaluate(([w, h]) => window.F.glass.size(w, h), [width, height]);

  let sink = null;
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const c of req) parts.push(c);
    try {
      await sink(Buffer.concat(parts));
      res.writeHead(200, { "Access-Control-Allow-Origin": "*" }).end();
    } catch (e) {
      res.writeHead(500, { "Access-Control-Allow-Origin": "*" }).end(String(e));
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  return {
    page, errors, url,
    /** Sends every picture the page posts through ffmpeg with these arguments, for as long as `work` runs. */
    async into(args, work) {
      const p = spawn(FFMPEG, ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${height}`, "-r", "60", "-i", "-", ...args], { stdio: ["pipe", "inherit", "inherit"] });
      const done = once(p, "exit");
      let n = 0;
      sink = async (b) => {
        n++;
        if (!p.stdin.write(b)) await once(p.stdin, "drain");
      };
      try {
        await work(url);
      } finally {
        p.stdin.end();
        await done;
      }
      if (p.exitCode) throw new Error(`ffmpeg ended with ${p.exitCode}`);
      return n;
    },
    async close() {
      await browser.close();
      server.close();
      stop();
    },
  };
}

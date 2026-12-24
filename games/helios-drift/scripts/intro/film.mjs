import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { CUTS } from "../../src/content/intro.ts";
import { lot, tmp } from "./lot.mjs";

/**
 * Films the opening from the production build, shot by shot, from the cue sheet in src/content/intro.ts.
 *
 *   node scripts/intro/film.mjs [shot,shot]          every frame at 1920x1080, eight pictures to a frame, into artifacts/tmp/intro/shots
 *   node scripts/intro/film.mjs --sheet [shot,shot]  six small stills of each, to look at the staging, in seconds
 *   node scripts/intro/film.mjs --at=40 [shot]       one frame at full size, into artifacts/tmp/intro/lab
 *   node scripts/intro/film.mjs --rough [shot,shot]  a quick 1280x720 take
 */
const args = process.argv.slice(2);
const [sheet, rough] = [args.includes("--sheet"), args.includes("--rough")];
const at = args.find((a) => a.startsWith("--at="))?.slice(5).split(",").map(Number);
const only = args.find((a) => !a.startsWith("--"))?.split(",");
const list = CUTS.filter((c) => !only || only.includes(c.id));
const [width, height] = sheet ? [960, 540] : rough ? [1280, 720] : [1920, 1080];
const subs = sheet ? 1 : rough ? 4 : 8;
const out = path.join(tmp, at ? "lab" : sheet ? "sheets" : rough ? "rough" : "shots");
await mkdir(out, { recursive: true });

const L = await lot({ width, height, data: { CUTS } });
const { page } = L;
const log = path.join(tmp, "takes.json");
const takes = JSON.parse(await readFile(log, "utf8").catch(() => "{}"));
let failed = 0;
for (const c of list) {
  const t0 = Date.now();
  try {
    await page.evaluate((id) => {
      if (!window.F.started) window.F.career("keraunos");
      window.F.started = true;
      window.F.name = id;
      window.F.ready(window.F.shots[id]);
    }, c.id);
    if (at) {
      for (const [k, f] of at.entries()) {
        const file = path.join(out, `${c.id}-${f}.jpg`);
        await L.into(["-vf", "vflip", "-frames:v", "1", "-q:v", "2", file], (url) => page.evaluate(([id, url, from, to]) => window.F.roll(id, url, { from, to: to + 1, subs: 8, every: 1e9, only: to }), [c.id, url, k ? at[k - 1] + 1 : 0, f]));
      }
      continue;
    }
    const every = sheet ? Math.floor(c.frames / 5) : 1;
    const file = path.join(out, `${c.id}.${sheet ? "jpg" : "mkv"}`);
    await rm(file, { force: true });
    const how = sheet
      ? ["-vf", "vflip,scale=640:-1:flags=area,tile=3x2", "-frames:v", "1", "-q:v", "3", file]
      : ["-vf", "vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv444p", "-colorspace", "bt709", "-color_range", "tv", "-c:v", "libx264", "-preset", "ultrafast", "-qp", "8", file];
    const n = await L.into(how, (url) => page.evaluate(([id, url, frames, subs, every]) => window.F.roll(id, url, { to: frames, subs, every }), [c.id, url, c.frames, subs, every]));
    const { marks, heard } = await page.evaluate((id) => ({ marks: { ...window.F.shots[id].marks, ...window.F.marks }, heard: window.F.heard }), c.id);
    takes[c.id] = { frames: c.frames, marks, heard };
    if (!sheet && n !== c.frames) throw new Error(`${n} frames, not ${c.frames}`);
    console.log(c.id.padEnd(10), `${c.frames} frames, ${((Date.now() - t0) / 1000).toFixed(1)} s`, JSON.stringify(marks));
  } catch (e) {
    failed++;
    console.log("FAILED", c.id, String(e.stack ?? e).slice(0, 700));
  }
}
if (!at) await writeFile(log, `${JSON.stringify(takes, null, 1)}\n`);
await L.close();
console.log("console errors:", L.errors);
process.exitCode = failed || L.errors.length ? 1 : 0;

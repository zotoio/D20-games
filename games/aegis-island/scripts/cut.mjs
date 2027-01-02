import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Joins the shots that scripts/film.mjs took into videos/gameplay-trailer.mp4. The sound is the game's own: everything it
 * asked for while a shot was filmed is played again into one recording, so its score runs on across the cuts.
 * Usage: node scripts/cut.mjs [shot,shot]      FFMPEG names an ffmpeg that is not on the path
 */
const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(root, "artifacts/tmp/film");
const mp4 = path.join(root, "videos/gameplay-trailer.mp4");
/** The most the file may weigh, in bytes. GitHub warns about anything over 50 MB. */
const LIMIT = 47e6;

const num = z.number();
const place = z.strictObject({ x: num, y: num, z: num });
const engine = z.strictObject({ ...place.shape, kind: z.string(), rpm: num, load: num, boost: z.boolean(), slip: num, mine: z.boolean() });
const scene = z.strictObject({ biome: z.string(), under: num, submerged: num, night: num, heat: num, alert: num, sea: num, seaPan: num.optional(), seaOcclusion: num.optional(), lava: num, won: z.boolean(), low: z.boolean(), rain: num, wind: num, engine: engine.nullable() });
const f = num.int().nonnegative();
/** What scripts/film.mjs leaves beside a shot's pictures: how it was taken, and the calls the game made to its audio. */
const Shot = z.strictObject({
  fps: num.int().positive(),
  every: num.int().positive(),
  frames: num.int().positive(),
  heard: z.array(z.discriminatedUnion("name", [
    z.strictObject({ f, name: z.literal("play"), args: z.tuple([z.string(), place.nullable()], num) }),
    z.strictObject({ f, name: z.literal("listener"), args: z.tuple([place, num]) }),
    z.strictObject({ f, name: z.literal("update"), args: z.tuple([num, scene]) })
  ]))
});
const read = async (schema, ...file) => schema.parse(JSON.parse(await readFile(path.join(tmp, ...file), "utf8")));

const { shots } = await read(z.strictObject({ shots: z.array(z.string().regex(/^[a-z]+$/)).min(1) }), "film.json");
const only = process.argv[2]?.split(",");
const names = shots.filter((s) => !only || only.includes(s));
if (!names.length) throw new Error(`no such shot; there are ${shots.join(", ")}`);
const takes = await Promise.all(names.map((s) => read(Shot, s, "sounds.json")));
const [{ fps, every }] = takes;
const odd = names.filter((_, i) => takes[i].fps !== fps || takes[i].every !== every);
if (odd.length) throw new Error(`draft and full takes do not join: film ${odd.join(", ")} again the way ${names[0]} was`);

const heard = [];
let frames = 0;
for (const shot of takes) {
  for (const e of shot.heard) heard.push({ ...e, f: e.f + frames });
  frames += shot.frames;
}
const seconds = frames / fps;

const server = await serve(5194);
const browser = await launch();
const { page } = await open(browser, `${server.base}/?qa=1`, { width: 320, height: 180 });
await waitScreen(page, "title");
const pcm = await page.evaluate(replay, { heard, frames, fps });
await browser.close();
server.stop();
const wav = path.join(tmp, "sound.f32");
await writeFile(wav, Buffer.from(pcm, "base64"));

/** Gives a second copy of the game's audio a clock that waits at every frame of the film. Runs in the page. */
async function replay({ heard, frames, fps }) {
  const RATE = 48_000;
  const ctx = new OfflineAudioContext(2, Math.ceil((frames / fps) * RATE), RATE);
  Object.defineProperty(ctx, "state", { get: () => "running" });
  window.AudioContext = new Proxy(AudioContext, { construct: () => ctx });
  const audio = new window.__GAME_TEST_HOOKS__.app.audio.constructor();
  audio.start();
  let next = 0;
  const wait = (f) => {
    if (f >= frames) return;
    ctx.suspend(f / fps).then(() => {
      for (; next < heard.length && heard[next].f <= f; next++) audio[heard[next].name](...heard[next].args);
      wait(f + 1);
      OfflineAudioContext.prototype.resume.call(ctx);
    });
  };
  wait(0);
  const done = await ctx.startRendering();
  const [l, r] = [done.getChannelData(0), done.getChannelData(1)];
  const both = new Float32Array(l.length * 2);
  for (let i = 0; i < l.length; i++) {
    both[i * 2] = l[i];
    both[i * 2 + 1] = r[i];
  }
  const url = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(new Blob([both]));
  });
  return url.slice(url.indexOf(",") + 1);
}

await mkdir(path.dirname(mp4), { recursive: true });
const inputs = names.flatMap((s) => ["-framerate", String(fps / every), "-i", path.join(tmp, s, "%05d.jpg")]);
const n = names.length;
const picture = `${names.map((_, i) => `[${i}:v]`).join("")}concat=n=${n}:v=1,fade=in:st=0:d=0.8,fade=out:st=${seconds - 1.2}:d=1.2,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p[v]`;
const sound = `[${n}:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,afade=in:d=0.6,afade=out:st=${seconds - 1.8}:d=1.8[a]`;
const colour = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
// Two passes spend a fixed size where it is needed: foliage and fire take several times what the sky does.
const rate = Math.round((LIMIT * 8) / seconds / 1000 - 160);
const x264 = ["-c:v", "libx264", "-preset", "slow", "-b:v", `${rate}k`, "-maxrate", `${rate * 2}k`, "-bufsize", `${rate * 4}k`, "-profile:v", "high", "-g", "120", "-passlogfile:v", path.join(tmp, "x264")];
const run = async (...args) => {
  const [code] = await once(spawn(process.env.FFMPEG ?? "ffmpeg", ["-y", "-loglevel", "error", ...inputs, ...args], { stdio: "inherit" }), "close");
  if (code) throw new Error(`ffmpeg stopped with ${code}`);
};
await run("-filter_complex", picture, "-map", "[v]", ...x264, "-pass:v", "1", "-f", "null", "-");
await run("-f", "f32le", "-ar", "48000", "-ac", "2", "-i", wav, "-filter_complex", `${picture};${sound}`, "-map", "[v]", "-map", "[a]", ...colour, ...x264, "-pass:v", "2", "-c:a", "aac", "-b:a", "160k", "-t", String(seconds), "-movflags", "+faststart", mp4);
console.log(`${seconds.toFixed(1)} s, ${((await stat(mp4)).size / 1e6).toFixed(1)} MB`, mp4);

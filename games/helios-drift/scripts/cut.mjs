import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { LOOPS, renderLoop } from "../src/audio/loops.ts";
import { SOUNDS } from "../src/audio/sounds.ts";
import { beside, FFMPEG, frames, H as SH, halve, heading, small, W as SW } from "./motion.mjs";
import { BAR, BARS, BEAT, BPM, compose, FPS, grid, lay, limit, peak, wav } from "./music.mjs";

/**
 * Cuts the film from the clips that scripts/film.mjs took. Every swap is on a beat of scripts/music.mjs, and clips speed
 * up into a swap and slow down out of it so that the picture moves equally fast on both sides.
 * Usage: node scripts/cut.mjs [--plan | --encode]      --plan works out the cuts and stops there; --encode makes the two
 * copies again from the last picture and sound.
 * Writes artifacts/film/helios-drift.mp4 and .webm, cuts.json and cuts.txt.
 */
const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(root, "artifacts/tmp");
const dir = path.join(root, "artifacts/film");
const [W, H] = [1920, 1080];
const SIZE = W * H * 3;

/**
 * The cut. `bars` is how long a clip holds. `at` puts a frame of the clip on a beat of its shot: either something that
 * happens in it, by name, or a frame number. `skip` is how many frames at its start are no use. `push` is for menu pages,
 * where only the pointer moves: the point it closes in on, and how much closer it creeps in between. How hard it is pushed
 * at the swaps follows from the clips next to it. `hear` lists the game sounds let through, with a level.
 */
const SHOTS = [
  { clip: "title", bars: 2, at: [30, 0], skip: 24, push: { to: [0.5, 0.3], creep: 0.05 } },
  { clip: "fly", bars: 2, at: [50, 0] },
  { clip: "scan", bars: 2, at: ["open", 4], push: { to: [0.2, 0.32], creep: 0.1 }, hear: { chime: 0.7 } },
  { clip: "land", bars: 2, at: ["touchdown", 6], hear: { touchdown: 0.9 } },
  { clip: "walk", bars: 2, at: ["airlock", 1], hear: { airlock: 0.8, "step-deck": 0.3, "step-ice": 0.35 } },
  { clip: "mine", bars: 2, at: ["beam", 2], hear: { chip: 0.7, crumble: 0.6 } },
  { clip: "dock", bars: 1, at: [50, 0] },
  { clip: "market", bars: 1, at: ["sold", 2], push: { to: [0.55, 0.3], creep: 0.1 }, hear: { cash: 0.9 } },
  { clip: "mule", bars: 1, at: [50, 0], hear: { "step-deck": 0.25 } },
  { clip: "horizon", bars: 1, at: [50, 0], hear: { "step-deck": 0.25 } },
  { clip: "vanguard", bars: 1, at: [34, 0], hear: { "step-deck": 0.25 } },
  { clip: "plot", bars: 1, at: [50, 0], push: { to: [0.55, 0.45], creep: 0.1 } },
  { clip: "burn", bars: 2, at: [60, 0], skip: 26 },
  { clip: "cryo", bars: 1, at: ["sleep", 2], hear: { cryo: 0.7 } },
  { clip: "arrive", bars: 1, at: [50, 0] },
  { clip: "raid", bars: 1, at: [50, 0], hear: { "fire-cannon": 0.45, "fire-raider": 0.4, "shield-hit": 0.4 } },
  { clip: "guns", bars: 0.5, at: [50, 0], hear: { "fire-cannon": 0.45, "fire-raider": 0.4 } },
  { clip: "swing", bars: 0.5, at: [50, 0], hear: { "fire-cannon": 0.45, hit: 0.4 } },
  { clip: "kill", bars: 1, at: ["kill", 2], hear: { "fire-cannon": 0.45, hit: 0.4, explosion: 1 } },
  { clip: "verdance", bars: 1, at: [50, 0] },
  { clip: "cinder", bars: 1, at: [50, 0] },
  { clip: "carthage", bars: 1, at: [50, 0] },
  { clip: "giant", bars: 2, at: [50, 0] },
];
/** Sounds of the film itself, by beat: the torch as the crossing starts and the clamps as the ship docks. */
const EXTRA = [
  { name: "torch", clip: "burn", beat: 0, gain: 0.9 },
  { name: "clamp", clip: "dock", beat: 3.5, gain: 0.8 },
];
/** Steady sounds under a shot, as the game has them: [loop, level, from this mark, to this one]. */
const UNDER = { mine: ["laser", 0.6, "beam", "cut"] };

/** Speed is raised over the last beat before a swap and let go over the first beat after it. */
const RAMP = BEAT;
const EASE = Float64Array.from({ length: RAMP }, (_, i) => (1 - i / RAMP) ** 2);
const AREA = EASE.reduce((a, b) => a + b, 0);
/** The most frames that may be folded into one. */
const FASTEST = 7;
/** How much faster than the livelier side both sides should be going at the swap. */
const LIFT = 1.9;
/** The most a menu page is asked to move at a swap, in pixels a frame. Any faster and it would be pushed out of reading. */
const MENU = 15;

const clips = JSON.parse(await readFile(path.join(tmp, "clips.json"), "utf8"));
await mkdir(dir, { recursive: true });

const files = (name) => path.join(tmp, "frames", name, "%05d.jpg");

// ---- The plan -------------------------------------------------------------

let bar = 0;
const shots = [];
for (const s of SHOTS) {
  const clip = clips[s.clip];
  if (!clip) throw new Error(`${s.clip} has not been filmed`);
  const from = bar * BAR;
  const length = s.bars * BAR;
  bar += s.bars;
  const [what, beat] = s.at;
  const frame = typeof what === "number" ? what : clip.marks[what];
  if (frame === undefined) throw new Error(`${s.clip} has no ${what}`);
  // Source frame shown at the start of the shot if nothing were sped up. A frame on beat 0 is where the ramp in lands.
  const base = frame - beat * BEAT;
  shots.push({ ...s, from, length, base, count: clip.to, in: 0, out: 0, pushIn: 0, pushOut: 0 });
}
if (bar !== BARS) throw new Error(`the cut is ${bar} bars and the music ${BARS}`);

const rate = (extra) => 1 + extra / AREA;
/** How far a push of 1 moves the picture on average, by the point it closes in on. */
const reach = (to) => {
  let sum = 0;
  for (let y = 0.05; y < 1; y += 0.1) for (let x = 0.05; x < 1; x += 0.1) sum += Math.hypot((x - to[0]) * W, (y - to[1]) * H);
  return sum / 100;
};
/** Source position at the start of every output frame of a shot, and one past the end. */
const positions = (s) => {
  const pos = [s.base - s.in];
  for (let n = 0; n < s.length; n++) {
    const left = s.length - 1 - n;
    pos.push(pos[n] + 1 + (n < RAMP ? (s.in * EASE[n]) / AREA : 0) + (left < RAMP ? (s.out * EASE[left]) / AREA : 0));
  }
  // Where nothing is sped up a frame of the film is exactly one frame of the clip.
  return pos.map((p) => (Math.abs(p - Math.round(p)) < 1e-6 ? Math.round(p) : p));
};
/** How far in a menu page is pushed at the start of each frame of its shot: quick at the swaps, and never quite at rest. */
const depths = (s) => {
  if (!s.push) return null;
  const far = reach(s.push.to);
  const z = [1];
  for (let n = 0; n < s.length; n++) {
    const left = s.length - 1 - n;
    z.push(z[n] * (1 + s.push.creep / s.length + (n < RAMP ? (s.pushIn * EASE[n]) / far : 0) + (left < RAMP ? (s.pushOut * EASE[left]) / far : 0)));
  }
  return z;
};

/** Five frames of the film beside a swap, small and grey, made the way the film itself is. */
const preview = (s, pics, first, side) => {
  const pos = positions(s);
  const z = depths(s);
  const out = [];
  for (let n = side === "in" ? 0 : s.length - 5, k = 0; k < 5; k++, n++) {
    const [a, b] = [pos[n], pos[n + 1]];
    const sum = new Float32Array(SW * SH);
    for (let f = Math.floor(a); f < b - 1e-6; f++) {
      const share = (Math.min(b, f + 1) - Math.max(a, f)) / (b - a);
      const pic = pics[Math.min(pics.length - 1, f - first)].full;
      for (let i = 0; i < sum.length; i++) sum[i] += pic[i] * share;
    }
    let full = Uint8Array.from(sum);
    if (z) {
      const sx = 2 / (z[n] + z[n + 1]);
      const [x0, y0] = [s.push.to[0] * SW * (1 - sx), s.push.to[1] * SH * (1 - sx)];
      const near = new Uint8Array(SW * SH);
      for (let y = 0; y < SH; y++)
        for (let x = 0; x < SW; x++) {
          const [u, v] = [Math.min(SW - 1.01, x0 + x * sx), Math.min(SH - 1.01, y0 + y * sx)];
          const [c, r] = [Math.floor(u), Math.floor(v)];
          const p = r * SW + c;
          near[y * SW + x] = (full[p] * (1 + c - u) + full[p + 1] * (u - c)) * (1 + r - v) + (full[p + SW] * (1 + c - u) + full[p + SW + 1] * (u - c)) * (v - r);
        }
      full = near;
    }
    out.push({ full, half: halve(full) });
  }
  return beside(out);
};
/** Every way a shot could leave or enter a swap, with the movement measured for each. Pages are pushed, clips are sped up. */
async function ways(s, side) {
  const first = Math.max(0, side === "in" ? 0 : s.base + s.length - 10);
  const last = Math.min(s.count, side === "in" ? s.base + 10 : s.count);
  const pics = await small(["-start_number", String(first), "-i", files(s.clip), "-frames:v", String(last - first)]);
  const list = [];
  const least = s.skip ?? 0;
  for (let k = 0; k <= (s.push ? 24 : (FASTEST - 1) * AREA); k += s.push ? 1 : 2) {
    if (!s.push && (side === "in" ? s.base - k < least : s.base + s.length + k > s.count)) break;
    const [i, o] = s.push ? ["pushIn", "pushOut"] : ["in", "out"];
    list.push({ k, f: preview({ ...s, [side === "in" ? i : o]: k }, pics, first, side) });
  }
  return list;
}
for (let i = 0; i + 1 < shots.length; i++) {
  const [a, b] = [shots[i], shots[i + 1]];
  const [la, lb] = [await ways(a, "out"), await ways(b, "in")];
  if (!la.length || !lb.length) throw new Error(`no room for the cut ${a.clip} to ${b.clip}`);
  const calm = Math.max(a.push ? 0 : la[0].f.speed, b.push ? 0 : lb[0].f.speed);
  const want = Math.min(a.push || b.push ? MENU : 40, LIFT * calm);
  let best = null;
  for (const x of la)
    for (const y of lb) {
      const [ha, hb] = [heading(x.f), heading(y.f)];
      const same = ha[0] * hb[0] + ha[1] * hb[1] + ha[2] * hb[2];
      const cost = 12 * Math.max(0, Math.abs(Math.log((x.f.speed + 0.05) / (y.f.speed + 0.05))) - 0.04) + 0.6 * Math.abs(Math.log((Math.sqrt(x.f.speed * y.f.speed) + 0.05) / (want + 0.05))) + 0.25 * (1 - same) + 0.003 * (x.k + y.k);
      if (!best || cost < best.cost) best = { cost, x, y, same, ha, hb };
    }
  a[a.push ? "pushOut" : "out"] = best.x.k;
  b[b.push ? "pushIn" : "in"] = best.y.k;
  b.join = { before: best.x.f.speed, after: best.y.f.speed, same: best.same, ha: best.ha, hb: best.hb };
}
for (const s of shots) {
  s.pos = positions(s);
  if (s.pos[0] < 0 || Math.ceil(s.pos.at(-1)) > s.count) throw new Error(`${s.clip} runs out: ${s.pos[0]} to ${s.pos.at(-1)} of ${s.count}`);
}

const pad = (v, n) => String(v).padStart(n);
const table = [["cut", "clip", "bar", "beat", "frame", "seconds", "source", "in x", "out x", "px/f before", "after", "same way", "slide and push before", "after"]];
shots.forEach((s, i) => {
  table.push([i, s.clip, s.from / BAR, s.from / BEAT, s.from, (s.from / FPS).toFixed(3), `${s.pos[0]}-${s.pos.at(-1)}/${s.count}`, rate(s.in).toFixed(2), rate(s.out).toFixed(2), s.join?.before.toFixed(1) ?? "", s.join?.after.toFixed(1) ?? "", s.join?.same.toFixed(2) ?? "", ...(s.join ? [s.join.ha, s.join.hb].map((v) => v.map((x) => x.toFixed(1)).join(" ")) : ["", ""])]);
});
const widths = table[0].map((_, c) => Math.max(...table.map((r) => String(r[c]).length)));
const text = `${BPM} BPM, ${FPS} fps: a beat is ${BEAT} frames, a bar ${BAR}. ${BARS} bars, ${(BARS * BAR) / FPS} s.\nSpeeds are measured on previews, in pixels of the 1920-wide picture per frame of the film.\n\n${table.map((r) => r.map((v, c) => pad(v, widths[c])).join("  ")).join("\n")}\n`;
console.log(text);
await writeFile(path.join(dir, "cuts.txt"), text);
await writeFile(path.join(dir, "cuts.json"), `${JSON.stringify({ bpm: BPM, fps: FPS, beatFrames: BEAT, barFrames: BAR, frames: BARS * BAR, cuts: shots.map((s) => ({ clip: s.clip, frame: s.from, beat: s.from / BEAT, length: s.length, source: [s.pos[0], s.pos.at(-1)], speedIn: +rate(s.in).toFixed(3), speedOut: +rate(s.out).toFixed(3) })), beats: grid() }, null, 1)}\n`);
if (process.argv.includes("--plan")) process.exit();

const master = path.join(tmp, "master.mkv");
if (!process.argv.includes("--encode")) await render();

async function render() {
// ---- Sound ----------------------------------------------------------------

const { out } = compose();
for (const s of shots) {
  const heard = clips[s.clip].sounds.filter((e) => s.hear?.[e.name] && e.f >= s.pos[0] && e.f < s.pos.at(-1));
  for (const e of heard) {
    const n = s.pos.findIndex((p) => p > e.f) - 1;
    const [recipe, takes, loudness] = SOUNDS[e.name];
    lay(out, recipe(1 + (e.f % takes)), 32_000, (s.from + n) / FPS, loudness * e.gain * s.hear[e.name], 0);
  }
}
for (const e of EXTRA) {
  const s = shots.find((x) => x.clip === e.clip);
  const [recipe, , loudness] = SOUNDS[e.name];
  lay(out, recipe(1), 32_000, (s.from + e.beat * BEAT) / FPS, loudness * e.gain);
}
for (const [name, [loop, level, from, to]] of Object.entries(UNDER)) {
  const s = shots.find((x) => x.clip === name);
  const when = (mark) => s.from + s.pos.findIndex((p) => p > clips[name].marks[mark]) - 1;
  const one = renderLoop(loop);
  const n = Math.round(((when(to) - when(from)) / FPS) * 32_000);
  const bed = Float32Array.from({ length: n }, (_, i) => one[i % one.length] * Math.min(1, i / 1600, (n - i) / 3200));
  lay(out, bed, 32_000, when(from) / FPS, LOOPS[loop].gain * level);
}
limit(out, 10 ** (-1.5 / 20));
console.log(`sound peaks at ${(20 * Math.log10(peak(out))).toFixed(2)} dBFS`);
await writeFile(path.join(tmp, "film.wav"), wav(out));

// ---- Picture --------------------------------------------------------------

/** Frames are added up as light, not as the numbers in the file, or bright things would dim when they blur. */
const LIGHT = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2 * 4095);
const BACK = Uint8Array.from({ length: 4096 }, (_, v) => Math.round((v / 4095) ** (1 / 2.2) * 255));
const sum = new Float32Array(SIZE);

/** Adds a picture seen through a push to the sum. */
function addPushed(pic, z, to, weight) {
  const sx = 1 / z;
  const x0 = to[0] * W * (1 - sx);
  const y0 = to[1] * H * (1 - sx);
  for (let y = 0; y < H; y++) {
    const v = Math.min(H - 1.001, y0 + y * sx);
    const r = Math.floor(v);
    const fy = v - r;
    for (let x = 0; x < W; x++) {
      const u = Math.min(W - 1.001, x0 + x * sx);
      const c = Math.floor(u);
      const fx = u - c;
      const p = (r * W + c) * 3;
      const o = (y * W + x) * 3;
      const [a, b, d, e] = [(1 - fx) * (1 - fy) * weight, fx * (1 - fy) * weight, (1 - fx) * fy * weight, fx * fy * weight];
      for (let k = 0; k < 3; k++) sum[o + k] += LIGHT[pic[p + k]] * a + LIGHT[pic[p + 3 + k]] * b + LIGHT[pic[p + W * 3 + k]] * d + LIGHT[pic[p + W * 3 + 3 + k]] * e;
    }
  }
}
function addPlain(pic, weight) {
  const at = LIGHT.map((v) => v * weight);
  for (let i = 0; i < SIZE; i++) sum[i] += at[pic[i]];
}

const enc = spawn(FFMPEG, ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-c:v", "libx264rgb", "-preset", "ultrafast", "-qp", "0", master], { stdio: ["pipe", "inherit", "inherit"] });
const write = async (pic) => {
  if (!enc.stdin.write(pic)) await once(enc.stdin, "drain");
};
const t0 = Date.now();
for (const s of shots) {
  const first = Math.floor(s.pos[0]);
  const src = frames(["-start_number", String(first), "-i", files(s.clip), "-frames:v", String(Math.ceil(s.pos.at(-1)) - first), "-pix_fmt", "rgb24"], SIZE);
  const deep = depths(s);
  let held = null;
  let at = first - 1;
  const get = async (f) => {
    while (at < f) {
      held = (await src.next()).value;
      at++;
    }
    if (!held) throw new Error(`${s.clip} has no frame ${f}`);
    return held;
  };
  for (let n = 0; n < s.length; n++) {
    const [a, b] = [s.pos[n], s.pos[n + 1]];
    const [z0, z1] = s.push ? [deep[n], deep[n + 1]] : [1, 1];
    if (b - a === 1 && Number.isInteger(a) && z0 === 1 && z1 === 1) {
      await write(await get(a));
      continue;
    }
    sum.fill(0);
    for (let f = Math.floor(a); f < b - 1e-6; f++) {
      const [l, r] = [Math.max(a, f), Math.min(b, f + 1)];
      const share = (r - l) / (b - a);
      if (share < 1e-6) continue;
      const pic = await get(f);
      if (z0 === 1 && z1 === 1) {
        addPlain(pic, share);
        continue;
      }
      // The push goes on while the shutter is open.
      const [zl, zr] = [z0 + ((z1 - z0) * (l - a)) / (b - a), z0 + ((z1 - z0) * (r - a)) / (b - a)];
      const steps = Math.max(1, Math.min(6, Math.round((zr - zl) * 300)));
      for (let k = 0; k < steps; k++) addPushed(pic, zl + ((zr - zl) * (k + 0.5)) / steps, s.push.to, share / steps);
    }
    const pic = Buffer.allocUnsafe(SIZE);
    for (let i = 0; i < SIZE; i++) pic[i] = BACK[(sum[i] + 0.5) | 0];
    await write(pic);
  }
  console.log(s.clip, `${Math.round((Date.now() - t0) / 1000)} s`);
}
enc.stdin.end();
const [code] = await once(enc, "close");
if (code) throw new Error("the picture could not be written");
}

// ---- Two copies -----------------------------------------------------------

const run = async (args) => {
  const [c] = await once(spawn(FFMPEG, ["-y", "-loglevel", "error", ...args], { stdio: "inherit" }), "close");
  if (c) throw new Error(`ffmpeg stopped with ${c}`);
};
const inputs = ["-i", master, "-i", path.join(tmp, "film.wav"), "-map", "0:v", "-map", "1:a"];
const colour = ["-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
const mp4 = path.join(dir, "helios-drift.mp4");
const webm = path.join(dir, "helios-drift.webm");
await run([...inputs, ...colour, "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-maxrate", "6M", "-bufsize", "9M", "-profile:v", "high", "-g", "120", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", mp4]);
console.log("mp4", ((await stat(mp4)).size / 1e6).toFixed(1), "MB");
const vp9 = [...colour, "-c:v", "libvpx-vp9", "-b:v", "5M", "-maxrate", "8M", "-row-mt", "1", "-tile-columns", "2", "-threads", "16", "-g", "240", "-passlogfile:v", path.join(tmp, "vp9")];
await run([...inputs, ...vp9, "-cpu-used", "4", "-pass:v", "1", "-an", "-f", "null", "-"].filter((a, i, l) => !(a === "-map" && l[i + 1] === "1:a") && !(a === "1:a")));
await run([...inputs, ...vp9, "-cpu-used", "2", "-pass:v", "2", "-c:a", "libopus", "-b:a", "160k", webm]);
console.log("webm", ((await stat(webm)).size / 1e6).toFixed(1), "MB");

import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { beside, changes, FFMPEG, frames, heading, small, stills } from "./motion.mjs";

/**
 * Checks a finished film against its music. Cuts are found in the picture and note starts in the sound, both from the
 * file alone; only then are they set beside the beat grid and the cut list.
 * Usage: node scripts/sync.mjs [file]      Writes sync.txt and the contact sheets beside the film.
 */
const dir = path.resolve(import.meta.dirname, "../artifacts/film");
const file = process.argv[2] ?? path.join(dir, "helios-drift.mp4");
const plan = JSON.parse(await readFile(path.join(dir, "cuts.json"), "utf8"));
const { fps, beatFrames } = plan;
const kind = path.extname(file).slice(1);

// ---- Cuts, from the picture -----------------------------------------------

const pics = await small(["-i", file]);
/**
 * How badly a frame can be explained by the one before it: what is left over after every block has been moved to where it
 * fits best. Fast movement leaves little, another scene leaves a lot.
 */
const W = 240;
const H = 135;
const left = (a, b) => {
  let sum = 0;
  let n = 0;
  for (let y = 0; y + 16 <= H; y += 16)
    for (let x = 0; x + 16 <= W; x += 16) {
      let best = 1e9;
      for (let dy = -10; dy <= 10; dy += 2)
        for (let dx = -14; dx <= 14; dx += 2) {
          if (x + dx < 0 || y + dy < 0 || x + dx + 16 > W || y + dy + 16 > H) continue;
          let s = 0;
          for (let j = 0; j < 16 && s < best; j += 2) for (let i = 0; i < 16; i += 2) s += Math.abs(a.half[(y + j) * W + x + i] - b.half[(y + j + dy) * W + x + dx + i]);
          if (s < best) best = s;
        }
      sum += best / 64;
      n++;
    }
  return sum / n;
};
const jump = pics.map((p, i) => (i ? left(pics[i - 1], p) : 0));
const cuts = [];
for (let i = 1; i < jump.length; i++) {
  const near = [];
  for (let k = Math.max(1, i - 8); k <= Math.min(jump.length - 1, i + 8); k++) if (k !== i) near.push(jump[k]);
  const usual = near.sort((a, b) => a - b)[near.length >> 1];
  const next = near.at(-1);
  if (jump[i] > 2.2 && jump[i] > usual * 2.4 && jump[i] > next * 1.25) cuts.push(i);
}

// ---- Note starts, from the sound ------------------------------------------

const RATE = 48_000;
const raw = spawnSync(FFMPEG, ["-loglevel", "error", "-i", file, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { maxBuffer: 1 << 28 }).stdout;
const sound = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
/** Loudness in three bands every millisecond, each as a short running level. */
const HOP = 48;
const bands = [[30, 180], [400, 1800], [2500, 9000]].map(([low, high]) => {
  const [a, b] = [1 - Math.exp((-2 * Math.PI * high) / RATE), 1 - Math.exp((-2 * Math.PI * low) / RATE)];
  let [p, q, r, s] = [0, 0, 0, 0];
  const out = new Float32Array(Math.floor(sound.length / HOP));
  for (let i = 0; i < out.length * HOP; i++) {
    p += (sound[i] - p) * a;
    q += (p - q) * a;
    r += (q - r) * b;
    s += (q - r - s) * b;
    const x = q - r - s;
    out[Math.floor(i / HOP)] += x * x;
  }
  return out.map((x) => Math.sqrt(x / HOP));
});
const starts = [];
{
  const rise = new Float32Array(bands[0].length);
  for (const b of bands) {
    const span = b === bands[0] ? 14 : 6;
    for (let i = span * 2; i + span < b.length; i++) {
      let was = 0;
      let is = 0;
      for (let k = 0; k < span; k++) {
        was = Math.max(was, b[i - 1 - k]);
        is = Math.max(is, b[i + k]);
      }
      // A step up counts by its size and by how far it stands above what was sounding.
      rise[i] = Math.max(rise[i], is - was > 0.006 ? Math.log(is / (was + 0.004)) : 0);
    }
  }
  for (let i = 70; i < rise.length - 70; i++) {
    // Only clear strikes: half as loud again as what was sounding, and the strongest within 70 ms either way.
    if (rise[i] < 0.42) continue;
    let top = true;
    for (let k = -70; k <= 70; k++) if (rise[i + k] > rise[i] || (k < 0 && rise[i + k] === rise[i])) top = false;
    if (!top) continue;
    // The top of the curve is where the window sits wholly after the start.
    starts.push({ t: (i * HOP) / RATE, size: rise[i] });
  }
}
// A sound that starts with the file has nothing before it to rise from.
if (bands[1].slice(0, 40).some((x) => x > 0.004)) starts.unshift({ t: 0, size: 9 });

// ---- Speed on both sides --------------------------------------------------

const planned = plan.cuts.slice(1);
const rows = cuts.map((f) => {
  const t = f / fps;
  const beat = Math.round(f / beatFrames);
  const note = starts.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
  const [a, b] = [beside(pics.slice(f - 5, f)), beside(pics.slice(f, f + 5))];
  const [ha, hb] = [heading(a), heading(b)];
  const i = planned.findIndex((c) => Math.abs(c.frame - f) < 5);
  return { f, t, beat, off: (t - (beat * beatFrames) / fps) * 1000, note: note.t, noteOff: (t - note.t) * 1000, a: a.speed, b: b.speed, ratio: Math.max(a.speed, b.speed) / Math.max(0.01, Math.min(a.speed, b.speed)), same: ha[0] * hb[0] + ha[1] * hb[1] + ha[2] * hb[2], name: i < 0 ? "(within a clip)" : `${plan.cuts[i].clip} > ${planned[i].clip}` };
});
const missed = planned.filter((c) => !cuts.some((f) => Math.abs(f - c.frame) < 12));

const table = [["cut", "frame", "time s", "beat", "bar.beat", "off ms", "note s", "off ms", "px/f before", "after", "ratio", "direction", "verdict"]];
for (const r of rows.filter((x) => !x.name.startsWith("("))) {
  const faults = [Math.abs(r.off) > 17 && "off the beat", Math.abs(r.noteOff) > 17 && "off the note", r.ratio > 1.25 && "speeds differ", r.name.startsWith("(") && "not a swap"].filter(Boolean);
  table.push([r.name, r.f, r.t.toFixed(3), r.beat, `${Math.floor(r.beat / 4) + 1}.${(r.beat % 4) + 1}`, r.off.toFixed(1), r.note.toFixed(3), r.noteOff.toFixed(1), r.a.toFixed(1), r.b.toFixed(1), r.ratio.toFixed(2), r.same.toFixed(2), faults.join(", ") || "ok"]);
}
const wide = table[0].map((_, c) => Math.max(...table.map((r) => String(r[c]).length)));
const still = stills(await changes(["-i", file]));
// The sound is read twice: as one channel for the notes, and as it is for the peak.
const both = spawnSync(FFMPEG, ["-loglevel", "error", "-i", file, "-f", "f32le", "-"], { maxBuffer: 1 << 28 }).stdout;
let top = 0;
for (let i = 0; i + 4 <= both.length; i += 4) top = Math.max(top, Math.abs(both.readFloatLE(i)));
/** How often a moment picked blindly would be within a frame of a note: what the note column would show by luck. */
const luck = starts.length * 2 * 0.017 / (pics.length / fps);
const text = [
  `${path.basename(file)}: ${pics.length} frames, ${(pics.length / fps).toFixed(3)} s; ${cuts.length} cuts found, ${planned.length} planned${missed.length ? `, NOT FOUND: ${missed.map((c) => `${c.clip}@${c.frame}`).join(" ")}` : ""}; ${starts.length} clear note starts found (a blind guess would be within 17 ms of one ${Math.round(luck * 100)}% of the time); sound peaks at ${(20 * Math.log10(top)).toFixed(2)} dBFS`,
  `Stretches over half a second with under 0.05% of pixels changing: ${still.length ? JSON.stringify(still) : "none"}`,
  "Speed is the mean movement on screen, in pixels of the 1920-wide picture per frame, over the five frames on each side. Direction is 1 when the picture goes on the same way and -1 when it turns round.",
  "",
  ...table.map((r) => r.map((v, c) => (c ? String(v).padStart(wide[c]) : String(v).padEnd(wide[c]))).join("  ")),
  "",
  `Sudden changes inside clips (a page opening, gunfire, the explosion, a visor coming down): frames ${rows.filter((x) => x.name.startsWith("(")).map((x) => x.f).join(" ") || "none"}`,
  "",
].join("\n");
console.log(text);
await writeFile(path.join(dir, `sync-${kind}.txt`), text);

// ---- Sheets ---------------------------------------------------------------

if (kind === "mp4") {
  await mkdir(dir, { recursive: true });
  const pick = async (list, wide, across, name) => {
    const high = Math.round((wide * 9) / 16);
    const size = wide * high * 3;
    const want = new Map(list.map((f, i) => [f, i]));
    const sheet = Buffer.alloc(size * across * Math.ceil(list.length / across));
    let n = 0;
    for await (const pic of frames(["-i", file, "-vf", `scale=${wide}:${high}:flags=area`, "-pix_fmt", "rgb24"], size)) {
      const i = want.get(n++);
      if (i === undefined) continue;
      const at = Math.floor(i / across) * across * size + (i % across) * wide * 3;
      for (let y = 0; y < high; y++) pic.copy(sheet, at + y * across * wide * 3, y * wide * 3, (y + 1) * wide * 3);
    }
    spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${wide * across}x${high * Math.ceil(list.length / across)}`, "-i", "-", "-q:v", "3", path.join(dir, name)], { input: sheet });
  };
  // Three frames before each cut and three after, a row to a cut, six cuts to a sheet.
  for (let i = 0; i < planned.length; i += 6) await pick(planned.slice(i, i + 6).flatMap((c) => [-9, -5, -1, 0, 4, 8].map((d) => c.frame + d)), 320, 6, `sheet-cuts-${i / 6 + 1}.jpg`);
  await pick(plan.cuts.flatMap((c) => [0.2, 0.5, 0.8].map((k) => c.frame + Math.round(c.length * k))), 320, 6, "sheet-clips.jpg");
}
process.exitCode = missed.length || rows.some((r) => !r.name.startsWith("(") && (Math.abs(r.off) > 17 || Math.abs(r.noteOff) > 17)) ? 1 : 0;

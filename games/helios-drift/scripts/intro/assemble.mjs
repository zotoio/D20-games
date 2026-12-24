import { spawnSync } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { CUES, CUTS } from "../../src/content/intro.ts";
import { FFMPEG, ffmpeg, tmp } from "./lot.mjs";

/**
 * Joins the filmed shots into one silent picture: 30 frames a second, every second frame of the 60 that were filmed. Each
 * of those was open for a sixtieth of a second, which is the half-turn shutter of a film camera.
 *
 *   node scripts/intro/assemble.mjs           picture.mp4 and picture-sheet.jpg in artifacts/tmp/intro, and cues.json here
 *   node scripts/intro/assemble.mjs --rough   the same as rough.mp4 at 960x540, from film.mjs --rough
 */
const rough = process.argv.includes("--rough");
const from = path.join(tmp, rough ? "rough" : "shots");
const out = tmp;
const name = rough ? "rough" : "picture";
await mkdir(out, { recursive: true });

const probe = FFMPEG.replace(/ffmpeg$/, "ffprobe");
const count = (file) => {
  const r = spawnSync(probe, ["-v", "error", "-count_packets", "-select_streams", "v", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", file], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  return Number.parseInt(r.stdout, 10);
};
for (const c of CUTS) {
  const n = count(path.join(from, `${c.id}.mkv`));
  if (n !== c.frames) throw new Error(`${c.id} has ${n} frames, and the cue sheet wants ${c.frames}`);
}

const list = path.join(from, "list.txt");
await writeFile(list, CUTS.map((c) => `file '${c.id}.mkv'\nduration ${(c.frames / 60).toFixed(6)}\n`).join(""));
const film = path.join(out, `${name}.mp4`);
const frames = CUES.black / 2;
const size = rough ? ",scale=960:540:flags=area" : "";
const join = (crf) => ffmpeg(
  "-f", "concat", "-safe", "0", "-i", list,
  // Numbered by hand, so that no rounding of times can drop or double a frame.
  "-vf", `setpts=N/60/TB,select='not(mod(n,2))',setpts=N/30/TB${size},format=yuv420p`,
  "-r", "30", "-frames:v", String(frames), "-an",
  "-c:v", "libx264", "-preset", rough ? "medium" : "slower", "-crf", String(crf), "-tune", "film",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", film,
);
// As good as it can be in a file the repository takes: under 100 MB.
let crf = Number(process.argv.find((a) => a.startsWith("--crf="))?.slice(6) ?? (rough ? 20 : 14));
for (;;) {
  await join(crf);
  const mb = (await stat(film)).size / 1e6;
  console.log(`CRF ${crf}: ${mb.toFixed(1)} MB`);
  if (mb < 100) break;
  // Six steps halve the size. Stop short of the guess, so as not to give away more than the file needs.
  crf += Math.max(0.5, Math.floor(Math.log2(mb / 100) * 6 * 2 * 0.8) / 2);
}
const n = count(film);
if (n !== frames) throw new Error(`the film has ${n} frames, not ${frames}`);

// Three frames of every shot: just after the cut, the middle, and just before the next.
const picks = CUTS.flatMap((c) => [c.at / 2 + 1, Math.floor((c.at + c.frames / 2) / 2), (c.at + c.frames) / 2 - 2]);
// ffmpeg gives up on a long sum, but not on a sum of sums.
const any = (list) => (list.length === 1 ? `eq(n,${list[0]})` : `(${any(list.slice(0, list.length >> 1))}+${any(list.slice(list.length >> 1))})`);
const label = (c, i) => `drawtext=font=Sans:fontsize=17:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4:x=${(i % 3) * 3 * 428 + 8}:y=${Math.floor(i / 3) * 242 + 8}:text='${i + 1} ${c.id}  ${c.at}'`;
await ffmpeg("-i", film, "-vf", [`select='${any(picks)}'`, "scale=426:240:flags=area", `tile=9x${Math.ceil(CUTS.length / 3)}:padding=2`, ...CUTS.map(label)].join(","), "-fps_mode", "passthrough", "-frames:v", "1", "-q:v", "3", path.join(out, `${name}-sheet.jpg`));

// What a sound can be put on, counted in sixtieths from the first frame of the film.
const takes = JSON.parse(await readFile(path.join(tmp, "takes.json"), "utf8"));
const cues = CUTS.flatMap((c) => Object.entries(takes[c.id].marks).map(([cue, f]) => ({ cue, shot: c.id, frame: c.at + f, seconds: +((c.at + f) / 60).toFixed(3) }))).sort((a, b) => a.frame - b.frame);
const steps = CUTS.flatMap((c) => takes[c.id].heard.filter((s) => s.name.startsWith("step-")).map((s) => ({ frame: c.at + s.frame, shot: c.id, on: s.name.slice(5) })));
await writeFile(rough ? path.join(out, "rough-cues.json") : path.join(import.meta.dirname, "cues.json"), `${JSON.stringify({ fps: 60, frames: CUES.black, cues, steps }, null, 1)}\n`);
console.log(`${name}.mp4: ${n} frames, ${cues.length} cues, ${steps.length} footsteps`);

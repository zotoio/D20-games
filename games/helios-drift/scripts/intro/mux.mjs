/**
 * Joins the picture, the track and the ending. `node scripts/intro/mux.mjs [game|watch]`
 *
 * game   src/media/intro.webm: the picture, then black under the rest of the track. The game draws what follows itself.
 * watch  artifacts/film/helios-drift-intro.mp4: the same with the title, the eyes and the menu filmed by `ending.mjs`.
 *
 * It reads artifacts/tmp/intro/picture.mp4, which `film.mjs` leaves there, and artifacts/tmp/intro.wav from `score.mjs`.
 */
import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { CUES, FPS, seconds } from "../../src/content/intro.ts";
import { RATE, root, TAIL, tmp } from "./plan.mjs";

const picture = path.join(tmp, "picture.mp4");
const track = path.join(root, "artifacts/tmp/intro.wav");
const length = seconds(CUES.end + TAIL);
const frames = (CUES.black / FPS) * RATE;
const what = process.argv.slice(2);
const wants = (id) => !what.length || what.includes(id);

function ffmpeg(...args) {
  const { status } = spawnSync(process.env.FFMPEG ?? "ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit", cwd: tmp });
  if (status !== 0) throw new Error(`ffmpeg ended with ${status}`);
}

if (wants("game")) {
  const out = path.join(root, "src/media/intro.webm");
  await mkdir(path.dirname(out), { recursive: true });
  // The black must be true black, so the live title can take over from it without a step.
  const v = ["-i", picture, "-vf", `trim=end_frame=${frames},tpad=stop_mode=add:stop_duration=${length},trim=duration=${length},format=yuv420p`,
    "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "31", "-row-mt", "1", "-tile-columns", "2", "-g", String(RATE * 4), "-r", String(RATE)];
  ffmpeg(...v, "-an", "-pass", "1", "-cpu-used", "4", "-f", "null", "/dev/null");
  ffmpeg(...v, "-pass", "2", "-cpu-used", "2", "-an", "picture.webm");
  ffmpeg("-i", "picture.webm", "-i", track, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "libopus", "-b:a", "160k", "-t", String(length), out);
}
if (wants("watch")) {
  const out = path.join(root, "artifacts/film/helios-drift-intro.mp4");
  await mkdir(path.dirname(out), { recursive: true });
  ffmpeg("-i", picture, "-framerate", String(RATE), "-i", "ending/%04d.jpg", "-i", track, "-filter_complex",
    `[0]trim=end_frame=${frames},setsar=1,format=yuv420p[a];[1]scale=out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p[b];[a][b]concat=n=2:v=1,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709[v]`,
    "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "320k", "-movflags", "+faststart", out);
}

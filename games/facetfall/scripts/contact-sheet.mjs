// Build a contact sheet from docs/qa stills. Loopback files only.
import { existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const qa = path.join(root, "docs/qa");
const shots = [
  "desktop-title.png",
  "desktop-play.png",
  "desktop-low.png",
  "desktop-six.png",
  "desktop-dusk.png",
  "desktop-void.png",
  "desktop-help.png",
  "desktop-finale-win.png",
  "desktop-finale-loss.png",
  "phone-title.png",
  "phone-play.png",
  "phone-landscape.png",
].map((name) => path.join(qa, name));
const missing = shots.filter((file) => !existsSync(file));
if (missing.length) {
  console.error(`missing captures: ${missing.join(", ")}`);
  process.exit(1);
}
const ogsFfmpeg =
  "/home/andrewv/.local/share/ogs-local-gpu/venvs/trellis2/lib/python3.10/site-packages/imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v9.0.2";
const FFMPEG = process.env.FFMPEG ?? (existsSync(ogsFfmpeg) ? ogsFfmpeg : "ffmpeg");
const out = path.join(qa, "contact-sheet.png");
const args = ["-y"];
for (const file of shots) args.push("-i", file);
const scaled = shots.map((_, i) => `[${i}:v]scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2,setsar=1[v${i}]`).join(";");
const stack = `${shots.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${shots.length}:layout=0_0|320_0|640_0|960_0|0_180|320_180|640_180|960_180|0_360|320_360|640_360|960_360[out]`;
args.push("-filter_complex", `${scaled};${stack}`, "-map", "[out]", out);
const enc = spawnSync(FFMPEG, args, { stdio: "inherit" });
if (enc.status !== 0) process.exit(enc.status ?? 1);
console.log(`wrote ${out}`);

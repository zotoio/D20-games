/** Convert wildlife PBR maps to KTX2 and drop the source PNGs from public/. */
import { spawnSync } from "node:child_process";
import { readdir, unlink } from "node:fs/promises";
import path from "node:path";

const tok = process.env.TOKTX ?? "/home/andrewv/.cache/d20-treegen/ktx-4.4.2/bin/toktx";
const tex = path.resolve(import.meta.dirname, "../public/assets/wildlife/tex");
const files = (await readdir(tex)).filter((f) => f.endsWith(".png"));
for (const file of files) {
  const src = path.join(tex, file);
  const dst = src.replace(/\.png$/, ".ktx2");
  const normal = file.includes("-normal");
  const albedo = file.includes("-albedo");
  const args = normal
    ? ["--t2", "--encode", "uastc", "--uastc_quality", "2", "--zcmp", "18", "--assign_oetf", "linear", dst, src]
    : albedo
      ? ["--t2", "--encode", "uastc", "--uastc_quality", "2", "--zcmp", "12", "--genmipmap", dst, src]
      : ["--t2", "--encode", "etc1s", "--clevel", "1", "--qlevel", "180", "--genmipmap", dst, src];
  const r = spawnSync(tok, args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`toktx failed for ${file}`);
  await unlink(src);
}
console.log("ktx2", files.length);

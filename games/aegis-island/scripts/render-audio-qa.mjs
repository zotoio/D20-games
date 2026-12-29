import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { encodeWavStereo16, renderOfflineVehicleQa } from "../src/audio/offline-qa.ts";

const outDir = path.resolve(import.meta.dirname, "../docs/qa");
await mkdir(outDir, { recursive: true });

for (const kind of ["rover", "skiff"]) {
  const qa = renderOfflineVehicleQa(kind, 44100, 25);
  const wav = encodeWavStereo16(qa.left, qa.right, qa.sampleRate);
  const tmpWav = `/tmp/aegis-${kind}-qa.wav`;
  const outOgg = path.join(outDir, `vehicle-${kind}-drive-qa.ogg`);
  await writeFile(tmpWav, wav);
  execFileSync("ffmpeg", [
    "-y",
    "-i",
    tmpWav,
    "-c:a",
    "libvorbis",
    "-q:a",
    "5",
    outOgg,
  ], { stdio: "ignore" });
  console.log(
    JSON.stringify({
      kind,
      file: `docs/qa/vehicle-${kind}-drive-qa.ogg`,
      durationSec: qa.durationSec,
      sampleRate: qa.sampleRate,
      lufs: +qa.metrics.lufs.toFixed(2),
      truePeakDb: +qa.metrics.truePeakDb.toFixed(2),
      samplePeakDb: +qa.metrics.samplePeakDb.toFixed(2),
      rmsDb: +qa.metrics.rmsDb.toFixed(2),
      hasNaN: qa.metrics.hasNaN,
      clipped: qa.metrics.clipped,
    }),
  );
}

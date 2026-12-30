#!/usr/bin/env node
/**
 * Cut skiff vehicle loops directly from downloaded CC0 Freesound HQ previews.
 * Allowed processing: trim, gain, and an equal-power loop crossfade at zero
 * crossings. No oscillators, noise generators, filters, or resynthesis.
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const RAW = process.env.SKIFF_RAW_DIR || "/tmp/fs-skiff-hq";
const OUT = path.resolve(import.meta.dirname, "../public/audio/vehicles");
const QA = path.resolve(import.meta.dirname, "../docs/qa");
const SR = 48000;
const LOOP_SEC = 10.0;
const LOOP_MIN_SEC = 8.4;
const LOOP_MAX_SEC = 11.6;
const XFADE_SEC = 0.18;

const SOURCES = {
  "boat_idle_rev.mp3": {
    id: 451400,
    url: "https://cdn.freesound.org/previews/451/451400_612689-hq.mp3",
    page: "https://freesound.org/people/kyles/sounds/451400/",
  },
  "outboard_thai.mp3": {
    id: 177702,
    url: "https://cdn.freesound.org/previews/177/177702_612689-hq.mp3",
    page: "https://freesound.org/people/kyles/sounds/177702/",
  },
  "yacht_idle.mp3": {
    id: 195743,
    url: "https://cdn.freesound.org/previews/195/195743_623488-hq.mp3",
    page: "https://freesound.org/people/blaukreuz/sounds/195743/",
  },
  "motor2.mp3": {
    id: 334173,
    url: "https://cdn.freesound.org/previews/334/334173_5905170-hq.mp3",
    page: "https://freesound.org/people/abricenop/sounds/334173/",
  },
  "outboard_titi.mp3": {
    id: 564422,
    url: "https://cdn.freesound.org/previews/564/564422_311479-hq.mp3",
    page: "https://freesound.org/people/titi2/sounds/564422/",
  },
  "lcac.mp3": {
    id: 162251,
    url: "https://cdn.freesound.org/previews/162/162251_71257-hq.mp3",
    page: "https://freesound.org/people/qubodup/sounds/162251/",
  },
  "jetski.mp3": {
    id: 212441,
    url: "https://cdn.freesound.org/previews/212/212441_2449158-hq.mp3",
    page: "https://freesound.org/people/wjauch/sounds/212441/",
  },
  "khivus_hover.mp3": {
    id: 556053,
    url: "https://cdn.freesound.org/previews/556/556053_4835746-hq.mp3",
    page: "https://freesound.org/people/Walking.With.Microphones/sounds/556053/",
  },
  "water_bow.mp3": {
    id: 360631,
    url: "https://cdn.freesound.org/previews/360/360631_627541-hq.mp3",
    page: "https://freesound.org/people/Pfannkuchn/sounds/360631/",
  },
  "outboard_accel.mp3": {
    id: 637202,
    url: "https://cdn.freesound.org/previews/637/637202_612689-hq.mp3",
    page: "https://freesound.org/people/kyles/sounds/637202/",
  },
  "outboard_speeds.mp3": {
    id: 637203,
    url: "https://cdn.freesound.org/previews/637/637203_612689-hq.mp3",
    page: "https://freesound.org/people/kyles/sounds/637203/",
  },
  "outboard_high.mp3": {
    id: 637744,
    url: "https://cdn.freesound.org/previews/637/637744_612689-hq.mp3",
    page: "https://freesound.org/people/kyles/sounds/637744/",
  },
  "hull_impact.mp3": {
    id: 865175,
    url: "https://cdn.freesound.org/previews/865/865175_18104732-hq.mp3",
    page: "https://freesound.org/people/allsowill/sounds/865175/",
  },
  "water_boat.mp3": {
    id: 480838,
    url: "https://cdn.freesound.org/previews/480/480838_2524442-hq.mp3",
    page: "https://freesound.org/people/craigsmith/sounds/480838/",
  },
};

const ENGINE_BANK = /^(skiff_rpm_\d_(on|off)|skiff_idle|skiff_hover|skiff_turbine|skiff_hull|skiff_burble|skiff_boost|skiff_whoosh)\.ogg$/;

function decodeMono(file, start = 0, dur = null) {
  const args = ["-v", "error"];
  if (start) args.push("-ss", String(start));
  if (dur != null) args.push("-t", String(dur));
  args.push("-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-");
  const buf = execFileSync("ffmpeg", args, { maxBuffer: 512 * 1024 * 1024 });
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
}

function writeWavF32(file, samples) {
  const bytes = samples.length * 4;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + bytes, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(3, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(32, 34);
  header.write("data", 36);
  header.writeUInt32LE(bytes, 40);
  fs.writeFileSync(file, Buffer.concat([header, Buffer.from(samples.buffer, samples.byteOffset, bytes)]));
}

function nearestZeroCrossing(samples, index, radius = 480) {
  const lo = Math.max(1, index - radius);
  const hi = Math.min(samples.length - 2, index + radius);
  let best = Math.min(Math.max(1, index), samples.length - 2);
  let bestAbs = Math.abs(samples[best] ?? 0);
  for (let i = lo; i <= hi; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (a === 0 || a * b <= 0) {
      const abs = Math.abs(b);
      if (abs < bestAbs) {
        best = i;
        bestAbs = abs;
      }
    }
  }
  return best;
}

function windowCorr(samples, a, b, n) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    const x = samples[a + i] || 0;
    const y = samples[b + i] || 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-12);
}

function windowRms(samples, start, n) {
  let sum = 0;
  const hi = Math.min(samples.length, start + n);
  const lo = Math.max(0, start);
  const count = Math.max(1, hi - lo);
  for (let i = lo; i < hi; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / count);
}

function fft(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = real[i + j];
        const uIm = imag[i + j];
        const vRe = real[i + j + len / 2] * wRe - imag[i + j + len / 2] * wIm;
        const vIm = real[i + j + len / 2] * wIm + imag[i + j + len / 2] * wRe;
        real[i + j] = uRe + vRe;
        imag[i + j] = uIm + vIm;
        real[i + j + len / 2] = uRe - vRe;
        imag[i + j + len / 2] = uIm - vIm;
        const nWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nWRe;
      }
    }
  }
}

function peakNormalizedCrossCorrelation(asset, source) {
  const n = Math.min(asset.length, source.length);
  let nfft = 1;
  while (nfft < n * 2) nfft <<= 1;
  const ar = new Float64Array(nfft);
  const ai = new Float64Array(nfft);
  const br = new Float64Array(nfft);
  const bi = new Float64Array(nfft);
  let na = 0;
  let nb = 0;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) {
    meanA += asset[i];
    meanB += source[i];
  }
  meanA /= n;
  meanB /= n;
  for (let i = 0; i < n; i++) {
    const av = asset[i] - meanA;
    const bv = source[i] - meanB;
    ar[i] = av;
    br[i] = bv;
    na += av * av;
    nb += bv * bv;
  }
  fft(ar, ai);
  fft(br, bi);
  for (let i = 0; i < nfft; i++) {
    const re = ar[i] * br[i] + ai[i] * bi[i];
    const im = ai[i] * br[i] - ar[i] * bi[i];
    ar[i] = re;
    ai[i] = im;
  }
  for (let i = 0; i < nfft; i++) ai[i] = -ai[i];
  fft(ar, ai);
  const maxLag = Math.floor(0.05 * SR);
  let peak = 0;
  const denom = Math.sqrt(na) * Math.sqrt(nb) + 1e-12;
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const idx = lag < 0 ? nfft + lag : lag;
    const corr = Math.abs(ar[idx] / nfft) / denom;
    if (corr > peak) peak = corr;
  }
  return peak;
}

function spectralMetrics(samples) {
  const win = 2048;
  const hop = 1024;
  const flats = [];
  const cents = [];
  const freqs = new Float64Array(win / 2 + 1);
  for (let k = 0; k < freqs.length; k++) freqs[k] = (k * SR) / win;
  const re = new Float64Array(win);
  const im = new Float64Array(win);
  const hann = new Float64Array(win);
  for (let i = 0; i < win; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (win - 1)));
  const start = Math.min(2400, Math.floor(samples.length / 10));
  const end = Math.max(start + win, samples.length - start);
  for (let off = start; off + win < end; off += hop) {
    for (let i = 0; i < win; i++) {
      re[i] = samples[off + i] * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    let arith = 0;
    let logSum = 0;
    let magSum = 0;
    let weighted = 0;
    const bins = win / 2 + 1;
    for (let k = 0; k < bins; k++) {
      const mag = Math.hypot(re[k], im[k]) + 1e-12;
      arith += mag;
      logSum += Math.log(mag);
      magSum += mag;
      weighted += freqs[k] * mag;
    }
    arith /= bins;
    flats.push(Math.exp(logSum / bins) / arith);
    cents.push(weighted / magSum);
  }
  flats.sort((a, b) => a - b);
  cents.sort((a, b) => a - b);
  const mid = Math.floor(flats.length / 2);
  return { flatness: flats[mid] ?? 1, centroid: cents[mid] ?? 0 };
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function makeLoop(samples) {
  const xfadeN = Math.floor(XFADE_SEC * SR);
  const loopN = Math.floor(LOOP_SEC * SR);
  const loopMin = Math.floor(LOOP_MIN_SEC * SR);
  const loopMax = Math.floor(LOOP_MAX_SEC * SR);
  if (samples.length < loopMax + xfadeN + Math.floor(0.05 * SR)) {
    throw new Error(`source slice too short: ${samples.length} samples`);
  }
  const startZ = nearestZeroCrossing(samples, Math.floor(0.02 * SR));
  const matchN = Math.floor(0.04 * SR);
  const levelN = Math.floor(0.08 * SR);
  const headRms = windowRms(samples, startZ, levelN);
  let bestEnd = nearestZeroCrossing(samples, startZ + loopN);
  let bestScore = -1e9;
  let bestSeam = -1;
  const endLo = startZ + loopMin;
  const endHi = Math.min(samples.length - xfadeN - 2, startZ + loopMax);
  for (let end = endLo; end <= endHi; end += 16) {
    const z = nearestZeroCrossing(samples, end, 24);
    if (z < startZ + loopMin) continue;
    const seam = windowCorr(samples, startZ, z, matchN);
    const beforeRms = windowRms(samples, Math.max(0, z - levelN), levelN);
    const afterRms = windowRms(samples, z, levelN);
    const headLevel = Math.max(headRms, beforeRms) / (Math.min(headRms, beforeRms) + 1e-9);
    const contLevel = Math.max(beforeRms, afterRms) / (Math.min(beforeRms, afterRms) + 1e-9);
    const lengthPenalty = Math.abs((z - startZ) - loopN) / SR * 0.02;
    // Prefer a cut where the recording continues in both waveform and level,
    // and where the loop head matches the level just before the cut.
    const score = seam - 1.1 * Math.max(0, headLevel - 1.06) - 0.9 * Math.max(0, contLevel - 1.08) - lengthPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestSeam = seam;
      bestEnd = z;
    }
  }
  const n = bestEnd - startZ;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = samples[startZ + i] || 0;
    if (i < xfadeN) {
      const t = i / xfadeN;
      const tail = samples[bestEnd + i] || 0;
      s = s * Math.sin(t * Math.PI * 0.5) + tail * Math.cos(t * Math.PI * 0.5);
    }
    out[i] = s;
  }
  let peak = 1e-9;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = 0.7 / peak;
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return { samples: out, startSample: startZ, loopSamples: n, seamCorr: bestSeam };
}

function encodeOpus(samples, outName, bitrate) {
  const wav = path.join("/tmp", `${outName}.${process.pid}.wav`);
  writeWavF32(wav, samples);
  const outPath = path.join(OUT, outName);
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-i", wav, "-ac", "1", "-ar", "48000",
    "-c:a", "libopus", "-b:a", bitrate, "-vbr", "on", "-application", "audio", outPath,
  ]);
  fs.unlinkSync(wav);
  return outPath;
}

const decodedCache = new Map();
function sourcePcm(file) {
  if (!decodedCache.has(file)) {
    const src = path.join(RAW, file);
    if (!fs.existsSync(src)) throw new Error(`missing source ${src}`);
    decodedCache.set(file, decodeMono(src));
  }
  return decodedCache.get(file);
}

const hashCache = new Map();
function sourceHash(file) {
  if (!hashCache.has(file)) hashCache.set(file, sha256File(path.join(RAW, file)));
  return hashCache.get(file);
}

function buildOneShot(spec, outName, bitrate) {
  const pcm = sourcePcm(spec.file);
  const start = Math.floor(spec.start * SR);
  const n = Math.floor(spec.duration * SR);
  if (start + n > pcm.length) throw new Error(`${spec.file} @ ${spec.start}s one-shot exceeds source`);
  const slice = pcm.subarray(start, start + n);
  const out = new Float32Array(n);
  let peak = 1e-9;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(slice[i] || 0));
  const g = 0.7 / peak;
  const fade = Math.floor(0.012 * SR);
  for (let i = 0; i < n; i++) {
    let env = 1;
    if (i < fade) env = i / fade;
    if (i > n - fade) env = (n - i) / fade;
    out[i] = (slice[i] || 0) * g * env;
  }
  const outPath = encodeOpus(out, outName, bitrate);
  const decoded = decodeMono(outPath);
  const sourceSlice = pcm.subarray(start, start + decoded.length);
  const corr = peakNormalizedCrossCorrelation(decoded, sourceSlice);
  const metrics = spectralMetrics(decoded);
  const meta = SOURCES[spec.file];
  const dur = decoded.length / SR;
  console.log(
    `BUILT ${outName.padEnd(24)} ${dur.toFixed(3)}s  corr=${corr.toFixed(3)}  flat=${metrics.flatness.toFixed(4)}  cent=${metrics.centroid.toFixed(1)} Hz`,
  );
  if (corr < 0.8) throw new Error(`${outName} correlation ${corr.toFixed(3)} is below 0.8`);
  return {
    asset: outName,
    sourceUrl: meta.url,
    sourcePage: meta.page,
    sourceId: meta.id,
    sourceFile: spec.file,
    sourceSha256: sourceHash(spec.file),
    sourceOffsetSec: Number(spec.start.toFixed(4)),
    pitchShift: 0,
    correlation: Number(corr.toFixed(4)),
    durationSec: Number(dur.toFixed(3)),
    flatness: Number(metrics.flatness.toFixed(4)),
    centroidHz: Number(metrics.centroid.toFixed(1)),
    bytes: fs.statSync(outPath).size,
    oneShot: true,
  };
}

function buildAsset(spec, outName, bitrate) {
  const pcm = sourcePcm(spec.file);
  const start = Math.floor(spec.start * SR);
  const need = Math.floor((LOOP_MAX_SEC + XFADE_SEC + 0.12) * SR);
  if (start + need > pcm.length) throw new Error(`${spec.file} @ ${spec.start}s is too close to the end`);
  const slice = pcm.subarray(start, start + need);
  const loop = makeLoop(slice);
  const outPath = encodeOpus(loop.samples, outName, bitrate);
  const decoded = decodeMono(outPath);
  const sourceOffsetSec = spec.start + loop.startSample / SR;
  const sourceSlice = pcm.subarray(
    Math.floor(sourceOffsetSec * SR),
    Math.floor(sourceOffsetSec * SR) + decoded.length,
  );
  const corr = peakNormalizedCrossCorrelation(decoded, sourceSlice);
  const metrics = spectralMetrics(decoded);
  const dur = decoded.length / SR;
  const meta = SOURCES[spec.file];
  console.log(
    `BUILT ${outName.padEnd(24)} ${dur.toFixed(3)}s  corr=${corr.toFixed(3)}  seam=${loop.seamCorr.toFixed(3)}  flat=${metrics.flatness.toFixed(4)}  cent=${metrics.centroid.toFixed(1)} Hz`,
  );
  if (dur < 8) throw new Error(`${outName} duration ${dur.toFixed(3)}s is shorter than 8s`);
  if (corr < 0.8) throw new Error(`${outName} correlation ${corr.toFixed(3)} is below 0.8`);
  if (ENGINE_BANK.test(outName) && (metrics.flatness > 0.08 || metrics.centroid > 3000)) {
    throw new Error(`${outName} failed engine spectral gate: flatness=${metrics.flatness.toFixed(4)} centroid=${metrics.centroid.toFixed(1)}`);
  }
  return {
    asset: outName,
    sourceUrl: meta.url,
    sourcePage: meta.page,
    sourceId: meta.id,
    sourceFile: spec.file,
    sourceSha256: sourceHash(spec.file),
    sourceOffsetSec: Number(sourceOffsetSec.toFixed(4)),
    pitchShift: 0,
    correlation: Number(corr.toFixed(4)),
    durationSec: Number(dur.toFixed(3)),
    seamCorrelation: Number(loop.seamCorr.toFixed(4)),
    flatness: Number(metrics.flatness.toFixed(4)),
    centroidHz: Number(metrics.centroid.toFixed(1)),
    bytes: fs.statSync(outPath).size,
  };
}

const BANDS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "skiff-loop-windows.json"), "utf8"));
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(QA, { recursive: true });

const provenance = [];
for (const b of BANDS.bands) {
  provenance.push(buildAsset(b.on, `skiff_rpm_${b.i}_on.ogg`, "96k"));
  provenance.push(buildAsset(b.off, `skiff_rpm_${b.i}_off.ogg`, "96k"));
}
provenance.push(buildAsset(BANDS.hull, "skiff_hull.ogg", "80k"));
provenance.push(buildAsset(BANDS.burble, "skiff_burble.ogg", "80k"));
provenance.push(buildAsset(BANDS.cavitation, "skiff_cavitation.ogg", "96k"));
provenance.push(buildAsset(BANDS.boost, "skiff_boost.ogg", "96k"));
provenance.push(buildAsset(BANDS.whoosh, "skiff_whoosh.ogg", "80k"));
provenance.push(buildOneShot(BANDS.crashHull, "skiff_crash_hull.ogg", "96k"));
provenance.push(buildOneShot(BANDS.crashSplash, "skiff_crash_splash.ogg", "96k"));

for (const [alias, src] of [
  ["skiff_idle.ogg", "skiff_rpm_0_on.ogg"],
  ["skiff_hover.ogg", "skiff_rpm_3_on.ogg"],
  ["skiff_turbine.ogg", "skiff_rpm_5_on.ogg"],
]) {
  fs.copyFileSync(path.join(OUT, src), path.join(OUT, alias));
  const parent = provenance.find((p) => p.asset === src);
  provenance.push({ ...parent, asset: alias, aliasOf: src });
}

const provPath = path.join(QA, "skiff-provenance.json");
fs.writeFileSync(provPath, `${JSON.stringify({
  generatedAt: new Date().toISOString(),
  method: "Direct cuts from downloaded Freesound HQ previews. Processing limited to trim, gain, and equal-power loop crossfade at zero crossings. Correlation is peak normalized cross-correlation of the decoded asset against the source slice before any pitch shift. No pitch shift was applied.",
  minCorrelation: 0.8,
  assets: provenance,
}, null, 2)}\n`);

// Montage: for each band, 4 s raw source then 4 s asset, on-load then off-load.
const montageParts = [];
const tmpDir = fs.mkdtempSync("/tmp/skiff-montage-");
function take4(samples, label) {
  const n = Math.min(samples.length, 4 * SR);
  const out = new Float32Array(4 * SR);
  out.set(samples.subarray(0, n));
  let peak = 1e-9;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = Math.min(1, 0.7 / peak);
  for (let i = 0; i < out.length; i++) out[i] *= g;
  const wav = path.join(tmpDir, `${label}.wav`);
  writeWavF32(wav, out);
  montageParts.push(wav);
}
for (const b of BANDS.bands) {
  for (const side of ["on", "off"]) {
    const spec = b[side];
    const asset = `skiff_rpm_${b.i}_${side}.ogg`;
    const entry = provenance.find((p) => p.asset === asset);
    const pcm = sourcePcm(spec.file);
    const off = Math.floor(entry.sourceOffsetSec * SR);
    take4(pcm.subarray(off, off + 4 * SR), `${asset}-src`);
    take4(decodeMono(path.join(OUT, asset)), `${asset}-asset`);
  }
}
for (const extra of [
  ["skiff_boost.ogg", BANDS.boost],
  ["skiff_cavitation.ogg", BANDS.cavitation],
]) {
  const [asset, spec] = extra;
  const entry = provenance.find((p) => p.asset === asset);
  const pcm = sourcePcm(spec.file);
  const off = Math.floor(entry.sourceOffsetSec * SR);
  take4(pcm.subarray(off, off + 4 * SR), `${asset}-src`);
  take4(decodeMono(path.join(OUT, asset)), `${asset}-asset`);
}
const listFile = path.join(tmpDir, "list.txt");
fs.writeFileSync(listFile, montageParts.map((p) => `file '${p}'`).join("\n"));
const montage = path.join(QA, "skiff-sources.mp3");
execFileSync("ffmpeg", [
  "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listFile,
  "-ac", "1", "-ar", "48000", "-c:a", "libmp3lame", "-b:a", "160k", montage,
]);
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(`PROVENANCE ${provPath}`);
console.log(`MONTAGE ${montage} ${(fs.statSync(montage).size / 1024).toFixed(1)} KB`);
console.log(`ASSETS ${provenance.length}`);

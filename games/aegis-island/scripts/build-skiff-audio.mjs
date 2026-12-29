#!/usr/bin/env node
/**
 * Rebuild skiff vehicle audio from verified CC0 Freesound HQ previews.
 * Decodes with ffmpeg to raw f32le so WAVE_FORMAT_EXTENSIBLE cannot be
 * misread as int16 (that bug turned the previous rebuild into white noise).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const RAW = process.env.SKIFF_RAW_DIR || "/tmp/fs-skiff-verified";
const OUT = path.resolve(import.meta.dirname, "../public/audio/vehicles");
const SR = 48000;
const LOOP_SEC = 10.0;
const XFADE_SEC = 0.7;

const ENGINE_BANK = /^(skiff_rpm_\d_(on|off)|skiff_idle|skiff_hover|skiff_turbine|skiff_hull|skiff_burble|skiff_boost)\.ogg$/;

function decodeMono(file, start = 0, dur = null) {
  const args = ["-v", "error"];
  if (start) args.push("-ss", String(start));
  if (dur != null) args.push("-t", String(dur));
  args.push("-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-");
  const buf = execFileSync("ffmpeg", args, { maxBuffer: 256 * 1024 * 1024 });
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

function applyFilter(samples, filter) {
  if (!filter) return samples;
  const tmpIn = path.join("/tmp", `skiff-filt-in-${process.pid}.wav`);
  const tmpOut = path.join("/tmp", `skiff-filt-out-${process.pid}.f32`);
  writeWavF32(tmpIn, samples);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", tmpIn, "-af", filter, "-ac", "1", "-ar", String(SR), "-f", "f32le", tmpOut]);
  const buf = fs.readFileSync(tmpOut);
  fs.unlinkSync(tmpIn);
  fs.unlinkSync(tmpOut);
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
}

function nearestZeroCrossing(samples, index, radius = 240) {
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

  const fft = (real, imag) => {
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
  };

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

function encodeOpus(samples, outName, bitrate) {
  const wav = path.join("/tmp", `${outName}.${process.pid}.wav`);
  writeWavF32(wav, samples);
  const outPath = path.join(OUT, outName);
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-i", wav, "-ac", "1", "-ar", "48000",
    "-c:a", "libopus", "-b:a", bitrate, "-vbr", "on", "-application", "audio", outPath,
  ]);
  fs.unlinkSync(wav);
  const decoded = decodeMono(outPath);
  const m = spectralMetrics(decoded);
  const dur = decoded.length / SR;
  console.log(
    `BUILT ${outName.padEnd(24)} ${dur.toFixed(3)}s  flat=${m.flatness.toFixed(4)}  cent=${m.centroid.toFixed(1)} Hz  ${(fs.statSync(outPath).size / 1024).toFixed(1)} KB`,
  );
  if (ENGINE_BANK.test(outName) && (m.flatness > 0.08 || m.centroid > 3000)) {
    throw new Error(`${outName} failed engine spectral gate: flatness=${m.flatness.toFixed(4)} centroid=${m.centroid.toFixed(1)}`);
  }
  if (dur < 9.5) throw new Error(`${outName} duration ${dur.toFixed(3)}s is shorter than 9.5s`);
  return fs.statSync(outPath).size;
}

function makeLoop(samples, dur = LOOP_SEC, xfade = XFADE_SEC) {
  const xfadeN = Math.floor(xfade * SR);
  const loopN = Math.floor(dur * SR);
  if (samples.length < loopN + xfadeN) {
    throw new Error(`source slice too short: ${samples.length} samples`);
  }
  const startZ = nearestZeroCrossing(samples, 0);
  const endZ = nearestZeroCrossing(samples, startZ + loopN);
  const body = samples.subarray(startZ, Math.min(samples.length, endZ + xfadeN));
  const n = Math.min(loopN, body.length - xfadeN);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = body[i] || 0;
    if (i < xfadeN) {
      const t = i / xfadeN;
      s = s * Math.sin(t * Math.PI * 0.5) + (body[n + i] || 0) * Math.cos(t * Math.PI * 0.5);
    }
    out[i] = s;
  }
  let peak = 1e-9;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = 0.7 / peak;
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}

function sliceLoop(srcName, start, filter) {
  const src = path.join(RAW, srcName);
  if (!fs.existsSync(src)) throw new Error(`missing source ${src}`);
  let samples = decodeMono(src, start, LOOP_SEC + XFADE_SEC + 0.08);
  samples = applyFilter(samples, filter);
  return makeLoop(samples);
}

function mixSlices(parts) {
  const decoded = parts.map((p) => {
    let s = decodeMono(path.join(RAW, p.file), p.start, p.dur);
    s = applyFilter(s, p.filter || "");
    const out = new Float32Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s[i] * p.vol;
    return out;
  });
  const n = Math.max(...decoded.map((s) => s.length));
  const mix = new Float32Array(n);
  for (const s of decoded) {
    for (let i = 0; i < s.length; i++) mix[i] += s[i];
  }
  let peak = 1e-9;
  for (let i = 0; i < mix.length; i++) peak = Math.max(peak, Math.abs(mix[i]));
  if (peak > 0.95) {
    const g = 0.95 / peak;
    for (let i = 0; i < mix.length; i++) mix[i] *= g;
  }
  return mix;
}

const ON = "highpass=f=70,equalizer=f=180:t=q:w=0.9:g=2.2,equalizer=f=900:t=q:w=1.0:g=1.6,lowpass=f=2800,lowpass=f=3200";
const OFF = "highpass=f=55,equalizer=f=140:t=q:w=0.8:g=2.4,equalizer=f=2400:t=q:w=1.0:g=-8,lowpass=f=1800,lowpass=f=2200";

/** Adjacent bands and on/off pairs use different recordings. Starts are steady-RPM windows. */
const BANDS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "skiff-loop-windows.json"), "utf8"));

fs.mkdirSync(OUT, { recursive: true });
let total = 0;
for (const b of BANDS.bands) {
  total += encodeOpus(sliceLoop(b.on.file, b.on.start, ON), `skiff_rpm_${b.i}_on.ogg`, "76k");
  total += encodeOpus(sliceLoop(b.off.file, b.off.start, OFF), `skiff_rpm_${b.i}_off.ogg`, "68k");
}

total += encodeOpus(
  sliceLoop(BANDS.hull.file, BANDS.hull.start, "equalizer=f=90:t=q:w=0.7:g=3.5,lowpass=f=700,lowpass=f=900"),
  "skiff_hull.ogg",
  "56k",
);

{
  const mix = mixSlices(BANDS.cavitation);
  total += encodeOpus(makeLoop(applyFilter(mix, "highpass=f=180,lowpass=f=4200")), "skiff_cavitation.ogg", "68k");
}

total += encodeOpus(
  sliceLoop(BANDS.burble.file, BANDS.burble.start, "equalizer=f=140:t=q:w=0.8:g=3.2,lowpass=f=1400,lowpass=f=1700"),
  "skiff_burble.ogg",
  "56k",
);

{
  const mix = mixSlices(BANDS.boost);
  total += encodeOpus(makeLoop(applyFilter(mix, "highpass=f=70,lowpass=f=3200,lowpass=f=3800")), "skiff_boost.ogg", "76k");
}

fs.copyFileSync(path.join(OUT, "skiff_rpm_0_on.ogg"), path.join(OUT, "skiff_idle.ogg"));
fs.copyFileSync(path.join(OUT, "skiff_rpm_3_on.ogg"), path.join(OUT, "skiff_hover.ogg"));
fs.copyFileSync(path.join(OUT, "skiff_rpm_5_on.ogg"), path.join(OUT, "skiff_turbine.ogg"));

console.log(`TOTAL skiff rebuild ${(total / 1024).toFixed(1)} KB`);

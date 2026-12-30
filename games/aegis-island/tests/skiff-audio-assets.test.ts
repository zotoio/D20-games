import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const VEHICLES = path.resolve(import.meta.dirname, "../public/audio/vehicles");
const ENGINE_BANK = /^(skiff_rpm_\d_(on|off)|skiff_idle|skiff_hover|skiff_turbine|skiff_hull|skiff_burble|skiff_boost|skiff_whoosh)\.ogg$/;
const LOOP_BANK = /^(skiff_rpm_\d_(on|off)|skiff_idle|skiff_hover|skiff_turbine|skiff_hull|skiff_burble|skiff_boost|skiff_whoosh|skiff_cavitation)\.ogg$/;
const SR = 48000;

function decodeMono(file: string): Float32Array {
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], {
    maxBuffer: 32 * 1024 * 1024,
  });
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
}

function spectralMetrics(samples: Float32Array): { flatness: number; centroid: number } {
  const win = 2048;
  const hop = 1024;
  const flats: number[] = [];
  const cents: number[] = [];
  const hann = new Float64Array(win);
  for (let i = 0; i < win; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (win - 1)));
  const start = Math.min(2400, Math.floor(samples.length / 10));
  const end = Math.max(start + win, samples.length - start);
  for (let off = start; off + win < end; off += hop) {
    const re = new Float64Array(win);
    const im = new Float64Array(win);
    for (let i = 0; i < win; i++) re[i] = samples[off + i]! * hann[i]!;
    fft(re, im);
    let arith = 0;
    let logSum = 0;
    let magSum = 0;
    let weighted = 0;
    const bins = win / 2 + 1;
    for (let k = 0; k < bins; k++) {
      const mag = Math.hypot(re[k]!, im[k]!) + 1e-12;
      arith += mag;
      logSum += Math.log(mag);
      magSum += mag;
      weighted += ((k * SR) / win) * mag;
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

function fft(real: Float64Array, imag: Float64Array): void {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = real[i]!;
      real[i] = real[j]!;
      real[j] = tr;
      const ti = imag[i]!;
      imag[i] = imag[j]!;
      imag[j] = ti;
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
        const uRe = real[i + j]!;
        const uIm = imag[i + j]!;
        const vRe = real[i + j + len / 2]! * wRe - imag[i + j + len / 2]! * wIm;
        const vIm = real[i + j + len / 2]! * wIm + imag[i + j + len / 2]! * wRe;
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

describe("skiff recorded engine assets", () => {
  const files = fs.readdirSync(VEHICLES).filter((f) => f.startsWith("skiff_") && f.endsWith(".ogg")).sort();

  it("ships the full skiff bank", () => {
    expect(files.length).toBeGreaterThanOrEqual(22);
  });

  it("rejects white-noise engine loops by spectral flatness and centroid", () => {
    const report: Array<{ file: string; durationSec: number; flatness: number; centroidHz: number }> = [];
    for (const file of files) {
      const samples = decodeMono(path.join(VEHICLES, file));
      const durationSec = samples.length / SR;
      const { flatness, centroid } = spectralMetrics(samples);
      report.push({
        file,
        durationSec: Number(durationSec.toFixed(3)),
        flatness: Number(flatness.toFixed(4)),
        centroidHz: Number(centroid.toFixed(1)),
      });
      if (LOOP_BANK.test(file)) expect(durationSec, `${file} duration`).toBeGreaterThan(8);
      if (ENGINE_BANK.test(file)) {
        expect(flatness, `${file} spectral flatness`).toBeLessThanOrEqual(0.08);
        expect(centroid, `${file} spectral centroid`).toBeLessThanOrEqual(3000);
      }
    }
    expect(report.some((r) => r.flatness > 0.2)).toBe(false);
  });

  it("uses a distinct recording for each adjacent band and keeps concurrent layers distinct", () => {
    const provPath = path.resolve(import.meta.dirname, "../docs/qa/skiff-provenance.json");
    const prov = JSON.parse(fs.readFileSync(provPath, "utf8")) as {
      assets: Array<{ asset: string; sourceId: number }>;
    };
    const idOf = (asset: string) => {
      const row = prov.assets.find((a) => a.asset === asset);
      expect(row, asset).toBeTruthy();
      return row!.sourceId;
    };
    const onIds = Array.from({ length: 7 }, (_, i) => idOf(`skiff_rpm_${i}_on.ogg`));
    const offIds = Array.from({ length: 7 }, (_, i) => idOf(`skiff_rpm_${i}_off.ogg`));
    expect(new Set(onIds).size).toBe(7);
    for (let i = 0; i < 6; i++) {
      expect(onIds[i], `on ${i} vs ${i + 1}`).not.toBe(onIds[i + 1]);
      expect(offIds[i], `off ${i} vs ${i + 1}`).not.toBe(offIds[i + 1]);
      expect(onIds[i], `on ${i} vs off ${i}`).not.toBe(offIds[i]);
      expect(onIds[i], `on ${i} vs off ${i + 1}`).not.toBe(offIds[i + 1]);
      expect(onIds[i + 1], `on ${i + 1} vs off ${i}`).not.toBe(offIds[i]);
    }
    expect(onIds[6]).not.toBe(offIds[6]);
    const boost = idOf("skiff_boost.ogg");
    const whoosh = idOf("skiff_whoosh.ogg");
    const water = idOf("skiff_cavitation.ogg");
    const hull = idOf("skiff_hull.ogg");
    expect(boost).not.toBe(water);
    expect(boost).not.toBe(whoosh);
    expect(hull).not.toBe(boost);
    for (const id of [...onIds, ...offIds]) {
      expect(id, "band vs boost").not.toBe(boost);
      expect(id, "band vs whoosh").not.toBe(whoosh);
      expect(id, "band vs water").not.toBe(water);
    }
  });

  it("records source provenance with correlation of at least 0.8", () => {
    const provPath = path.resolve(import.meta.dirname, "../docs/qa/skiff-provenance.json");
    const prov = JSON.parse(fs.readFileSync(provPath, "utf8")) as {
      minCorrelation: number;
      assets: Array<{ asset: string; sourceUrl: string; sourceSha256: string; sourceOffsetSec: number; correlation: number; durationSec: number }>;
    };
    expect(prov.minCorrelation).toBe(0.8);
    const required = files.filter((f) => /skiff_(rpm_\d_(on|off)|boost|whoosh|cavitation|hull|burble|idle|hover|turbine)\.ogg$/.test(f));
    for (const file of required) {
      const row = prov.assets.find((a) => a.asset === file);
      expect(row, `${file} provenance`).toBeTruthy();
      expect(row!.sourceUrl).toMatch(/^https:\/\/cdn\.freesound\.org\/previews\/.+-hq\.mp3$/);
      expect(row!.sourceSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(row!.sourceOffsetSec).toBeGreaterThanOrEqual(0);
      expect(row!.correlation, `${file} correlation`).toBeGreaterThanOrEqual(0.8);
      expect(row!.durationSec, `${file} duration`).toBeGreaterThanOrEqual(8);
    }
  });
});

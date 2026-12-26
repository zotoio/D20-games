import { describe, expect, it } from "vitest";
import { bandEdges, foldBands, imagine, Listener, pulseAt } from "../src/audio/listener.ts";
import { acidCutoff, calm, type Mood, Score } from "../src/audio/score.ts";
import { BANDS } from "../src/content/beat.ts";
import { CIRCUIT_IDS, CIRCUITS } from "../src/content/circuits.ts";

const RATE = 48000;
const BINS = 1024;
const quiet = () => new Float32Array(BINS).fill(-120);
const racing: Mood = { scene: "run", speed: 0.8, drift: 0, overdrive: false, lap: 0, laps: 3 };

describe("hearing the spectrum", () => {
  it("splits it into 16 bands that rise and never overlap", () => {
    for (const [bins, rate] of [[1024, 48000], [1024, 44100], [512, 96000], [128, 48000]] as const) {
      const e = bandEdges(bins, rate);
      expect(e).toHaveLength(BANDS + 1);
      for (let i = 1; i < e.length; i++) expect(e[i]! > e[i - 1]! || e[i] === bins).toBe(true);
      expect(e.at(-1)).toBeLessThanOrEqual(bins);
    }
  });
  it("puts a low note at the bottom and a high one at the top", () => {
    for (const [hz, low, high] of [[60, 0, 3], [1000, 7, 10], [9000, 13, 15]] as const) {
      const s = quiet();
      s[Math.round(hz / (RATE / 2 / BINS))] = -10;
      const out = new Float32Array(BANDS);
      foldBands(s, RATE, out);
      const top = out.indexOf(Math.max(...out));
      expect(top).toBeGreaterThanOrEqual(low);
      expect(top).toBeLessThanOrEqual(high);
    }
  });
  it("makes silence and rubbish into nothing", () => {
    const out = new Float32Array(BANDS);
    for (const v of [-Infinity, Number.NaN, -200]) {
      foldBands(new Float32Array(BINS).fill(v), RATE, out);
      expect([...out].every((x) => x === 0)).toBe(true);
    }
    foldBands(new Float32Array(BINS).fill(40), RATE, out);
    expect([...out].every((x) => x <= 1)).toBe(true);
  });
  it("rises fast, falls slowly, and stays between 0 and 1", () => {
    const l = new Listener();
    const loud = new Float32Array(BANDS).fill(1);
    const none = new Float32Array(BANDS);
    for (let i = 0; i < 6; i++) l.hear(loud, 0, 1 / 60);
    const up = l.beat.bass;
    for (let i = 0; i < 6; i++) l.hear(none, 0, 1 / 60);
    expect(up).toBeGreaterThan(0.9);
    expect(l.beat.bass).toBeGreaterThan(0.4);
    for (let i = 0; i < 300; i++) l.hear(Float32Array.from({ length: BANDS }, (_, k) => ((i * 7 + k * 3) % 10) / 9), i / 9, 1 / 60);
    for (const v of [l.beat.pulse, l.beat.bass, l.beat.mid, l.beat.high, ...l.beat.bands]) expect(v >= 0 && v <= 1).toBe(true);
  });
  it("pulses on the beat", () => {
    expect(pulseAt(4)).toBe(1);
    expect(pulseAt(4.5)).toBeLessThan(0.2);
    expect(pulseAt(Number.NaN)).toBe(0);
  });
  it("can work a spectrum out from the score when there is no sound", () => {
    const score = new Score(CIRCUITS.canyon, 1);
    const [on, later] = [new Float32Array(BANDS), new Float32Array(BANDS)];
    imagine(score.at(0, racing), 0, on);
    imagine(score.at(0, racing), 0.3, later);
    expect(on[0]).toBeGreaterThan(0.8);
    expect(later[0]).toBeLessThan(on[0]! / 2);
  });
});

describe("the score", () => {
  it("stays in key on every circuit and lap", () => {
    for (const id of CIRCUIT_IDS) {
      const def = CIRCUITS[id];
      const score = new Score(def, def.seed);
      for (let lap = 0; lap < 3; lap++)
        for (let i = 0; i < 128; i++) {
          const s = score.at(i, { ...racing, lap });
          for (const n of [s.bass?.note, s.arp, ...(s.chord ?? [])]) if (n != null) expect(def.scale).toContain((((n - def.root) % 12) + 12) % 12);
        }
    }
  });
  it("gives each lap an acid line of its own and always the same one", () => {
    const [a, b] = [new Score(CIRCUITS.astral, 9), new Score(CIRCUITS.astral, 9)];
    expect(b.line(1)).toEqual(a.line(1));
    expect(a.line(1)).not.toEqual(a.line(0));
  });
  it("fills up with speed and breaks into a drop in Overdrive", () => {
    const score = new Score(CIRCUITS.canyon, 1);
    const hits = (m: Mood) => Array.from({ length: 64 }, (_, i) => score.at(i, m)).reduce((n, s) => n + (s.kick ? 1 : 0) + (s.snare ? 1 : 0) + (s.hat ? 1 : 0), 0);
    const [slow, fast, over] = [hits({ ...racing, speed: 0.1 }), hits(racing), hits({ ...racing, overdrive: true })];
    expect(fast).toBeGreaterThan(slow);
    expect(over).toBeGreaterThan(fast);
    expect(hits({ ...racing, scene: "grid", speed: 0 })).toBeLessThan(slow);
  });
  it("opens the acid filter with speed, drift and Overdrive, inside what an ear can bear", () => {
    const at = (m: Partial<Mood>) => acidCutoff({ ...racing, ...m });
    expect(at({ speed: 1 })).toBeGreaterThan(at({ speed: 0.3 }));
    expect(at({ drift: 3 })).toBeGreaterThan(at({ drift: 0 }));
    expect(at({ overdrive: true })).toBeGreaterThan(at({}));
    for (const speed of [-1, 0, 5]) for (const drift of [-2, 9]) expect(at({ speed, drift, overdrive: true })).toBeLessThanOrEqual(5200);
    expect(acidCutoff(calm())).toBeLessThan(600);
  });
});

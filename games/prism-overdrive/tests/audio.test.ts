import { chordAt, inKey, LiveSession, noteOf, type Playing } from "@demos/audio";
import { describe, expect, it } from "vitest";
import { bandEdges, foldBands, imagine, Listener, pulseAt } from "../src/audio/listener.ts";
import { acidCutoff, calm, type Hum, type Mood, Score } from "../src/audio/score.ts";
import { ACTS } from "../src/content/acts.ts";
import { BANDS } from "../src/content/beat.ts";
import { CIRCUIT_IDS, CIRCUITS } from "../src/content/circuits.ts";
import { tuneOf } from "../src/content/tune.ts";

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
    const score = new Score(tuneOf(CIRCUITS.canyon, 1));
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
      const score = new Score(tuneOf(def, def.seed));
      for (let lap = 0; lap < 3; lap++)
        for (let i = 0; i < 128; i++) {
          const s = score.at(i, { ...racing, lap });
          for (const n of [s.bass?.note, s.arp, ...(s.chord ?? [])]) if (n != null) expect(def.scale).toContain((((n - def.root) % 12) + 12) % 12);
        }
    }
  });
  it("gives each lap an acid line of its own and always the same one", () => {
    const [a, b] = [new Score(tuneOf(CIRCUITS.astral, 9)), new Score(tuneOf(CIRCUITS.astral, 9))];
    expect(b.line(1)).toEqual(a.line(1));
    expect(a.line(1)).not.toEqual(a.line(0));
  });
  it("fills up with speed and breaks into a drop in Overdrive", () => {
    const score = new Score(tuneOf(CIRCUITS.canyon, 1));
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

describe("the tune of a circuit", () => {
  it("is the one in the table on its own seed", () => {
    for (const id of CIRCUIT_IDS) {
      const { bpm, root, scale, chords, arp, groove, seed } = CIRCUITS[id];
      expect(tuneOf(CIRCUITS[id], seed)).toMatchObject({ bpm, root, scale, chords, arp, groove, seed });
    }
  });
  it("is another on every other seed, always the same one, and near the original", () => {
    const seen = new Set<string>();
    for (const id of CIRCUIT_IDS)
      for (let seed = 1; seed < 20; seed++) {
        const def = CIRCUITS[id];
        const tune = tuneOf(def, seed);
        expect(tuneOf(def, seed)).toEqual(tune);
        expect(Math.abs(tune.bpm - def.bpm)).toBeLessThanOrEqual(7);
        expect(tune.groove).toBe(def.groove);
        seen.add(`${tune.bpm} ${tune.root} ${tune.mode} ${tune.chords.join()} ${tune.motif.map(Number).join("")}`);
      }
    expect(seen.size).toBe(CIRCUIT_IDS.length * 19);
  });
});

describe("the score and the player", () => {
  const drive: Playing = { throttle: 1, brake: 0, drifting: false, engine: 0.9, chain: 0, gauge: 0.95 };
  const PRESSES = { 0: "accel", 3: "boost", 6: "brake", 11: "crystal", 16: "accel", 19: "boost", 22: "brake", 27: "ring" } as const satisfies Record<number, keyof typeof ACTS | "accel" | "brake">;
  const jam = (bars: number, playing: boolean, gauge = 0.95) => {
    const tune = tuneOf(CIRCUITS.canyon, CIRCUITS.canyon.seed);
    const session = new LiveSession(tune);
    for (let i = 0; i < bars * 16 * 8; i++) {
      session.update(15 / tune.bpm / 8, i / 32, { ...drive, gauge });
      const id = i % 8 === 0 && playing ? PRESSES[((i / 8) % 32) as keyof typeof PRESSES] : undefined;
      if (id === "accel" || id === "brake") session.looper.capture(id, i / 32, 0.9);
      else if (id) session.act(ACTS[id], 0.9);
    }
    return { session, score: new Score(tune) };
  };
  const bars = ({ session, score }: ReturnType<typeof jam>, from = 0, n = 64) => Array.from({ length: n }, (_, i) => score.at(from + i, racing, session.at(from + i)));

  it("plays the plain tune, but for the engine's room, when nobody presses anything", () => {
    const { session, score } = jam(4, false, 0);
    for (let i = 0; i < 64; i++) {
      const [bent, own] = [score.at(i, racing, session.at(i)), score.at(i, racing)];
      expect({ ...bent, groove: null, chord: null, bass: bent.bass && { ...bent.bass, loud: 1 } }).toEqual({ ...own, chord: null });
    }
  });
  it("makes way for the loop, answers it, and stays in key", () => {
    const set = jam(8, true, 0);
    const steps = bars(set, 128);
    const { tune } = set.score;
    const hits = steps.filter((s) => s.groove!.loop);
    expect(hits.length).toBeGreaterThan(10);
    expect(hits.every((s) => s.arp === null)).toBe(true);
    expect(steps.some((s) => s.groove!.answer !== null && s.arp === s.groove!.answer)).toBe(true);
    for (const s of steps) for (const n of [s.arp, s.bass?.note, s.groove!.loop?.midi, s.groove!.sub?.midi, ...(s.chord ?? [])]) if (n != null) expect(inKey(tune, n)).toBe(true);
  });
  it("keeps the acid line and the chords its own, whoever is playing", () => {
    const set = jam(8, true, 0);
    bars(set, 128).forEach((s, i) => {
      const own = set.score.at(128 + i, racing);
      expect(s.bass?.note).toBe(own.bass?.note);
      expect(s.kick).toBe(own.kick);
      if (own.chord) expect(s.chord!.slice(0, 3)).toEqual(own.chord);
    });
  });
  it("rolls into the drop, and breaks the drums when it lands", () => {
    const set = jam(7, true);
    expect(bars(set, 112, 16).some((s) => s.groove!.roll.hits > 0)).toBe(true);
    set.session.unleash();
    const fall = bars(set, 112, 16);
    expect(fall.filter((s) => s.groove!.sub).length).toBeGreaterThanOrEqual(4);
    expect(fall.filter((s) => s.kick).length).toBeGreaterThan(4);
  });
});

describe("the engine in the band", () => {
  const flat: Hum = { speed: 0.9, throttle: 1, brake: 0, drifting: false, tier: 0, boost: 0, airborne: false, draft: 0, still: false };
  const tunes = CIRCUIT_IDS.flatMap((id) => [CIRCUITS[id].seed, 7, 4242].map((seed) => tuneOf(CIRCUITS[id], seed)));
  const play = (tune: (typeof tunes)[number], hum: Hum | ((i: number) => Hum), n = 64) => {
    const score = new Score(tune);
    return Array.from({ length: n }, (_, i) => score.at(i, racing, null, typeof hum === "function" ? hum(i) : hum));
  };

  it("plays only notes of the bar's chord, on every circuit, seed and chord", () => {
    for (const tune of tunes) {
      const steps = play(tune, (i) => ({ ...flat, speed: (i % 23) / 22, drifting: i % 9 > 5, tier: i % 5, boost: i % 7 === 0 ? 1 : 0 }));
      expect(new Set(steps.map((_, i) => chordAt(tune, i))).size).toBeGreaterThan(2);
      steps.forEach(({ engine }, i) => {
        if (!engine) return;
        const chord = [0, 2, 4].map((k) => noteOf(tune, chordAt(tune, i) + k) % 12);
        for (const n of [engine.midi, engine.sub, ...(engine.top?.midi ?? [])]) if (n !== null) expect(chord).toContain(n % 12);
        expect((i % 16) + engine.length).toBeLessThanOrEqual(16);
      });
    }
  });
  it("starts every bar with the track, and leaves the sub to the bass line unless both are on the root", () => {
    for (const tune of tunes) {
      const steps = play(tune, flat);
      for (let i = 0; i < 64; i += 16) expect(steps[i]!.engine?.accent).toBe(true);
      const roots = steps.map((s, i) => !s.bass || (s.bass.note - noteOf(tune, chordAt(tune, i))) % 12 === 0);
      steps.forEach((s, i) => s.engine && expect(s.engine.sub !== null).toBe(roots[i]));
      expect(steps.filter((s) => s.engine?.sub).length).toBeGreaterThan(8);
    }
  });
  it("has a part of its own on each track", () => {
    const line = (t: (typeof tunes)[number]) => play(t, flat).map((s) => s.engine?.midi ?? "-").join(" ");
    expect(new Set(tunes.map(line)).size).toBe(tunes.length);
    expect(line(tunes[0]!)).toBe(line(tunes[0]!));
  });
  it("changes nothing else in the track, and rests when the race is not running", () => {
    const tune = tunes[0]!;
    const own = new Score(tune);
    play(tune, flat).forEach((s, i) => expect({ ...s, engine: null }).toEqual(own.at(i, racing)));
    expect(play(tune, { ...flat, still: true }).every((s) => s.engine === null)).toBe(true);
  });
  it("hands the lowest octave to a drop", () => {
    const tune = tunes[0]!;
    const session = new LiveSession(tune);
    session.update(1 / 60, 0, { throttle: 1, brake: 0, drifting: false, engine: 1, chain: 0, gauge: 1 });
    session.unleash();
    const score = new Score(tune);
    const steps = Array.from({ length: 16 }, (_, i) => score.at(i, racing, session.at(i), flat));
    expect(steps.some((s) => s.engine)).toBe(true);
    expect(steps.every((s) => !s.engine || s.engine.sub === null)).toBe(true);
  });
});

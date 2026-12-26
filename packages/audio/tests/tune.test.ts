import { describe, expect, it } from "vitest";
import { type ActionDef, BAR, chordAt, COMBAT_ACTIONS, EnginePart, type EngineRoom, type EngineState, gearOf, inKey, LATEST, liftOf, MODES, musicSeed, MusicalActionBus, noteOf, pocket, RACING_ACTIONS, subOf } from "../src/index.ts";

const seeds = Array.from({ length: 60 }, (_, i) => i * 97 + 1);

describe("MusicSeed", () => {
  it("gives the same track for the same seed, and takes words too", () => {
    expect(musicSeed(7)).toEqual(musicSeed(7));
    expect(musicSeed("Lucy")).toEqual(musicSeed("Lucy"));
    expect(musicSeed("Lucy")).not.toEqual(musicSeed("Lucie"));
  });
  it("gives different tracks different characters", () => {
    const tracks = seeds.map((s) => musicSeed(s));
    expect(new Set(tracks.map((t) => [t.bpm, t.root, t.mode, t.chords.join(), t.motif.map(Number).join("")].join("|"))).size).toBe(seeds.length);
    expect(new Set(tracks.map((t) => t.mode)).size).toBeGreaterThan(4);
    expect(musicSeed(7, { key: "a" }).motif).not.toEqual(musicSeed(7, { key: "b" }).motif);
  });
  it("stays inside what it is asked for", () => {
    for (const s of seeds) {
      const t = musicSeed(s, { bpm: [120, 124], root: [30, 33], modes: ["dorian"], groove: "broken" });
      expect(t.bpm).toBeGreaterThanOrEqual(120);
      expect(t.bpm).toBeLessThanOrEqual(124);
      expect(t.root).toBeGreaterThanOrEqual(30);
      expect(t.root).toBeLessThanOrEqual(33);
      expect([t.mode, t.groove]).toEqual(["dorian", "broken"]);
      expect(t.motif).toHaveLength(16);
      expect(t.motif.some(Boolean)).toBe(true);
    }
  });
  it("lets what was written by hand win, without moving the rest", () => {
    const [free, set] = [musicSeed(5), musicSeed(5, { authored: { bpm: 99, scale: MODES.lydian } })];
    expect(set).toEqual({ ...free, bpm: 99, scale: MODES.lydian, mode: "lydian" });
    expect(musicSeed(5, { authored: { scale: [0, 1, 4, 5, 7, 8, 11] } }).mode).toBe("custom");
  });
});

describe("harmony", () => {
  const t = musicSeed(3);
  it("walks the scale past the octave both ways", () => {
    expect(noteOf(t, 7)).toBe(t.root + 12);
    expect(noteOf(t, -7)).toBe(t.root - 12);
    for (let d = -20; d < 20; d++) expect(inKey(t, noteOf(t, d, 1))).toBe(true);
  });
  it("changes chord once a bar and comes round", () => {
    expect(chordAt(t, 15)).toBe(t.chords[0]);
    expect(chordAt(t, 16)).toBe(t.chords[1]);
    expect(chordAt(t, 64)).toBe(t.chords[0]);
  });
  it("turns a ratio into steps of the scale", () => {
    expect([1, 2, 0.5, 0, 1.5].map((r) => liftOf(t, r))).toEqual([0, 7, -7, 0, 4]);
  });
});

describe("MusicalActionBus", () => {
  const all: Record<string, ActionDef> = { ...RACING_ACTIONS, ...COMBAT_ACTIONS };
  it("tunes every racing and combat action to the scale, on every seed", () => {
    for (const s of seeds) {
      const t = musicSeed(s);
      const bus = new MusicalActionBus(t, all);
      for (const id of Object.keys(all)) for (let i = 0; i < 8; i++) for (const n of bus.plan(id, i * 1.37, 1, i - 3).notes) expect(inKey(t, n)).toBe(true);
    }
  });
  it("plays notes of the chord of the moment", () => {
    const t = musicSeed(4);
    const bus = new MusicalActionBus(t, all);
    for (const bar of [0, 1, 2, 3]) expect(bus.plan("impact", bar * 4 + 0.01).notes[0]).toBe(noteOf(t, t.chords[bar]!, 1));
  });
  it("tunes to the next chord when it waits for the bar line", () => {
    const t = musicSeed(4);
    const plan = new MusicalActionBus(t, all).plan("explosion", 4 - 0.02);
    expect(plan.delay).toBeGreaterThan(0);
    expect(plan.notes[0]).toBe(noteOf(t, t.chords[1]!, 0));
  });
  it("walks through its notes when it fires quickly", () => {
    const t = musicSeed(4);
    const bus = new MusicalActionBus(t, all);
    const run = Array.from({ length: 6 }, () => bus.plan("burst", 0).notes);
    expect(run.every((n) => n.length === 1)).toBe(true);
    expect(new Set(run.flat()).size).toBeGreaterThan(3);
  });
  it("waits for the grid only when it is close, and never longer than it may", () => {
    for (const bpm of [80, 124, 140, 175])
      for (const { grid, late } of Object.values(all))
        for (let b = 0; b < 4; b += 0.013) {
          const wait = pocket(b, bpm, grid, late);
          expect(wait).toBeGreaterThanOrEqual(0);
          expect(wait * 1000).toBeLessThanOrEqual(Math.min(late, LATEST) + 1e-9);
          if (!wait) continue;
          const steps = ((b + (wait * bpm) / 60) * 4) / grid;
          expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
        }
    expect(pocket(1, 120, 0.5, 30)).toBe(0);
    expect(pocket(0.9, 120, 1, 0)).toBe(0);
    expect(pocket(Number.NaN, 120, 1, 30)).toBe(0);
    // A table that asks for too much is held to the limit.
    expect(pocket(0.76, 60, 4, 900)).toBe(0);
  });
});

describe("the engine's part", () => {
  const idle: EngineState = { rpm: 0, throttle: 0, brake: 0, load: 0, boost: 0, charge: 0, slip: 0, airborne: false, still: false };
  const flat: EngineState = { ...idle, rpm: 1, throttle: 1 };
  const line = (seed: number, s: Partial<EngineState>, n = 64, room?: EngineRoom) => {
    const part = new EnginePart(musicSeed(seed));
    return Array.from({ length: n }, (_, i) => part.at(i, { ...idle, ...s }, room));
  };
  const count = (notes: readonly unknown[]) => notes.filter(Boolean).length;

  it("plays only notes of the chord that is sounding, in every layer, for every seed", () => {
    for (const seed of seeds) {
      const t = musicSeed(seed);
      const part = new EnginePart(t);
      for (let i = 0; i < 64; i++) {
        const note = part.at(i, { ...flat, rpm: (i % 17) / 16, throttle: (i % 5) / 4, charge: (i % 6) / 5, boost: i % 3 ? 0 : 1 });
        if (!note) continue;
        const chord = [0, 2, 4].map((k) => noteOf(t, chordAt(t, i) + k) % 12);
        for (const n of [note.midi, note.sub, ...(note.top?.midi ?? [])]) if (n !== null) expect(chord).toContain(n % 12);
      }
    }
  });
  it("starts each bar, and lets no note ring on into the next chord or the next note", () => {
    for (const seed of seeds)
      for (const s of [idle, { ...idle, throttle: 0.4, rpm: 0.4 }, flat]) {
        const notes = line(seed, s);
        notes.forEach((n, i) => {
          if (i % BAR === 0) expect(n).not.toBeNull();
          if (!n) return;
          expect(Number.isInteger(n.length) && n.length > 0).toBe(true);
          expect((i % BAR) + n.length).toBeLessThanOrEqual(BAR);
          for (let k = 1; k < n.length; k++) expect(notes[i + k]).toBeNull();
        });
      }
  });
  it("gives each seed a rhythm and line of its own, and always the same one", () => {
    const of = (seed: number) => line(seed, { rpm: 0.7, throttle: 0.6 }).map((n) => (n ? n.midi : "-")).join(" ");
    expect(new Set(seeds.map(of)).size).toBe(seeds.length);
    expect(of(9)).toBe(of(9));
  });
  it("gets busier, louder and brighter with the throttle, and thins out under the brake", () => {
    for (const seed of seeds) {
      const [low, high, braked] = [line(seed, idle), line(seed, flat), line(seed, { ...flat, brake: 1 })];
      expect(count(low)).toBeLessThan(count(high));
      expect(count(braked)).toBeLessThan(count(high));
      expect(high[0]!.strength).toBeGreaterThan(low[0]!.strength);
      expect(high[0]!.cutoff).toBeGreaterThan(low[0]!.cutoff * 2);
      expect(braked[0]!.cutoff).toBeLessThan(high[0]!.cutoff);
      expect(line(seed, { ...flat, load: 1, boost: 1 })[0]!.cutoff).toBeLessThan(6000);
      // More throttle adds notes between the ones already there. It never moves them.
      low.forEach((n, i) => n && expect(high[i]).not.toBeNull());
    }
  });
  it("climbs the chord with the revs, but only on a beat", () => {
    const pitch = [0, 0.25, 0.5, 0.7, 0.95].map((rpm) => line(6, { rpm }, 1)[0]!.midi);
    expect([...pitch].sort((a, b) => a - b)).toEqual(pitch);
    expect(new Set(pitch).size).toBe(5);
    for (const seed of seeds) {
      const [part, low, high] = [new EnginePart(musicSeed(seed)), line(seed, { ...flat, rpm: 0.05 }, 16), line(seed, flat, 16)];
      for (let i = 0; i < 16; i++) {
        // The revs jump on the second sixteenth, and are heard from the fifth.
        const midi = part.at(i, { ...flat, rpm: i < 1 ? 0.05 : 1 })?.midi;
        if (midi === undefined) continue;
        if (i < 4) expect(midi).toBeLessThanOrEqual(low[0]!.midi);
        else expect(midi).toBe(high[i]!.midi);
      }
    }
    let gear = 1;
    const seen = Array.from({ length: 40 }, (_, i) => (gear = gearOf(0.4 + (i % 2 ? 0.01 : -0.01), gear)));
    expect(new Set(seen).size).toBe(1);
    expect(gearOf(0.5, 1)).toBe(2);
    expect(gearOf(5, 0)).toBe(4);
  });
  it("answers a pedal on the very next sixteenth, once", () => {
    const part = new EnginePart(musicSeed(6));
    const quiet = line(6, idle).findIndex((n, i) => i > 0 && !n);
    for (let i = 0; i < quiet; i++) part.at(i, idle);
    part.press("accel");
    expect(part.at(quiet, idle)).toMatchObject({ accent: true });
    expect(count(Array.from({ length: BAR }, (_, i) => part.at(BAR + i, idle)))).toBe(count(line(6, idle, BAR)));
    const [a, b] = [new EnginePart(musicSeed(6)), new EnginePart(musicSeed(6))];
    b.press("brake");
    expect(b.at(0, flat)!.midi).toBeLessThan(a.at(0, flat)!.midi);
  });
  it("puts the root in the sub, low enough to feel, unless the low end is taken", () => {
    const t = musicSeed(6);
    const root = noteOf(t, chordAt(t, 0));
    for (const n of line(6, flat)) {
      if (!n) continue;
      expect(n.sub).toBeGreaterThanOrEqual(26);
      expect(n.sub).toBeLessThan(38);
    }
    const under = (room: EngineRoom) => line(6, flat, 1, room)[0]!;
    expect(under({ bass: root + 12 }).sub).toBe(subOf(root));
    expect(under({ bass: root + 3 }).sub).toBeNull();
    expect(under({ sub: false }).sub).toBeNull();
    expect(under({ loud: 0.5 }).strength).toBeLessThan(under({}).strength * 0.6);
    expect(subOf(26)).toBe(26);
    expect(subOf(25)).toBe(37);
  });
  it("sings on top with boost, charge, tow or choir, higher as the charge grows, and rests when still", () => {
    expect(line(6, flat, 1)[0]!.top).toBeNull();
    for (const k of ["boost", "charge", "slip", "choir"] as const) expect(line(6, { ...flat, [k]: 1 }, 1)[0]!.top!.strength).toBeGreaterThan(0.2);
    expect(line(6, { charge: 1 }, 1)[0]!.top!.midi[0]).toBeGreaterThan(line(6, { charge: 0.3 }, 1)[0]!.top!.midi[0]);
    expect(count(line(6, { ...flat, boost: 1, still: true }))).toBe(0);
  });
});

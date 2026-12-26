import { describe, expect, it } from "vitest";
import { ActionAdaptiveState, ActionPhraseLooper, BuildAndDrop, COMBAT_ACTIONS, inKey, LiveSession, musicSeed, noteOf, type PhraseAction, type Playing, PHRASE_ACTIONS, RACING_ACTIONS } from "../src/index.ts";

const tune = musicSeed(1968);
const DT = 1 / 60;
const BPM = 120;
const perTick = (DT * BPM) / 60;
type Press = readonly [step: number, action: PhraseAction];

/** On the beat and off it, with three kinds of press and room to breathe. */
const GROOVE: Press[] = [[0, "accel"], [3, "shoot"], [6, "brake"], [10, "shoot"], [12, "accel"], [16, "accel"], [19, "shoot"], [22, "brake"], [27, "shatter"]];

/** Plays a two-bar pattern over and over. `late` moves each press off the grid, in sixteenths. */
function play(pattern: readonly Press[], bars = 8, late: (n: number) => number = () => 0) {
  const looper = new ActionPhraseLooper(tune);
  let n = 0;
  for (let lap = 0; lap < bars / 2; lap++) for (const [step, action] of pattern) looper.capture(action, Math.max(0, lap * 32 + step + late(n++)) / 4, 0.9);
  looper.advance(bars * 4 - 0.01);
  return looper;
}
/** An even scatter that repeats exactly, from -0.5 to 0.5. */
const sloppy = (n: number) => ((n * 0.618034) % 1) - 0.5;

describe("ActionPhraseLooper: capture", () => {
  it("puts a press on the nearest sixteenth", () => {
    const l = new ActionPhraseLooper(tune);
    expect(l.capture("accel", 1.02)).toBe(4);
    expect(l.capture("shoot", 1.49)).toBe(6);
    expect(l.capture("brake", 7.95)).toBe(0);
    expect(l.shape.occupiedSteps).toEqual([0, 4, 6]);
  });
  it("keeps one bar or two", () => {
    const [one, two] = [new ActionPhraseLooper(tune, { bars: 1 }), new ActionPhraseLooper(tune, { bars: 2 })];
    expect([one.length, two.length]).toEqual([16, 32]);
    expect(one.capture("accel", 5)).toBe(4);
    expect(two.capture("accel", 5)).toBe(20);
  });
  it("plays a press back when the loop comes round, not on top of itself", () => {
    const l = new ActionPhraseLooper(tune);
    l.capture("shoot", 1, 0.8);
    expect(l.noteAt(4)).toBeNull();
    l.advance(2);
    expect(l.noteAt(4)).not.toBeNull();
    l.advance(8.5);
    expect(l.noteAt(36)).toMatchObject({ action: "shoot" });
    expect(l.noteAt(37)).toBeNull();
  });
  it("plays it for a band whose clock is whole loops away", () => {
    const l = new ActionPhraseLooper(tune);
    l.capture("shoot", 1, 0.8);
    l.advance(8.5);
    expect(l.noteAt(36 + 32 * 50)).toEqual(l.noteAt(36));
  });
  it("chooses notes from the chord, and the same ones every time", () => {
    for (const action of PHRASE_ACTIONS)
      for (let i = 0; i < 32; i++) {
        const [a, b] = [new ActionPhraseLooper(tune), new ActionPhraseLooper(tune)];
        for (const l of [a, b]) {
          l.capture(action, i / 4, 1);
          l.advance(9 + i / 4);
        }
        const note = a.noteAt(i + 32)!;
        expect([0, 2, 4, 7, 9, 11, 14, -3]).toContain(note.degree);
        expect(inKey(tune, a.midiAt(note, i + 32))).toBe(true);
        expect(b.noteAt(i + 32)).toEqual(note);
      }
  });
  it("sings another tune on another seed", () => {
    const sing = (seed: number) => {
      const l = new ActionPhraseLooper(musicSeed(seed));
      for (let i = 0; i < 32; i += 3) l.capture("shoot", i / 4, 1);
      l.advance(8.2);
      return Array.from({ length: 16 }, (_, i) => l.noteAt(32 + i)?.degree ?? null);
    };
    expect(sing(1)).toEqual(sing(1));
    expect(new Set([1, 2, 3, 4, 5].map((s) => sing(s).join())).size).toBeGreaterThan(1);
  });
});

describe("ActionPhraseLooper: change", () => {
  it("fades bar by bar and then lets go", () => {
    const l = new ActionPhraseLooper(tune, { keep: 0.5, floor: 0.2 });
    l.capture("accel", 0, 1);
    const left = [1, 2, 3].map((bar) => {
      l.advance(bar * 4);
      return l.shape.phraseEnergy;
    });
    expect(left[1]).toBeCloseTo(left[0]! / 2, 6);
    expect(left[2]).toBe(0);
    expect(l.shape.occupiedSteps).toEqual([]);
  });
  it("fades the same whether time runs in small steps or one jump", () => {
    const [a, b] = [play(GROOVE), play(GROOVE)];
    for (let t = 32; t <= 44; t += 0.1) a.advance(t);
    a.advance(44);
    b.advance(44);
    expect(a.shape).toEqual(b.shape);
    expect(a.grooveQuality).toBeCloseTo(b.grooveQuality, 1);
  });
  it("takes a louder press over an old one, and keeps the old one from a softer", () => {
    const left = (velocity: number) => {
      const l = new ActionPhraseLooper(tune);
      l.capture("accel", 0, 0.6);
      l.capture("brake", 0.02, velocity);
      l.advance(8.9);
      return l.noteAt(32)?.action;
    };
    expect([left(0.3), left(0.9)]).toEqual(["accel", "brake"]);
  });
  it("grows when the same thing is played in the same place", () => {
    const l = new ActionPhraseLooper(tune);
    l.capture("accel", 0, 0.6);
    expect(l.shape.accentMask[0]).toBe(false);
    l.capture("accel", 8, 0.6);
    expect(l.shape.accentMask[0]).toBe(true);
  });
  it("deduplicates simultaneous same-step captures without adding spam pressure", () => {
    const [single, burst] = [new ActionPhraseLooper(tune), new ActionPhraseLooper(tune)];
    const pattern: Press[] = [[0, "accel"], [3, "shoot"], [6, "hit"], [10, "pickup"], [16, "brake"], [20, "pickup"]];
    for (const [step, action] of pattern) {
      single.capture(action, step / 4, 0.85);
      burst.capture(action, step / 4, 0.85);
      if (action === "pickup") for (let echo = 0; echo < 5; echo++) burst.capture("pickup", step / 4, 0.85);
    }
    single.advance(8.2);
    burst.advance(8.2);
    expect(burst.loopScore.spam).toBe(single.loopScore.spam);
    expect(burst.loopScore.total).toBeCloseTo(single.loopScore.total, 6);
    expect(burst.noteAt(32 + 10)).toEqual(single.noteAt(32 + 10));
  });
  it("never crowds a bar, and loses the weakest first", () => {
    const l = new ActionPhraseLooper(tune, { most: 4 });
    [0.9, 0.3, 0.8, 0.7, 0.9, 0.9].forEach((v, i) => l.capture("shoot", (i * 2) / 4, v));
    expect(l.shape.occupiedSteps).toHaveLength(4);
    expect(l.shape.occupiedSteps).not.toContain(2);
    expect(l.shape.occupiedSteps).toContain(10);
  });
  it("is the same loop for the same presses", () => {
    const [a, b] = [play(GROOVE, 8, sloppy), play(GROOVE, 8, sloppy)];
    expect([a.shape, a.loopScore, a.grooveQuality]).toEqual([b.shape, b.loopScore, b.grooveQuality]);
  });
  it("ignores time that runs backwards", () => {
    const l = play(GROOVE);
    const was = l.shape;
    l.advance(1);
    expect(l.shape).toEqual(was);
  });
});

describe("ActionPhraseLooper: mask", () => {
  it("splits the loop into the player's steps, pockets, and a breath before each hit", () => {
    const { shape } = play([[0, "accel"], [4, "shoot"], [5, "brake"]], 2);
    expect(shape.occupiedSteps).toEqual([0, 4, 5]);
    expect(shape.openPocketSteps).toEqual([1, 2, ...Array.from({ length: 25 }, (_, i) => i + 6)]);
    expect(shape.density).toBeCloseTo(3 / 32);
    expect(shape.accentMask).toHaveLength(32);
  });
  it("is all pocket when nobody has played", () => {
    const { shape } = new ActionPhraseLooper(tune);
    expect(shape.openPocketSteps).toHaveLength(32);
    expect([shape.density, shape.phraseEnergy]).toEqual([0, 0]);
  });
});

describe("the groove scorer", () => {
  const mash: Press[] = Array.from({ length: 32 }, (_, i) => [i, "shoot"]);

  it("likes a tight, mixed, roomy loop best", () => {
    const { loopScore: s } = play(GROOVE);
    expect(s.total).toBeGreaterThan(0.75);
    expect(s).toMatchObject({ spam: 0, tightness: 1 });
  });
  it("marks down loose timing", () => {
    expect(play(GROOVE, 8, sloppy).loopScore.total).toBeLessThan(play(GROOVE).loopScore.total * 0.6);
    // A human hand, some 10 ms off at 120 beats a minute, loses next to nothing.
    expect(play(GROOVE, 8, (n) => sloppy(n) * 0.16).loopScore.total).toBeGreaterThan(0.7);
  });
  it("marks down one button, and a loop with every hit on the beat", () => {
    const one = GROOVE.map(([s]): Press => [s, "shoot"]);
    const square = GROOVE.map(([, a], i): Press => [Math.floor((i * 32) / GROOVE.length / 4) * 4, a]);
    expect(play(one).loopScore).toMatchObject({ variety: 0 });
    expect(play(one).loopScore.total).toBeLessThan(play(GROOVE).loopScore.total - 0.15);
    expect(play(square).loopScore.syncopation).toBe(0);
  });
  it("gives mashing next to nothing, however well timed", () => {
    expect(play(mash).loopScore.spam).toBe(1);
    expect(play(mash).loopScore.total).toBe(0);
    expect(play(mash.map(([s], i): Press => [s, PHRASE_ACTIONS[i % 3]!])).grooveQuality).toBeLessThan(0.15);
  });
  it("gives nothing for a press or two", () => {
    expect(play([[0, "accel"], [6, "shoot"]]).loopScore.total).toBe(0);
    expect(new ActionPhraseLooper(tune).grooveQuality).toBe(0);
  });
  it("climbs while the loop is held and drains when the player stops", () => {
    const l = play(GROOVE);
    const held = l.grooveQuality;
    expect(held).toBeGreaterThan(play(GROOVE, 2).grooveQuality);
    expect(held).toBeGreaterThan(0.6);
    l.advance(32 + 40);
    expect(l.grooveQuality).toBeLessThan(0.1);
  });
  it("stays between 0 and 1 whatever is thrown at it", () => {
    const l = new ActionPhraseLooper(tune);
    for (let i = 0; i < 2000; i++) {
      l.capture(PHRASE_ACTIONS[(i * 7) % 6]!, i * 0.137 * (1 + (i % 5)), (i % 11) / 5 - 0.5);
      for (const v of [l.grooveQuality, ...Object.values(l.loopScore), l.shape.density, l.shape.phraseEnergy]) expect(v >= 0 && v <= 1).toBe(true);
    }
  });
});

describe("BuildAndDrop", () => {
  /** Runs for some beats with a steady loop and gauge. */
  const run = (d: BuildAndDrop, from: number, beats: number, groove: number, gauge: number) => {
    const phases = new Set<string>();
    let t = from;
    for (; t < from + beats; t += perTick) {
      d.update(DT, t, groove, gauge);
      phases.add(d.phase);
    }
    return { t, phases };
  };

  it("winds up through build to peak, then breaks by itself on a first beat", () => {
    const d = new BuildAndDrop();
    const { phases } = run(d, 0, 7.9, 1, 1);
    expect([...phases]).toEqual(["rest", "build", "peak"]);
    let t = 7.9;
    while (d.phase !== "drop" && t < 30) d.update(DT, (t += perTick), 1, 1);
    expect(d.phase).toBe("drop");
    expect(t % 4).toBeLessThan(perTick * 2);
    expect(d.strength).toBeGreaterThan(0.85);
  });
  it("needs the loop and the gauge together", () => {
    for (const [groove, gauge] of [[0, 1], [1, 0], [0.1, 0.4]] as const) {
      const d = new BuildAndDrop();
      expect([...run(d, 0, 40, groove, gauge).phases]).toEqual(["rest"]);
      expect(d.drops).toBe(0);
    }
  });
  it("drops at once when the boost is fired, harder after a longer build", () => {
    const [cold, hot] = [new BuildAndDrop(), new BuildAndDrop()];
    cold.update(DT, 1, 0, 0);
    run(hot, 0, 8, 1, 0.9);
    expect([cold.fire(1), hot.fire(8)]).toEqual([true, true]);
    expect(cold.drop).toBeCloseTo(0.45);
    expect(hot.drop).toBeGreaterThan(0.7);
    expect(hot.build).toBe(0);
  });
  it("lets a lesser boost off only near the top", () => {
    const d = new BuildAndDrop();
    run(d, 0, 2, 1, 0.5);
    expect(d.fire(2, 0.7)).toBe(false);
    expect(d.drops).toBe(0);
  });
  it("lasts two bars, cannot be fired again inside them, and then rests", () => {
    const d = new BuildAndDrop();
    d.update(DT, 4, 0, 0);
    d.fire(4);
    run(d, 4, 7.9, 0, 0);
    expect(d.phase).toBe("drop");
    expect(d.fire(11.9)).toBe(false);
    run(d, 11.9, 0.3, 0, 0);
    expect([d.phase, d.drop, d.drops]).toEqual(["rest", 0, 1]);
  });
  it("does not break again and again on a gauge nobody spends", () => {
    const d = new BuildAndDrop();
    run(d, 0, 400, 1, 1);
    expect([d.drops, d.phase]).toEqual([1, "build"]);
    run(d, 400, 2, 1, 0.1);
    run(d, 402, 40, 1, 1);
    expect(d.drops).toBe(2);
  });
  it("rolls faster as it climbs, and stops for the drop", () => {
    const d = new BuildAndDrop();
    const hits = (build: number) => {
      d.build = build;
      return Array.from({ length: 16 }, (_, i) => d.rollAt(i)).reduce<number>((a, b) => a + b, 0);
    };
    expect([0.2, 0.5, 0.7, 0.85, 0.95].map(hits)).toEqual([0, 4, 8, 16, 32]);
    d.fire(0);
    expect(hits(1)).toBe(0);
  });
});

describe("ActionAdaptiveState", () => {
  const none = { phraseEnergy: 0, density: 0 };
  const settle = (s: ActionAdaptiveState, drive: { engine: number; chain: number }, phrase: { phraseEnergy: number; density: number } = none, seconds = 1) => {
    for (let t = 0; t < seconds; t += DT) s.update(DT, drive, phrase);
    return { ...s.now };
  };
  it("leaves the track alone when nobody plays", () => {
    expect(Object.values(settle(new ActionAdaptiveState(), { engine: 0, chain: 0 })).every((v) => v === 0)).toBe(true);
  });
  it("answers a loop, and leaves a crowded one alone", () => {
    const s = (density: number) => settle(new ActionAdaptiveState(), { engine: 0.5, chain: 0 }, { phraseEnergy: 0.9, density }).answer;
    expect(s(0.25)).toBeGreaterThan(0.4);
    expect(s(0.8)).toBeLessThan(0.05);
  });
  it("ducks for the engine, opens for a chain and fades after shots", () => {
    const s = new ActionAdaptiveState();
    expect(settle(s, { engine: 1, chain: 0 }).duck).toBeGreaterThan(0.4);
    expect(settle(new ActionAdaptiveState(), { engine: 0, chain: 1 }).cutoff).toBeGreaterThan(0.6);
    for (let i = 0; i < 10; i++) s.hit(COMBAT_ACTIONS.shot);
    const loud = s.energy.fire;
    settle(s, { engine: 0, chain: 0 }, none, 6);
    expect(loud).toBe(1);
    expect(s.energy.fire).toBeLessThan(0.01);
    expect(s.now.cutoff).toBeLessThan(0.05);
  });
  it("moves smoothly and stays in bounds under fire", () => {
    const s = new ActionAdaptiveState();
    let last = { ...s.now };
    for (let i = 0; i < 1200; i++) {
      if (i % 3 === 0) s.hit(i % 2 ? COMBAT_ACTIONS.explosion : RACING_ACTIONS.warp, 3);
      s.update(DT, { engine: i % 2, chain: i % 5 ? 1 : 0 }, { phraseEnergy: 1, density: 0.2 });
      for (const k of Object.keys(last) as (keyof typeof last)[]) {
        const top = k === "cutoff" ? 1.2 : k === "q" ? 4 : 1;
        expect(s.now[k]).toBeGreaterThanOrEqual(0);
        expect(s.now[k]).toBeLessThanOrEqual(top);
        expect(Math.abs(s.now[k] - last[k])).toBeLessThan(top * 0.11);
      }
      last = { ...s.now };
    }
  });
});

describe("LiveSession", () => {
  const still: Playing = { throttle: 1, brake: 0, drifting: false, engine: 0.8, chain: 0, gauge: 0 };
  /** Plays the groove for some bars, with the gauge as given. */
  const jam = (bars: number, gauge: number, seed = 1968) => {
    const s = new LiveSession(musicSeed(seed));
    let step = -1;
    for (let b = 0; b < bars * 4; b += perTick) {
      s.update(DT, b, { ...still, gauge });
      const now = Math.floor(b * 4);
      if (now === step) continue;
      step = now;
      const press = GROOVE.find(([at]) => at === step % 32);
      if (press) s.act({ ...RACING_ACTIONS.boost, phrase: press[1] }, 0.9);
    }
    return s;
  };
  const bar = (s: LiveSession, from: number, n = 32) => Array.from({ length: n }, (_, i) => s.at(from + i));

  it("hears a surge, a brake and a drift once each", () => {
    const s = new LiveSession(tune);
    const go = (b: number, p: Partial<Playing>) => s.update(DT, b, { ...still, ...p });
    expect(go(0.1, {})).toEqual([]);
    expect(go(0.2, { throttle: 0.4 })).toEqual([]);
    expect(go(0.3, { throttle: 0 })).toEqual([]);
    expect(go(0.4, {})).toEqual(["accel"]);
    expect(go(0.5, { brake: 1 })).toEqual(["brake"]);
    expect(go(0.6, { brake: 1 })).toEqual([]);
    expect(go(1, { drifting: true })).toEqual(["brake"]);
    expect(s.looper.shape.occupiedSteps).toEqual([2, 4]);
  });
  it("bends the track round the loop: quieter under the hits, answers in the gaps", () => {
    const s = jam(8, 0);
    const steps = bar(s, 128, 128);
    const { occupiedSteps, openPocketSteps } = s.looper.shape;
    steps.forEach((g, i) => {
      if (occupiedSteps.includes(i % 32)) expect(g.hat).toBeLessThan(0.8);
      else expect(g.hat).toBe(1);
      if (g.answer !== null) expect(openPocketSteps).toContain(i % 32);
      if (g.answer !== null) expect(inKey(tune, g.answer)).toBe(true);
    });
    expect(steps.filter((g) => g.answer !== null).length).toBeGreaterThan(5);
  });
  it("gives the same bar for the same play, and another on another seed", () => {
    expect(bar(jam(6, 0.5), 96)).toEqual(bar(jam(6, 0.5), 96));
    expect(bar(jam(6, 0.5), 96)).not.toEqual(bar(jam(6, 0.5, 77), 96));
  });
  it("changes nothing when nobody plays", () => {
    const s = new LiveSession(tune);
    s.update(DT, 1, { ...still, engine: 0 });
    for (const g of bar(s, 0)) expect(g).toMatchObject({ loop: null, answer: null, bass: 1, hat: 1, roll: { hits: 0 }, sub: null });
  });
  it("goes from a held loop and a full gauge to an ultra-bass drop on the root", () => {
    const s = jam(7, 0.97);
    expect(s.drop.phase).not.toBe("rest");
    expect(bar(s, 112, 16).some((g) => g.roll.hits > 0)).toBe(true);
    expect(s.unleash()).toBe(true);
    const drop = bar(s, 112);
    expect(drop[0]!.sub).toMatchObject({ long: true, octave: 12 });
    expect(Math.abs(drop[0]!.sub!.midi - noteOf(tune, tune.chords[3]!)) % 12).toBe(0);
    expect(drop.every((g) => g.roll.hits === 0)).toBe(true);
  });
  it("lets a small boost set it off only when it is wound up", () => {
    expect(jam(4, 0).spark()).toBe(false);
    const s = jam(7, 0.9);
    expect(s.drop.build).toBeGreaterThan(0.7);
    expect(s.spark()).toBe(true);
  });
  it("records combat impacts and item pickups into the loop and replays them next cycle", () => {
    const s = new LiveSession(tune);
    s.update(DT, 0, { ...still, throttle: 0 });
    s.update(DT, 0.25, { ...still, throttle: 1 });
    s.update(DT, 0.75, still);
    s.act(COMBAT_ACTIONS.shot, 0.8);
    s.update(DT, 1.25, still);
    s.act(COMBAT_ACTIONS.impact, 0.95);
    s.update(DT, 2, still);
    s.act(RACING_ACTIONS.pickup, 0.85);
    s.update(DT, 8.5, still);
    const replayed = bar(s, 32, 32)
      .map((g) => g.loop?.action)
      .filter((a): a is PhraseAction => a !== undefined);
    expect(replayed).toEqual(expect.arrayContaining(["accel", "shoot", "hit", "pickup"]));
  });
});

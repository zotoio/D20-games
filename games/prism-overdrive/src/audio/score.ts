import { clamp01, SeededRng } from "@demos/core";
import type { CircuitDef } from "../content/circuits.ts";

/** What the race feels like. The view fills it in, and the score answers. */
export interface Mood {
  scene: "title" | "grid" | "run" | "over";
  /** 0 to 1. */
  speed: number;
  /** Drift tier plus the share of the way to the next one, 0 to 4. */
  drift: number;
  overdrive: boolean;
  lap: number;
  laps: number;
}
export const calm = (): Mood => ({ scene: "title", speed: 0, drift: 0, overdrive: false, lap: 0, laps: 3 });

export interface Step {
  kick: number;
  snare: number;
  hat: number;
  /** The hat rings on. */
  open: boolean;
  bass: { note: number; accent: boolean; slide: boolean; long: boolean } | null;
  arp: number | null;
  chord: readonly number[] | null;
}

interface AcidNote {
  degree: number;
  octave: number;
  accent: boolean;
  slide: boolean;
}

const BAR = 16;
const FOUR = { kick: "x...x...x...x...", snare: "....x.......x...", hat: "..x...x...x...x." };
const BROKEN = { kick: "x.....x...x.....", snare: "....x.......x..x", hat: "x.x.x.x.x.x.x.x." };
const DROP = { kick: "x.x...x...x..x..", snare: "....x..x.x..x.xx", hat: "xxxxxxxxxxxxxxxx" };
const GROOVES = { four: FOUR, broken: BROKEN };
const hit = (row: string, i: number) => row[i] === "x";

/** The tune. It is all decided here from the circuit, the seed and the mood, so it can be tested without a speaker. */
export class Score {
  private readonly def: CircuitDef;
  private readonly seed: number;
  private readonly acid = new Map<number, readonly (AcidNote | null)[]>();

  constructor(def: CircuitDef, seed: number) {
    this.def = def;
    this.seed = seed;
  }

  /** A note of the scale as a MIDI number. Degrees may run past the octave, either way. */
  note(degree: number, octave = 0): number {
    const { scale, root } = this.def;
    const n = scale.length;
    return root + 12 * (octave + Math.floor(degree / n)) + scale[((degree % n) + n) % n]!;
  }

  /** The acid line. Each lap has its own. */
  line(lap: number): readonly (AcidNote | null)[] {
    const have = this.acid.get(lap);
    if (have) return have;
    const rng = new SeededRng(this.seed).fork(`acid/${lap}`);
    const degrees = [0, 0, 0, 0, 2, 4, 6, 3];
    const made = Array.from({ length: BAR }, (_, i) =>
      i !== 0 && rng.chance(i % 4 === 0 ? 0.12 : 0.26) ? null : { degree: i === 0 ? 0 : rng.pick(degrees), octave: rng.chance(0.24) ? 1 : 0, accent: i % 4 === 2 ? rng.chance(0.5) : rng.chance(0.2), slide: rng.chance(0.28) },
    );
    this.acid.set(lap, made);
    return made;
  }

  /** What sounds on one sixteenth, counted from the start of the tune. */
  at(step: number, mood: Mood): Step {
    const { def } = this;
    const i = step % BAR;
    const bar = Math.floor(step / BAR);
    const root = def.chords[bar % def.chords.length]!;
    const quiet = mood.scene === "title" || mood.scene === "over";
    const grid = mood.scene === "grid";
    const last = mood.lap >= mood.laps - 1 && mood.scene === "run";
    const drums = mood.overdrive ? DROP : GROOVES[def.groove];
    const drive = clamp01(mood.speed + mood.drift * 0.12 + (last ? 0.2 : 0));
    const n = this.line(Math.max(0, mood.lap))[i];
    const chordOf = (k: number) => this.note(root + [0, 2, 4, 7][k]!, 2);
    const arp = def.arp[step % def.arp.length]!;
    return {
      kick: grid ? 0 : hit(drums.kick, i) ? (quiet ? 0.6 : 1) : 0,
      snare: quiet || grid || drive < 0.3 ? 0 : hit(drums.snare, i) ? 0.85 : last && i === 15 ? 0.4 : 0,
      hat: quiet && bar % 4 < 2 ? 0 : hit(drums.hat, i) ? (i % 4 === 2 ? 0.8 : 0.4) : drive > 0.75 && i % 2 === 1 ? 0.22 : 0,
      open: i % 8 === 6 && drive > 0.5,
      bass: n && !(quiet && bar % 8 < 4) ? { note: this.note(root + n.degree, n.octave), accent: n.accent, slide: n.slide, long: n.slide || grid } : null,
      arp: arp < 0 || grid || (!quiet && drive < 0.35) ? null : chordOf(arp) + (mood.overdrive || (last && bar % 2 === 1) ? 12 : 0),
      chord: i === 0 ? [chordOf(0) - 12, chordOf(1), chordOf(2)] : null,
    };
  }
}

/** Where the acid filter sits, in hertz: speed opens it, a drift opens it further, and Overdrive throws it wide. */
export const acidCutoff = (m: Mood): number => {
  if (m.scene === "title" || m.scene === "over") return 420;
  const open = clamp01(0.62 * clamp01(m.speed) ** 1.4 + 0.11 * Math.min(4, Math.max(0, m.drift)) + (m.overdrive ? 0.4 : 0));
  return 160 * 2 ** (open * 5);
};

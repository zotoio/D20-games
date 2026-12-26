import { type EngineNote, EnginePart, type EngineState, type MusicSeed, noteOf, type StepGroove } from "@demos/audio";
import { clamp01, SeededRng } from "@demos/core";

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

/** What the player's craft is doing, for its part in the band. */
export interface Hum {
  /** 0 to 1 of a flat-out run. */
  speed: number;
  throttle: number;
  brake: number;
  drifting: boolean;
  tier: number;
  boost: number;
  airborne: boolean;
  /** 0 to 1, how well it sits in a wake. */
  draft: number;
  /** 0 to 1, how far the kaleidoscope echoes are spread out. */
  choir?: number;
  /** Nothing should sound: paused, or before a race. */
  still: boolean;
}
export const engineOf = (h: Hum): EngineState => {
  const speed = clamp01(h.speed);
  return {
    rpm: clamp01(speed * 0.92 + h.boost * 0.12),
    throttle: h.throttle,
    brake: h.brake,
    load: clamp01((h.drifting ? 0.6 : 0) + (h.throttle > 0.5 && speed < 0.5 ? 0.4 : 0)),
    boost: h.boost,
    charge: h.drifting ? h.tier / 4 : 0,
    slip: h.draft,
    choir: h.choir ?? 0,
    airborne: h.airborne,
    still: h.still,
  };
};

export const calm = (): Mood => ({ scene: "title", speed: 0, drift: 0, overdrive: false, lap: 0, laps: 3 });

export interface Step {
  kick: number;
  snare: number;
  hat: number;
  /** The hat rings on. */
  open: boolean;
  /** `loud` is how much room the player leaves it, 0 to 1. */
  bass: { note: number; accent: boolean; slide: boolean; long: boolean; loud: number } | null;
  arp: number | null;
  /** The player's craft, playing in the band. */
  engine: EngineNote | null;
  chord: readonly number[] | null;
  /** The player's part: their loop, the answer to it, the roll and the ultra-bass. Null when nobody is playing. */
  groove: StepGroove | null;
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
/** Below this much of a drop, the drums go back to what they were. */
const FALLING = 0.05;
const hit = (row: string, i: number) => row[i] === "x";

/** The tune. It is all decided here from the seed, the mood and what the player does, so it can be tested without a speaker. */
export class Score {
  readonly tune: MusicSeed;
  readonly engine: EnginePart;
  private readonly acid = new Map<number, readonly (AcidNote | null)[]>();

  constructor(tune: MusicSeed) {
    this.tune = tune;
    this.engine = new EnginePart(tune);
  }

  /** The acid line. Each lap has its own. */
  line(lap: number): readonly (AcidNote | null)[] {
    const have = this.acid.get(lap);
    if (have) return have;
    const rng = new SeededRng(this.tune.seed).fork(`acid/${lap}`);
    const degrees = [0, 0, 0, 0, 2, 4, 6, 3];
    const made = Array.from({ length: BAR }, (_, i) =>
      i !== 0 && rng.chance(i % 4 === 0 ? 0.12 : 0.26) ? null : { degree: i === 0 ? 0 : rng.pick(degrees), octave: rng.chance(0.24) ? 1 : 0, accent: i % 4 === 2 ? rng.chance(0.5) : rng.chance(0.2), slide: rng.chance(0.28) },
    );
    this.acid.set(lap, made);
    return made;
  }

  /** What sounds on one sixteenth, counted from the start of the tune. Without a `hum` there is no engine in it. */
  at(step: number, mood: Mood, groove: StepGroove | null = null, hum: Hum | null = null): Step {
    const { tune } = this;
    const i = step % BAR;
    const bar = Math.floor(step / BAR);
    const root = tune.chords[bar % tune.chords.length]!;
    const quiet = mood.scene === "title" || mood.scene === "over";
    const grid = mood.scene === "grid";
    const last = mood.lap >= mood.laps - 1 && mood.scene === "run";
    const drums = mood.overdrive || (groove && groove.drop > FALLING) ? DROP : GROOVES[tune.groove];
    const drive = clamp01(mood.speed + mood.drift * 0.12 + (last ? 0.2 : 0));
    const n = this.line(Math.max(0, mood.lap))[i];
    const chordOf = (k: number) => noteOf(tune, root + [0, 2, 4, 7][k]!, 2);
    const arp = tune.arp[step % tune.arp.length]!;
    const own = arp < 0 || grid || (!quiet && drive < 0.35) ? null : chordOf(arp) + (mood.overdrive || (last && bar % 2 === 1) ? 12 : 0);
    const hat = quiet && bar % 4 < 2 ? 0 : hit(drums.hat, i) ? (i % 4 === 2 ? 0.8 : 0.4) : drive > 0.75 && i % 2 === 1 ? 0.22 : 0;
    const loud = groove?.bass ?? 1;
    const bass = n && !(quiet && bar % 8 < 4) ? { note: noteOf(tune, root + n.degree, n.octave), accent: n.accent, slide: n.slide, long: n.slide || grid, loud } : null;
    // A seventh on top is what makes a build want to go somewhere.
    const tense = groove && Math.max(groove.mod.tension, groove.build) > 0.5;
    return {
      kick: grid ? 0 : hit(drums.kick, i) ? (quiet ? 0.6 : 1) : 0,
      snare: quiet || grid || drive < 0.3 ? 0 : hit(drums.snare, i) ? 0.85 : last && i === 15 ? 0.4 : 0,
      hat: hat * (groove?.hat ?? 1),
      open: i % 8 === 6 && drive > 0.5,
      bass,
      // The player's loop comes first: the arpeggio gives way to it, and answers it where there is room.
      arp: groove?.loop ? null : (groove?.answer ?? own),
      // It leaves the lowest octave to a drop, and steps back with the bass for the player's loop.
      engine: hum && this.engine.at(step, engineOf(hum), { bass: bass?.note ?? null, sub: !groove || groove.drop <= FALLING, loud }),
      chord: i === 0 ? [chordOf(0) - 12, chordOf(1), chordOf(2), ...(tense ? [noteOf(tune, root + 6, 2)] : [])] : null,
      groove,
    };
  }
}

/** Where the acid filter sits, in hertz: speed opens it, a drift opens it further, and Overdrive throws it wide. */
export const acidCutoff = (m: Mood, extra = 0): number => {
  if (m.scene === "title" || m.scene === "over") return 420;
  const open = clamp01(0.62 * clamp01(m.speed) ** 1.4 + 0.11 * Math.min(4, Math.max(0, m.drift)) + (m.overdrive ? 0.4 : 0) + Math.max(0, extra) / 5);
  return 160 * 2 ** (open * 5);
};

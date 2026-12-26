import { clamp01, SeededRng } from "@demos/core";
import { chordAt, noteOf } from "./harmony.ts";
import { BAR, type MusicSeed } from "./seed.ts";
import { subOf } from "./session.ts";

/** What an engine is doing, each 0 to 1. The same for a hovercraft, a ship's thrusters or a rover. */
export interface EngineState {
  rpm: number;
  throttle: number;
  brake: number;
  /** How hard it is working: a climb, a drift, a tow. */
  load: number;
  boost: number;
  /** Something being wound up: a drift, a jump drive. */
  charge: number;
  /** Riding in a wake. */
  slip: number;
  /** Echoes flying beside the craft, 0 to 1. Lifts the top layer without adding voices. */
  choir?: number;
  airborne: boolean;
  still: boolean;
}

/** One note of the engine's part. Everything about it is settled when it starts and holds until the next one. */
export interface EngineNote {
  /** MIDI number of the saw and pulse. Always a note of the chord. */
  midi: number;
  /** MIDI number of the sine under it, or null where the low end belongs to something else. */
  sub: number | null;
  /** Two more notes of the chord on top, or null. */
  top: { midi: readonly [number, number]; strength: number } | null;
  /** Whole sixteenths, and never past the end of the bar, where the chord may change. */
  length: number;
  strength: number;
  accent: boolean;
  /** Hertz the low-pass comes to rest at, and how hard it rings. */
  cutoff: number;
  q: number;
  drive: number;
  air: { hz: number; strength: number };
}

/** What the rest of the band is doing on the same sixteenth. */
export interface EngineRoom {
  /** The bass note the track plays itself, as a MIDI number, or null for a rest. */
  bass?: number | null;
  /** False while something else needs the lowest octave. */
  sub?: boolean;
  /** 0 to 1, how loud the engine may be. */
  loud?: number;
}

export type EnginePress = "accel" | "brake";

/** Notes of the chord the engine climbs through as it revs, like gears. The last two are only for the top layer. */
const CHORD = [0, 2, 4, 7, 9, 11, 14] as const;
const GEARS = 5;
/** How far past a change of gear the revs must go before it changes, so that it never flutters. */
const SLACK = 0.035;
/** Notes in a bar when idling and when flat out. */
const FEW = 4;
const MANY = 12;

export function gearOf(rpm: number, now: number): number {
  const at = clamp01(rpm) * GEARS;
  const want = Math.min(GEARS - 1, Math.floor(at));
  if (want === now) return now;
  const edge = want > now ? want : want + 1;
  return Math.abs(at - edge) > SLACK * GEARS ? want : now;
}

/**
 * An engine written as a part in the track. A sequencer asks for each sixteenth in turn and gets a note or a rest, so
 * nothing about the engine can start, stop or change pitch anywhere else. Its rhythm grows out of the track's motif, its
 * line follows the track's arpeggio, and every note belongs to the chord of the bar.
 */
export class EnginePart {
  private readonly tune: MusicSeed;
  /** For each sixteenth, how many others come before it as the engine gets busier. */
  private readonly rank: readonly number[];
  private gear = 0;
  private pressed: EnginePress | null = null;

  constructor(tune: MusicSeed) {
    this.tune = tune;
    const rng = new SeededRng(tune.seed).fork("engine");
    const late = tune.motif.map((own, i) => (i === 0 ? -9 : (i % 4 === 0 ? 1 : i % 2 === 0 ? 1.5 : 2.4) - (own ? 1 : 0) + rng.range(0, 0.5)));
    const order = late.map((_, i) => i).sort((a, b) => late[a]! - late[b]!);
    this.rank = late.map((_, i) => order.indexOf(i));
  }

  /** The driver has just put a foot down. The very next sixteenth answers, with an accent. */
  press(kind: EnginePress): void {
    this.pressed = kind;
  }

  /** The note that starts on this sixteenth, or null. Call it once for each, in order. */
  at(step: number, s: EngineState, { bass = null, sub = true, loud = 1 }: EngineRoom = {}): EngineNote | null {
    const { tune, rank } = this;
    const press = this.pressed;
    this.pressed = null;
    if (s.still) {
      this.gear = 0;
      return null;
    }
    const i = ((step % BAR) + BAR) % BAR;
    const rpm = clamp01(s.rpm);
    const pull = clamp01(s.throttle) * (1 - clamp01(s.brake));
    // The revs only reach the pitch on a beat, or when a pedal moves.
    if (i % 4 === 0 || press) this.gear = Math.max(0, gearOf(rpm, this.gear) - (press === "brake" ? 1 : 0));
    const busy = FEW + Math.round((MANY - FEW) * clamp01(0.5 * pull + 0.3 * rpm + 0.2 * Math.max(s.boost, s.load)));
    if (rank[i]! >= busy && !press) return null;

    let gap = 1;
    while (i + gap < BAR && rank[i + gap]! >= busy) gap++;
    const accent = i === 0 || press === "accel";
    // The arpeggio's shape, hung under the gear, so the line moves like the track's own and still climbs with the revs.
    const shape = tune.arp[((step % tune.arp.length) + tune.arp.length) % tune.arp.length]!;
    const under = accent || shape < 0 ? 0 : [0, 1, 0, 2][shape]!;
    const chord = chordAt(tune, step);
    const root = noteOf(tune, chord);
    const { bright, grit } = tune.voice;
    const lift = clamp01(s.boost * 0.6 + s.charge * 0.55 + s.slip * 0.35 + (s.choir ?? 0) * 0.55);
    const open = clamp01(0.1 + rpm * 0.4 + pull * 0.16 + s.load * 0.12 + s.boost * 0.26 + (s.airborne ? 0.08 : 0) - s.brake * 0.2);
    const wound = Math.round(clamp01(s.charge) * (GEARS - 1));
    const strength = clamp01((0.5 + 0.24 * pull + 0.1 * s.boost + (accent ? 0.16 : 0)) * loud);
    return {
      midi: noteOf(tune, chord + CHORD[Math.max(0, this.gear - under)]!),
      // Two low notes a third apart are mud, so the sub only fills the bass line's rests or doubles its root.
      sub: sub && (bass === null || (bass - root) % 12 === 0) ? subOf(root) : null,
      top: lift > 0.12 ? { midi: [noteOf(tune, chord + CHORD[wound]!, 2), noteOf(tune, chord + CHORD[wound + 2]!, 2)], strength: lift * loud } : null,
      length: Math.min(gap, pull > 0.6 ? 1 : pull > 0.25 ? 2 : 3),
      strength,
      accent,
      cutoff: 170 * 2 ** (open * (3.4 + bright * 0.9)),
      q: 1.4 + 3 * s.load + 2.2 * s.charge + 1.4 * pull,
      drive: clamp01(0.15 + grit * 0.35 + s.boost * 0.3 + s.load * 0.15),
      air: { hz: 600 + 2800 * rpm + 1400 * lift, strength: clamp01(0.16 + 0.44 * rpm * rpm + 0.45 * lift) * loud },
    };
  }
}

import { chordAt, type EnginePress, hz, type LiveSession, type MusicSeed, noteOf, subOf } from "@demos/audio";
import { DropRig, HarmonicEngine, LoopVoice } from "@demos/audio/tone";
import * as Tone from "tone";
import { acidCutoff, calm, type Hum, type Mood, Score, type Step } from "./score.ts";

/** The track's bass synth. The acid line plays it, and the player's engine is built from the same parts. */
const ACID = {
  envelope: { attack: 0.003, decay: 0.22, sustain: 0.25, release: 0.06 },
  filterEnvelope: { attack: 0.002, decay: 0.16, sustain: 0.08, release: 0.08, baseFrequency: 300, octaves: 2.6 },
  distortion: 0.35,
};
/** An engine note later than this is stale catch-up after a pause, so it is left out instead. Seconds. */
const LATE = 0.08;

/** The band: an acid box, the player's engine, an arpeggio, pads, drums, their loop and the drop, all playing what the score says. */
export class Music {
  mood: Mood = calm();
  /** What the player's craft is doing. Each sixteenth takes it as it finds it. */
  hum: Hum | null = null;
  /** Sixteenths since the tune began. */
  step = 0;
  /** The player it plays with, or null for a tune on its own. */
  session: LiveSession | null = null;
  private readonly tune: MusicSeed;
  private readonly score: Score;
  private readonly engine: HarmonicEngine;
  private readonly loop: LoopVoice;
  private readonly rig: DropRig;
  private readonly bus: Tone.Gain;
  private readonly shade: Tone.Filter;
  private readonly thin: Tone.Filter;
  private readonly duck: Tone.Gain;
  private readonly drums: Tone.Gain;
  private readonly crunch: Tone.Distortion;
  private readonly acid: Tone.MonoSynth;
  private readonly arp: Tone.PolySynth<Tone.Synth>;
  private readonly pad: Tone.PolySynth<Tone.Synth>;
  private readonly kick: Tone.MembraneSynth;
  private readonly snare: Tone.NoiseSynth;
  private readonly body: Tone.MembraneSynth;
  private readonly hat: Tone.NoiseSynth;
  private readonly all: Tone.ToneAudioNode[] = [];
  private readonly id: number;
  private latest = 0;

  constructor(tune: MusicSeed, out: Tone.InputNode) {
    this.tune = tune;
    this.score = new Score(tune);
    const keep = <T extends Tone.ToneAudioNode>(n: T): T => {
      this.all.push(n);
      return n;
    };
    this.bus = keep(new Tone.Gain(0.9));
    this.shade = keep(new Tone.Filter(18000, "lowpass", -12));
    this.thin = keep(new Tone.Filter(10, "highpass", -12));
    this.bus.chain(this.shade, this.thin, out);
    this.duck = keep(new Tone.Gain(1).connect(this.bus));
    this.drums = keep(new Tone.Gain(1).connect(this.bus));

    const echo = keep(new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.38, wet: 1, maxDelay: 1.2 }).connect(this.duck));
    const hall = keep(new Tone.Reverb({ decay: 3.6, preDelay: 0.02, wet: 1 }).connect(this.duck));
    const send = (to: Tone.InputNode, amount: number) => keep(new Tone.Gain(amount).connect(to));

    // The acid box: one saw through a steep, ringing low-pass that a short envelope kicks open, then a little dirt.
    this.crunch = keep(new Tone.Distortion({ distortion: ACID.distortion, wet: 0.5, oversample: "2x" }));
    this.acid = keep(
      new Tone.MonoSynth({
        oscillator: { type: "sawtooth" },
        filter: { type: "lowpass", rolloff: -24, Q: 7 },
        envelope: ACID.envelope,
        filterEnvelope: ACID.filterEnvelope,
        volume: -13,
      }),
    );
    this.acid.chain(this.crunch, this.duck);
    this.crunch.connect(send(echo, 0.12));
    // The same bus as everything tonal: the kick ducks it, the pause door muffles it, a build thins it, and it shares the echo.
    this.engine = new HarmonicEngine(tune, ACID, this.duck, [send(echo, 0.1), send(hall, 0.05)]);

    this.arp = keep(new Tone.PolySynth({ voice: Tone.Synth, maxPolyphony: 12, options: { oscillator: { type: "triangle8" }, envelope: { attack: 0.003, decay: 0.16, sustain: 0.05, release: 0.25 } } }));
    this.arp.volume.value = -17;
    this.arp.connect(this.duck);
    this.arp.connect(send(echo, 0.45));
    this.arp.connect(send(hall, 0.25));

    this.pad = keep(new Tone.PolySynth({ voice: Tone.Synth, maxPolyphony: 9, options: { oscillator: { type: "fatsawtooth", count: 3, spread: 28 }, envelope: { attack: 0.5, decay: 0.6, sustain: 0.6, release: 1.6 } } }));
    this.pad.volume.value = -27;
    const soft = keep(new Tone.Filter(1300, "lowpass", -12));
    const sway = keep(new Tone.Chorus({ frequency: 0.4, delayTime: 4, depth: 0.6, wet: 0.5 }).start());
    this.pad.chain(soft, sway, this.duck);
    sway.connect(send(hall, 0.6));

    this.kick = keep(new Tone.MembraneSynth({ pitchDecay: 0.035, octaves: 5.5, envelope: { attack: 0.001, decay: 0.32, sustain: 0, release: 0.05 }, volume: -6 }).connect(this.drums));
    this.body = keep(new Tone.MembraneSynth({ pitchDecay: 0.02, octaves: 2, envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.03 }, volume: -15 }).connect(this.drums));
    const crack = keep(new Tone.Filter(1900, "bandpass", -12).connect(this.drums));
    crack.connect(send(hall, 0.2));
    this.snare = keep(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.16, sustain: 0 }, volume: -10 }).connect(crack));
    const tin = keep(new Tone.Filter(8200, "highpass", -24).connect(this.drums));
    this.hat = keep(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.045, sustain: 0 }, volume: -15 }).connect(tin));

    this.loop = new LoopVoice(this.duck, send(echo, 0.3));
    this.rig = new DropRig(tune, this.drums, this.bus);

    const clock = Tone.getTransport();
    clock.stop().cancel(0);
    clock.bpm.value = tune.bpm;
    clock.position = 0;
    this.id = clock.scheduleRepeat(
      (time) => {
        const step = this.step++;
        this.play(this.score.at(step, this.mood, this.session?.at(step), this.hum), time);
      },
      "16n",
      0,
    );
    clock.start("+0.06");
  }

  /** Seconds in a thirty-second note. */
  private get half(): number {
    return 7.5 / this.tune.bpm;
  }

  /** Beats since the tune began, as heard now. */
  get beats(): number {
    const clock = Tone.getTransport();
    // `clock.ticks` runs ahead by the time Tone keeps in hand for scheduling, which is not what a player hears.
    return clock.state === "started" ? Math.max(0, clock.getTicksAtTime(Tone.immediate()) / clock.PPQ) : 0;
  }

  /** Slides the sound after the mood. `dim` is for the pause screen: the band plays on behind a door. */
  steer(mood: Mood, dim: boolean): void {
    this.mood = mood;
    const mod = this.session?.adaptive.now;
    const build = this.session?.drop.build ?? 0;
    this.shade.frequency.rampTo(dim ? 480 : 18000, dim ? 0.25 : 0.5);
    this.acid.filterEnvelope.baseFrequency = acidCutoff(mood, (mod?.cutoff ?? 0) * 0.5 + build * 1.4);
    this.acid.filter.Q.rampTo(Math.min(14, 5 + Math.min(4, mood.drift) * 1.4 + (mood.overdrive ? 3 : 0) + (mod?.q ?? 0) * 0.5 + build * 3), 0.1);
    // The bottom drains away at the top of a build, so there is something to come back when it breaks.
    this.thin.frequency.rampTo(10 + 170 * Math.max(0, build - 0.6) * 2.5, build > 0 ? 0.3 : 0.01);
    this.rig.wind(build, this.tune.root + 12);
    this.crunch.wet.rampTo(mood.overdrive ? 0.95 : 0.35 + mood.speed * 0.3, 0.2);
  }

  /** The player's foot has moved. The engine answers on the next sixteenth. */
  press(kind: EnginePress): void {
    this.score.engine.press(kind);
  }

  /** The build breaks. */
  drop(time: number, strength: number): void {
    const midi = subOf(noteOf(this.tune, chordAt(this.tune, this.step)));
    this.rig.hit(time, midi, strength);
    this.dip(time, 0.25, (60 / this.tune.bpm) * 1.5);
  }

  /** Pushes everything tonal back for a moment. */
  private dip(time: number, to: number, seconds: number): void {
    const g = this.duck.gain;
    g.cancelScheduledValues(time);
    g.setValueAtTime(to, time);
    g.linearRampToValueAtTime(1, time + seconds);
  }

  private play(s: Step, due: number): void {
    // After a long pause the clock hands over the steps it missed all at once. One of them is enough, and it sounds now.
    const time = Math.max(due, Tone.immediate() + 0.005);
    if (time <= this.latest) return;
    this.sound(time - due > LATE ? { ...s, engine: null } : s, time);
    // The clock runs on while this works, and a voice that is late starts at the clock's time instead.
    this.latest = Math.max(time, Tone.immediate(), s.groove?.roll.hits === 2 ? time + this.half : 0);
  }

  private sound(s: Step, time: number): void {
    const { mood } = this;
    const beat = 60 / Tone.getTransport().bpm.value;
    if (s.kick) {
      this.kick.triggerAttackRelease(hz(this.tune.root) * 0.98, 0.2, time, s.kick * (s.groove?.sub ? 0.7 : 1));
      // Everything tonal steps back for the kick, the engine too.
      this.dip(time, mood.scene === "title" ? 0.7 : 0.42, beat * 0.55);
    }
    if (s.snare) {
      this.snare.triggerAttackRelease(0.14, time, s.snare);
      this.body.triggerAttackRelease(190, 0.08, time, s.snare);
    }
    const { groove } = s;
    if (groove && groove.roll.hits > 0) {
      const { hits, strength } = groove.roll;
      if (!s.snare) this.snare.triggerAttackRelease(0.05, time, strength);
      if (hits === 2) this.snare.triggerAttackRelease(0.04, time + this.half, strength * 0.8);
    }
    if (groove?.loop) this.loop.play(groove.loop, time, beat);
    if (groove?.sub) this.rig.play(groove.sub, time, beat);
    if (s.engine) this.engine.play(s.engine, time, beat / 4);
    if (s.hat) {
      this.hat.envelope.decay = s.open ? 0.2 : 0.045;
      this.hat.triggerAttackRelease(s.open ? 0.2 : 0.05, time, s.hat);
    }
    if (s.bass) {
      const { note, accent, slide, long, loud } = s.bass;
      this.acid.portamento = slide ? 0.07 : 0;
      this.acid.filterEnvelope.octaves = accent ? 3.6 : 2.4;
      this.acid.triggerAttackRelease(hz(note), beat * (long ? 0.32 : 0.14), time, (accent ? 1 : 0.7) * loud);
    }
    if (s.arp !== null) this.arp.triggerAttackRelease(hz(s.arp), beat * 0.2, time, mood.scene === "title" ? 0.5 : 0.75);
    if (s.chord) this.pad.triggerAttackRelease(s.chord.map(hz), beat * 3.6, time, 0.8);
  }

  dispose(): void {
    const clock = Tone.getTransport();
    clock.clear(this.id);
    clock.stop();
    this.engine.dispose();
    this.loop.dispose();
    this.rig.dispose();
    for (const n of this.all) n.dispose();
  }
}

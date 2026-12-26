import * as Tone from "tone";
import type { CircuitDef } from "../content/circuits.ts";
import { acidCutoff, calm, type Mood, Score, type Step } from "./score.ts";

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** The band: an acid box, an arpeggio, pads and drums, all playing what the score says. */
export class Music {
  mood: Mood = calm();
  /** Sixteenths since the tune began. */
  step = 0;
  private score: Score;
  private readonly bus: Tone.Gain;
  private readonly shade: Tone.Filter;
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

  constructor(def: CircuitDef, seed: number, out: Tone.InputNode) {
    this.score = new Score(def, seed);
    const keep = <T extends Tone.ToneAudioNode>(n: T): T => {
      this.all.push(n);
      return n;
    };
    this.bus = keep(new Tone.Gain(0.9));
    this.shade = keep(new Tone.Filter(18000, "lowpass", -12));
    this.bus.chain(this.shade, out);
    this.duck = keep(new Tone.Gain(1).connect(this.bus));
    this.drums = keep(new Tone.Gain(1).connect(this.bus));

    const echo = keep(new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.38, wet: 1, maxDelay: 1.2 }).connect(this.duck));
    const hall = keep(new Tone.Reverb({ decay: 3.6, preDelay: 0.02, wet: 1 }).connect(this.duck));
    const send = (to: Tone.InputNode, amount: number) => keep(new Tone.Gain(amount).connect(to));

    // The acid box: one saw through a steep, ringing low-pass that a short envelope kicks open, then a little dirt.
    this.crunch = keep(new Tone.Distortion({ distortion: 0.35, wet: 0.5, oversample: "2x" }));
    this.acid = keep(
      new Tone.MonoSynth({
        oscillator: { type: "sawtooth" },
        filter: { type: "lowpass", rolloff: -24, Q: 7 },
        envelope: { attack: 0.003, decay: 0.22, sustain: 0.25, release: 0.06 },
        filterEnvelope: { attack: 0.002, decay: 0.16, sustain: 0.08, release: 0.08, baseFrequency: 300, octaves: 2.6 },
        volume: -13,
      }),
    );
    this.acid.chain(this.crunch, this.duck);
    this.crunch.connect(send(echo, 0.12));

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

    const clock = Tone.getTransport();
    clock.stop().cancel(0);
    clock.bpm.value = def.bpm;
    clock.position = 0;
    this.id = clock.scheduleRepeat((time) => this.play(this.score.at(this.step++, this.mood), time), "16n", 0);
    clock.start("+0.06");
  }

  /** Beats since the tune began, as heard now. */
  get beats(): number {
    const clock = Tone.getTransport();
    return clock.state === "started" ? clock.ticks / clock.PPQ : 0;
  }

  /** Slides the sound after the mood. `dim` is for the pause screen: the band plays on behind a door. */
  steer(mood: Mood, dim: boolean): void {
    this.mood = mood;
    this.shade.frequency.rampTo(dim ? 480 : 18000, dim ? 0.25 : 0.5);
    this.acid.filterEnvelope.baseFrequency = acidCutoff(mood);
    this.acid.filter.Q.rampTo(5 + Math.min(4, mood.drift) * 1.4 + (mood.overdrive ? 3 : 0), 0.1);
    this.crunch.wet.rampTo(mood.overdrive ? 0.95 : 0.35 + mood.speed * 0.3, 0.2);
  }

  private play(s: Step, due: number): void {
    // After a long pause the clock hands over the steps it missed all at once. One of them is enough, and it sounds now.
    const time = Math.max(due, Tone.immediate() + 0.005);
    if (time <= this.latest) return;
    this.sound(s, time);
    // The clock runs on while this works, and a voice that is late starts at the clock's time instead.
    this.latest = Math.max(time, Tone.immediate());
  }

  private sound(s: Step, time: number): void {
    const { mood } = this;
    const beat = 60 / Tone.getTransport().bpm.value;
    if (s.kick) {
      this.kick.triggerAttackRelease(hz(this.score.note(0)) * 0.98, 0.2, time, s.kick);
      // Everything tonal steps back for the kick.
      const g = this.duck.gain;
      g.cancelScheduledValues(time);
      g.setValueAtTime(mood.scene === "title" ? 0.7 : 0.42, time);
      g.linearRampToValueAtTime(1, time + beat * 0.55);
    }
    if (s.snare) {
      this.snare.triggerAttackRelease(0.14, time, s.snare);
      this.body.triggerAttackRelease(190, 0.08, time, s.snare);
    }
    if (s.hat) {
      this.hat.envelope.decay = s.open ? 0.2 : 0.045;
      this.hat.triggerAttackRelease(s.open ? 0.2 : 0.05, time, s.hat);
    }
    if (s.bass) {
      const { note, accent, slide, long } = s.bass;
      this.acid.portamento = slide ? 0.07 : 0;
      this.acid.filterEnvelope.octaves = accent ? 3.6 : 2.4;
      this.acid.triggerAttackRelease(hz(note), beat * (long ? 0.32 : 0.14), time, accent ? 1 : 0.7);
    }
    if (s.arp !== null) this.arp.triggerAttackRelease(hz(s.arp), beat * 0.2, time, mood.scene === "title" ? 0.5 : 0.75);
    if (s.chord) this.pad.triggerAttackRelease(s.chord.map(hz), beat * 3.6, time, 0.8);
  }

  dispose(): void {
    const clock = Tone.getTransport();
    clock.clear(this.id);
    clock.stop();
    for (const n of this.all) n.dispose();
  }
}

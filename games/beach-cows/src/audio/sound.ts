import { hz } from "@demos/audio";
import { DropRig, LoopVoice } from "@demos/audio/tone";
import * as Tone from "tone";
import type { BeachActionId } from "../content/audio.ts";
import { type BeachMood, BeachScore, type BeachStep } from "./score.ts";

const CALM_MOOD: BeachMood = {
  scene: "play",
  danger: 0,
  tideLevel: 0,
  chasing: false,
  aiming: false,
};

/** Live Tone.js adaptive beach soundtrack + scale-tuned action SFX built on `@demos/audio`. */
export class BeachAudio {
  readonly score: BeachScore;
  private mood: BeachMood = CALM_MOOD;
  private muted = false;
  private started = false;
  private step = 0;
  private transportId: number | null = null;
  private latestTime = 0;
  private lastBlastTime = 0;
  private lastPunchTime = 0;
  private readonly nodes: Tone.ToneAudioNode[] = [];
  private master: Tone.Gain | null = null;
  private shade: Tone.Filter | null = null;
  private bass: Tone.MonoSynth | null = null;
  private pluck: Tone.PolySynth<Tone.Synth> | null = null;
  private pad: Tone.PolySynth<Tone.Synth> | null = null;
  private sfx: Tone.PolySynth<Tone.Synth> | null = null;
  private sfxPunch: Tone.MembraneSynth | null = null;
  private kick: Tone.MembraneSynth | null = null;
  private snare: Tone.NoiseSynth | null = null;
  private hat: Tone.NoiseSynth | null = null;
  private blast: Tone.NoiseSynth | null = null;
  private loopVoice: LoopVoice | null = null;
  private dropRig: DropRig | null = null;

  constructor(seed: number, muted = false) {
    this.score = new BeachScore(seed);
    this.muted = muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isRunning(): boolean {
    return this.started && !this.muted;
  }

  /** Safe to call on first user gesture; gracefully no-ops in headless environments without audio hardware. */
  async unlock(): Promise<void> {
    if (this.started) {
      if (!this.muted) {
        try {
          await Tone.start();
        } catch {
          // Headless or blocked AudioContext — keep running silently.
        }
      }
      return;
    }
    try {
      await Tone.start();
      this.buildGraph();
      this.started = true;
      this.applyMute();
    } catch {
      // Audio unavailable (e.g. headless browser without audio device); remain silent without error.
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMute();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  update(dt: number, mood: BeachMood): void {
    this.mood = mood;
    const beats = this.beats;
    this.score.update(dt, beats, mood);
    if (!this.started || !this.shade || !this.dropRig) return;
    this.shade.frequency.rampTo(this.muted ? 180 : 1200 + mood.danger * 6000 + mood.tideLevel * 900, 0.18);
    this.dropRig.wind(this.score.session.drop.build * 0.45, this.score.tune.root + 12);
  }

  /** Plays a scale-tuned musical SFX for a simulation event. */
  trigger(id: BeachActionId, strength = 1, lift = 0): void {
    const plan = this.score.trigger(id, this.beats, strength, lift);
    if (!this.started || this.muted || !this.sfx) return;
    try {
      const now = Tone.immediate() + 0.012 + plan.delay;
      if (id === "shotgunBlast" && this.blast && this.sfxPunch) {
        if (now - this.lastBlastTime < 0.03) return;
        const t = Math.max(now, this.lastBlastTime + 0.03, this.lastPunchTime + 0.03);
        this.lastBlastTime = t;
        this.lastPunchTime = t;
        this.blast.triggerAttackRelease("16n", t, 0.85 * plan.strength);
        this.sfxPunch.triggerAttackRelease(hz(plan.notes[0] ?? this.score.tune.root), "8n", t, 0.9);
        return;
      }
      if (id === "playerHit" && this.sfxPunch) {
        if (now - this.lastPunchTime >= 0.03) {
          const t = Math.max(now, this.lastPunchTime + 0.03);
          this.lastPunchTime = t;
          this.sfxPunch.triggerAttackRelease(hz(plan.notes[0] ?? 36), "8n", t, 0.95);
        }
      }
      const dur = id === "roundWin" ? "4n" : id === "shotgunWarn" ? "16n" : "8n";
      for (const [idx, midi] of plan.notes.entries()) {
        this.sfx.triggerAttackRelease(hz(midi), dur, now + idx * 0.032, 0.45 * plan.strength);
      }
    } catch {
      // Never allow audio scheduling jitter during rapid stepping to disrupt simulation.
    }
  }

  dispose(): void {
    if (this.transportId !== null) {
      try {
        const transport = Tone.getTransport();
        transport.clear(this.transportId);
        transport.stop();
      } catch {
        // Ignore teardown issues when AudioContext was never initialized.
      }
      this.transportId = null;
    }
    this.loopVoice?.dispose();
    this.dropRig?.dispose();
    for (const node of this.nodes) {
      try {
        node.dispose();
      } catch {
        // Ignore already-disposed nodes.
      }
    }
    this.nodes.length = 0;
    this.loopVoice = null;
    this.dropRig = null;
    this.master = null;
    this.shade = null;
    this.bass = null;
    this.pluck = null;
    this.pad = null;
    this.sfx = null;
    this.sfxPunch = null;
    this.kick = null;
    this.snare = null;
    this.hat = null;
    this.blast = null;
    this.started = false;
  }

  private get beats(): number {
    if (!this.started) return 0;
    try {
      const transport = Tone.getTransport();
      return transport.state === "started" ? Math.max(0, transport.getTicksAtTime(Tone.immediate()) / transport.PPQ) : 0;
    } catch {
      return 0;
    }
  }

  private applyMute(): void {
    if (!this.master) return;
    this.master.gain.rampTo(this.muted ? 0 : 0.72, 0.06);
  }

  private buildGraph(): void {
    const keep = <T extends Tone.ToneAudioNode>(node: T): T => {
      this.nodes.push(node);
      return node;
    };
    const limiter = keep(new Tone.Limiter(-2).toDestination());
    this.master = keep(new Tone.Gain(this.muted ? 0 : 0.72).connect(limiter));
    this.shade = keep(new Tone.Filter(2400, "lowpass", -12).connect(this.master));
    const echo = keep(new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.25, wet: 0.28 }).connect(this.master));

    this.bass = keep(
      new Tone.MonoSynth({
        oscillator: { type: "triangle" },
        filter: { type: "lowpass", rolloff: -12, Q: 2.2 },
        envelope: { attack: 0.008, decay: 0.18, sustain: 0.35, release: 0.12 },
        filterEnvelope: { attack: 0.006, decay: 0.14, sustain: 0.2, release: 0.08, baseFrequency: 180, octaves: 2.1 },
        volume: -10,
      }).connect(this.shade),
    );

    this.pluck = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 8,
        options: {
          oscillator: { type: "triangle8" },
          envelope: { attack: 0.004, decay: 0.16, sustain: 0.06, release: 0.2 },
        },
      }).connect(this.shade),
    );
    this.pluck.volume.value = -13;
    this.pluck.connect(echo);

    this.pad = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 6,
        options: {
          oscillator: { type: "sine" },
          envelope: { attack: 0.35, decay: 0.5, sustain: 0.5, release: 1.1 },
        },
      }).connect(this.shade),
    );
    this.pad.volume.value = -21;

    this.sfx = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 8,
        options: {
          oscillator: { type: "triangle" },
          envelope: { attack: 0.003, decay: 0.14, sustain: 0.05, release: 0.16 },
        },
      }).connect(this.master),
    );
    this.sfx.volume.value = -8;
    this.sfx.connect(echo);

    this.sfxPunch = keep(
      new Tone.MembraneSynth({
        pitchDecay: 0.03,
        octaves: 4,
        envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.04 },
        volume: -8,
      }).connect(this.master),
    );
    this.kick = keep(
      new Tone.MembraneSynth({
        pitchDecay: 0.03,
        octaves: 4,
        envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.04 },
        volume: -9,
      }).connect(this.master),
    );
    const snareBand = keep(new Tone.Filter(1800, "bandpass", -12).connect(this.master));
    this.snare = keep(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.11, sustain: 0 }, volume: -14 }).connect(snareBand));
    const hatHigh = keep(new Tone.Filter(7200, "highpass", -12).connect(this.master));
    this.hat = keep(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.04, sustain: 0 }, volume: -19 }).connect(hatHigh));
    const blastLow = keep(new Tone.Filter(950, "lowpass", -12).connect(this.master));
    this.blast = keep(new Tone.NoiseSynth({ noise: { type: "brown" }, envelope: { attack: 0.002, decay: 0.18, sustain: 0 }, volume: -6 }).connect(blastLow));

    this.loopVoice = new LoopVoice(this.shade, echo);
    this.dropRig = new DropRig(this.score.tune, this.master, this.shade);

    const transport = Tone.getTransport();
    transport.stop().cancel(0);
    transport.bpm.value = this.score.tune.bpm;
    transport.position = 0;
    this.step = 0;
    this.latestTime = 0;
    this.transportId = transport.scheduleRepeat(
      (due) => {
        const time = Math.max(due, Tone.immediate() + 0.005);
        if (time <= this.latestTime) return;
        this.latestTime = time;
        const stepData = this.score.at(this.step++, this.mood);
        this.playStep(stepData, time);
      },
      "16n",
      0,
    );
    transport.start("+0.05");
  }

  private playStep(s: BeachStep, time: number): void {
    if (this.muted) return;
    const beat = 60 / this.score.tune.bpm;
    if (s.kick > 0 && this.kick) {
      this.kick.triggerAttackRelease(hz(this.score.tune.root), 0.16, time, s.kick);
    }
    if (s.snare > 0 && this.snare) {
      this.snare.triggerAttackRelease(0.1, time, s.snare);
    }
    if (s.hat > 0 && this.hat) {
      this.hat.triggerAttackRelease(0.035, time, s.hat);
    }
    if (s.bass && this.bass) {
      this.bass.filterEnvelope.baseFrequency = Math.min(2800, s.cutoffHz * 0.45);
      this.bass.triggerAttackRelease(hz(s.bass.midi), beat * 0.35, time, s.bass.strength);
    }
    if (s.pluck && this.pluck) {
      this.pluck.triggerAttackRelease(hz(s.pluck.midi), beat * 0.24, time, s.pluck.strength);
    }
    if (s.pad && this.pad) {
      this.pad.triggerAttackRelease(s.pad.map(hz), beat * 3.4, time, 0.55);
    }
    if (s.groove?.loop && this.loopVoice) {
      this.loopVoice.play(s.groove.loop, time, beat);
    }
    if (s.groove?.sub && this.dropRig) {
      this.dropRig.play(s.groove.sub, time, beat);
    }
  }
}

import { hz, subOf } from "@demos/audio";
import { DropRig, HarmonicEngine, LoopVoice } from "@demos/audio/tone";
import * as Tone from "tone";
import type { OptionalAssetManifest, VoiceLineKey } from "../content/assets.ts";
import type { HighlandActionId } from "../content/audio.ts";
import { type HighlandMood, HighlandScore, type HighlandStep, type MusicalState } from "./score.ts";

const INITIAL_MOOD: HighlandMood = {
  scene: "title",
  danger: 0,
  anger: 0,
  tideLevel: 0,
  calming: false,
  raging: false,
  telegraphing: false,
  grooming: false,
  victorious: false,
};

/**
 * Live Tone.js 5-state adaptive coastal soundtrack + tactile foley + optional Qwen3-TTS
 * voice-line player for Highland Fury (zero Stable Audio 3 sounds).
 *
 * States:
 *  1. `croft`    — windswept sea-mist bed & sparse Mixolydian coastal plucks
 *  2. `grooming` — warm offbeat folk-weird grooming groove when brushing/feeding
 *  3. `raid`     — urgent weathered-tin clatter & chord-locked mower bass tension
 *  4. `rage`     — live 2-bar `LoopVoice` + `DropRig` ultra-bass drop on Highland Rage Charge
 *  5. `fanfare`  — Seaside Fair Golden Bell victory fanfare
 */
export class HighlandAudio {
  readonly score: HighlandScore;
  private mood: HighlandMood = INITIAL_MOOD;
  private muted = false;
  private started = false;
  private step = 0;
  private transportId: number | null = null;
  private latestTime = 0;
  private lastBrushTime = 0;
  private lastBlastTime = 0;
  private lastPunchTime = 0;
  private lastTinTime = 0;
  private lastVoiceMs = 0;

  private readonly nodes: Tone.ToneAudioNode[] = [];
  private readonly voiceBuffers = new Map<VoiceLineKey, AudioBuffer>();
  private readonly activeVoiceSources = new Set<AudioBufferSourceNode>();
  private master: Tone.Gain | null = null;
  private shade: Tone.Filter | null = null;
  private windNoise: Tone.Noise | null = null;
  private windGain: Tone.Gain | null = null;
  private windFilter: Tone.Filter | null = null;
  private bass: Tone.MonoSynth | null = null;
  private pluck: Tone.PolySynth<Tone.Synth> | null = null;
  private fanfareVoice: Tone.PolySynth<Tone.Synth> | null = null;
  private drone: Tone.PolySynth<Tone.Synth> | null = null;
  private sfx: Tone.PolySynth<Tone.Synth> | null = null;
  private sfxPunch: Tone.MembraneSynth | null = null;
  private brushSwish: Tone.NoiseSynth | null = null;
  private tinClatter: Tone.MetalSynth | null = null;
  private kick: Tone.MembraneSynth | null = null;
  private snare: Tone.NoiseSynth | null = null;
  private hat: Tone.NoiseSynth | null = null;
  private blast: Tone.NoiseSynth | null = null;
  private engineVoice: HarmonicEngine | null = null;
  private loopVoice: LoopVoice | null = null;
  private dropRig: DropRig | null = null;

  constructor(seed: number, muted = false) {
    this.score = new HighlandScore(seed);
    this.muted = muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isRunning(): boolean {
    return this.started && !this.muted;
  }

  get diagnostics(): {
    bpm: number;
    state: MusicalState;
    groove: number;
    drop: number;
    occupiedSteps: number;
    voiceLinesLoaded: number;
    muted: boolean;
  } {
    return {
      bpm: this.score.tune.bpm,
      state: this.score.lastState,
      groove: Number(this.score.session.looper.grooveQuality.toFixed(2)),
      drop: Number(this.score.session.drop.drop.toFixed(2)),
      occupiedSteps: this.score.session.looper.shape.occupiedSteps.length,
      voiceLinesLoaded: this.voiceBuffers.size,
      muted: this.muted,
    };
  }

  /**
   * Optional Qwen3-TTS deadpan voice-line loader.
   * Only fetches entries present in the Zod-validated `manifest.voices` map (zero 404s when absent).
   */
  async loadOptionalVoices(manifest: OptionalAssetManifest): Promise<void> {
    if (typeof fetch !== "function") return;
    const entries = Object.entries(manifest.voices).filter(
      (entry): entry is [VoiceLineKey, string] => typeof entry[1] === "string" && entry[1].length > 0,
    );
    if (entries.length === 0) return;

    const rawCtx = Tone.getContext().rawContext as AudioContext | undefined;
    if (!rawCtx || typeof rawCtx.decodeAudioData !== "function") return;

    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url, { cache: "no-cache" });
          if (!res.ok) return;
          const bytes = await res.arrayBuffer();
          const decoded = await rawCtx.decodeAudioData(bytes.slice(0));
          this.voiceBuffers.set(key, decoded);
        } catch {
          // Optional voice line unavailable — synth/foley carries the beat cleanly.
        }
      }),
    );
  }

  /** Plays a loaded optional Qwen3-TTS voice quip with a gentle anti-overlap cooldown. */
  playVoice(key: VoiceLineKey, cooldownMs = 2800): void {
    if (!this.started || this.muted) return;
    const buffer = this.voiceBuffers.get(key);
    if (!buffer) return;
    const nowMs = Date.now();
    if (nowMs - this.lastVoiceMs < cooldownMs) return;
    this.lastVoiceMs = nowMs;

    try {
      const rawCtx = Tone.getContext().rawContext as AudioContext;
      const src = rawCtx.createBufferSource();
      const gain = rawCtx.createGain();
      gain.gain.value = 0.78;
      src.buffer = buffer;
      src.connect(gain);
      gain.connect(rawCtx.destination);
      this.activeVoiceSources.add(src);
      src.onended = () => {
        this.activeVoiceSources.delete(src);
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Already disconnected.
        }
      };
      src.start();
    } catch {
      // Ignore Web Audio voice-line playback issues in headless tabs.
    }
  }

  async unlock(): Promise<void> {
    if (this.started) {
      if (!this.muted) {
        try {
          await Tone.start();
        } catch {
          // Headless / blocked AudioContext: stay silent without failing.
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
      // Headless environment without audio hardware.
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

  update(dt: number, mood: HighlandMood): void {
    this.mood = mood;
    const beats = this.beats;
    this.score.update(dt, beats, mood);
    if (!this.started) return;

    try {
      if (this.shade) {
        const targetHz = this.muted
          ? 180
          : Math.max(
              380,
              950 +
                mood.danger * 4200 +
                mood.anger * 2600 +
                mood.tideLevel * 600 +
                (mood.grooming ? 650 : 0) +
                (mood.victorious ? 1400 : 0) -
                (mood.calming ? 450 : 0),
            );
        this.shade.frequency.rampTo(targetHz, 0.16);
      }
      if (this.windGain && this.windFilter) {
        const windAmp = mood.victorious ? 0.025 : 0.045 + mood.tideLevel * 0.045;
        this.windGain.gain.rampTo(this.muted ? 0 : windAmp, 0.35);
        this.windFilter.frequency.rampTo(420 + mood.tideLevel * 520, 0.4);
      }
      if (this.dropRig) {
        this.dropRig.wind(this.score.session.drop.build * 0.55, this.score.tune.root + 12);
      }
    } catch {
      // Ignore Web Audio ramp jitter in throttled tabs.
    }
  }

  trigger(id: HighlandActionId, strength = 1, lift = 0): void {
    const plan = this.score.trigger(id, this.beats, strength, lift);
    if (id === "rageCharge") {
      this.score.session.unleash();
    }
    if (!this.started || this.muted || !this.sfx) return;

    try {
      const now = Tone.immediate() + 0.012 + plan.delay;

      if (id === "brush" && this.brushSwish) {
        const t = Math.max(now, this.lastBrushTime + 0.04);
        this.lastBrushTime = t;
        this.brushSwish.triggerAttackRelease("16n", t, 0.55 * plan.strength);
      }

      if (id === "snort" && this.sfxPunch && this.brushSwish) {
        const t = Math.max(now, this.lastPunchTime + 0.04);
        this.lastPunchTime = t;
        this.sfxPunch.triggerAttackRelease(hz(this.score.tune.root + 3), "16n", t, 0.52);
        this.brushSwish.triggerAttackRelease("32n", t + 0.04, 0.35);
        return;
      }

      if (id === "rageCharge" && this.dropRig) {
        this.dropRig.hit(now, subOf(this.score.tune.root), 0.94);
      }

      if (id === "shotgunBlast" && this.blast && this.sfxPunch) {
        const t = Math.max(now, this.lastBlastTime + 0.035, this.lastPunchTime + 0.035);
        this.lastBlastTime = t;
        this.lastPunchTime = t;
        this.blast.triggerAttackRelease("16n", t, 0.8 * plan.strength);
        this.sfxPunch.triggerAttackRelease(hz(plan.notes[0] ?? this.score.tune.root), "8n", t, 0.88);
        return;
      }

      if ((id === "mowerBonk" || id === "rivalCrash") && this.tinClatter) {
        const tt = Math.max(now, this.lastTinTime + 0.04);
        this.lastTinTime = tt;
        this.tinClatter.triggerAttackRelease("32n", tt, 0.45 * plan.strength);
      }

      if ((id === "hurt" || id === "mowerBonk" || id === "rivalCrash") && this.sfxPunch) {
        const t = Math.max(now, this.lastPunchTime + 0.035);
        this.lastPunchTime = t;
        this.sfxPunch.triggerAttackRelease(hz(plan.notes[0] ?? this.score.tune.root), "8n", t, 0.82);
      }

      const dur = id === "win" || id === "gateOpen" ? "4n" : id === "shotgunWarn" ? "16n" : "8n";
      for (const [idx, midi] of plan.notes.entries()) {
        this.sfx.triggerAttackRelease(hz(midi), dur, now + idx * 0.032, 0.42 * plan.strength);
      }
    } catch {
      // Never allow audio scheduling jitter to disrupt simulation.
    }
  }

  dispose(): void {
    for (const src of this.activeVoiceSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped.
      }
    }
    this.activeVoiceSources.clear();
    this.voiceBuffers.clear();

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
    try {
      this.windNoise?.stop();
    } catch {
      // Ignore already-stopped noise source.
    }
    this.engineVoice?.dispose();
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
    this.engineVoice = null;
    this.loopVoice = null;
    this.dropRig = null;
    this.master = null;
    this.shade = null;
    this.windNoise = null;
    this.windGain = null;
    this.windFilter = null;
    this.bass = null;
    this.pluck = null;
    this.fanfareVoice = null;
    this.drone = null;
    this.sfx = null;
    this.sfxPunch = null;
    this.brushSwish = null;
    this.tinClatter = null;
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
    this.shade = keep(new Tone.Filter(1800, "lowpass", -12).connect(this.master));
    const echo = keep(new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.24, wet: 0.24 }).connect(this.master));

    // Organic coastal sea-mist wind bed
    this.windFilter = keep(new Tone.Filter(520, "bandpass", -12).connect(this.master));
    this.windFilter.Q.value = 0.85;
    this.windGain = keep(new Tone.Gain(this.muted ? 0 : 0.05).connect(this.windFilter));
    this.windNoise = keep(new Tone.Noise("pink").connect(this.windGain));
    this.windNoise.start();

    this.bass = keep(
      new Tone.MonoSynth({
        oscillator: { type: "triangle" },
        filter: { type: "lowpass", rolloff: -12, Q: 2.0 },
        envelope: { attack: 0.01, decay: 0.2, sustain: 0.35, release: 0.14 },
        filterEnvelope: { attack: 0.008, decay: 0.16, sustain: 0.22, release: 0.1, baseFrequency: 160, octaves: 2.0 },
        volume: -10,
      }).connect(this.shade),
    );

    this.pluck = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 8,
        options: {
          oscillator: { type: "triangle8" },
          envelope: { attack: 0.006, decay: 0.18, sustain: 0.06, release: 0.24 },
        },
      }).connect(this.shade),
    );
    this.pluck.volume.value = -13;
    this.pluck.connect(echo);

    this.fanfareVoice = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 6,
        options: {
          oscillator: { type: "sawtooth4" },
          envelope: { attack: 0.012, decay: 0.24, sustain: 0.22, release: 0.36 },
        },
      }).connect(this.shade),
    );
    this.fanfareVoice.volume.value = -12;
    this.fanfareVoice.connect(echo);

    this.drone = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 6,
        options: {
          oscillator: { type: "sine" },
          envelope: { attack: 0.45, decay: 0.6, sustain: 0.52, release: 1.3 },
        },
      }).connect(this.shade),
    );
    this.drone.volume.value = -21;

    this.sfx = keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 8,
        options: {
          oscillator: { type: "triangle" },
          envelope: { attack: 0.004, decay: 0.15, sustain: 0.05, release: 0.18 },
        },
      }).connect(this.master),
    );
    this.sfx.volume.value = -8;
    this.sfx.connect(echo);

    this.sfxPunch = keep(
      new Tone.MembraneSynth({
        pitchDecay: 0.035,
        octaves: 3.5,
        envelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.05 },
        volume: -9,
      }).connect(this.master),
    );

    const brushBand = keep(new Tone.Filter(1450, "bandpass", -12).connect(this.master));
    brushBand.Q.value = 1.4;
    this.brushSwish = keep(
      new Tone.NoiseSynth({
        noise: { type: "pink" },
        envelope: { attack: 0.015, decay: 0.13, sustain: 0 },
        volume: -10,
      }).connect(brushBand),
    );

    const tinBand = keep(new Tone.Filter(2100, "bandpass", -12).connect(this.master));
    tinBand.Q.value = 2.0;
    this.tinClatter = keep(
      new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 0.085, release: 0.03 },
        harmonicity: 5.2,
        modulationIndex: 22,
        resonance: 1800,
        octaves: 1.2,
        volume: -16,
      }).connect(tinBand),
    );

    this.kick = keep(
      new Tone.MembraneSynth({
        pitchDecay: 0.03,
        octaves: 4,
        envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.04 },
        volume: -9,
      }).connect(this.master),
    );
    const snareBand = keep(new Tone.Filter(1650, "bandpass", -12).connect(this.master));
    this.snare = keep(
      new Tone.NoiseSynth({
        noise: { type: "white" },
        envelope: { attack: 0.001, decay: 0.11, sustain: 0 },
        volume: -15,
      }).connect(snareBand),
    );
    const hatHigh = keep(new Tone.Filter(6800, "highpass", -12).connect(this.master));
    this.hat = keep(
      new Tone.NoiseSynth({
        noise: { type: "white" },
        envelope: { attack: 0.001, decay: 0.04, sustain: 0 },
        volume: -20,
      }).connect(hatHigh),
    );
    const blastLow = keep(new Tone.Filter(880, "lowpass", -12).connect(this.master));
    this.blast = keep(
      new Tone.NoiseSynth({
        noise: { type: "brown" },
        envelope: { attack: 0.002, decay: 0.18, sustain: 0 },
        volume: -7,
      }).connect(blastLow),
    );

    this.engineVoice = new HarmonicEngine(
      this.score.tune,
      {
        envelope: { attack: 0.008, decay: 0.16, sustain: 0.38, release: 0.1 },
        filterEnvelope: { decay: 0.14, octaves: 1.8 },
        distortion: 0.28,
      },
      this.shade,
      [echo],
    );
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

  private playStep(s: HighlandStep, time: number): void {
    if (this.muted) return;
    const beat = 60 / this.score.tune.bpm;
    const sixteenth = beat * 0.25;
    if (s.kick > 0 && this.kick) {
      this.kick.triggerAttackRelease(hz(this.score.tune.root), 0.16, time, s.kick);
    }
    if (s.snare > 0 && this.snare) {
      this.snare.triggerAttackRelease(0.1, time, s.snare);
    }
    if (s.hat > 0 && this.hat) {
      this.hat.triggerAttackRelease(0.035, time, s.hat);
    }
    if (s.tinClatter > 0 && this.tinClatter) {
      const tt = Math.max(time, this.lastTinTime + 0.04);
      this.lastTinTime = tt;
      this.tinClatter.triggerAttackRelease("32n", tt, s.tinClatter * 0.35);
    }
    if (s.bass && this.bass) {
      this.bass.filterEnvelope.baseFrequency = Math.min(2600, s.cutoffHz * 0.45);
      this.bass.triggerAttackRelease(hz(s.bass.midi), beat * 0.36, time, s.bass.strength);
    }
    if (s.pluck && this.pluck) {
      this.pluck.triggerAttackRelease(hz(s.pluck.midi), beat * 0.26, time, s.pluck.strength);
    }
    if (s.fanfare && this.fanfareVoice) {
      this.fanfareVoice.triggerAttackRelease(hz(s.fanfare.midi), beat * 0.42, time, s.fanfare.strength);
    }
    if (s.drone && this.drone) {
      this.drone.triggerAttackRelease(s.drone.map(hz), beat * 3.6, time, 0.52);
    }
    if (s.engine && this.engineVoice) {
      this.engineVoice.play(s.engine, time, sixteenth);
    }
    if (s.groove?.loop && this.loopVoice) {
      this.loopVoice.play(s.groove.loop, time, beat);
    }
    if (s.groove?.sub && this.dropRig) {
      this.dropRig.play(s.groove.sub, time, beat);
    }
  }
}

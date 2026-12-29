import * as Tone from "tone";
import { FACE_BY_ID, type FaceId } from "../content/index.ts";
import { AudioClock } from "./schedule.ts";

export interface ScoreTelemetry {
  activeFaces: number;
  pressure: number;
  focus: FaceId;
  intensity: number;
}

const FACE_ORDER: FaceId[] = ["dawn", "tide", "ember", "grove", "dusk", "void"];
const PROGRESSION: string[][] = [
  ["A2", "E3", "A3", "C4"],
  ["F2", "C3", "F3", "A3"],
  ["C2", "G2", "C3", "E3"],
  ["G2", "D3", "G3", "B3"],
];

interface FaceVoice {
  synth: Tone.PolySynth;
  pan: Tone.Panner;
}

/** Adaptive stereo cube score: one instrument per face, harmony that moves, tension stems, tactile SFX. */
export class FacetfallScore {
  private started = false;
  private muted = false;
  private tap: MediaStreamAudioDestinationNode | null = null;
  private readonly master = new Tone.Gain(0.78).toDestination();
  private readonly music = new Tone.Gain(0.62).connect(this.master);
  private readonly sfx = new Tone.Gain(0.31).connect(this.master);
  private readonly tension = new Tone.Gain(0).connect(this.music);
  private readonly voices: FaceVoice[] = [];
  private readonly bass: Tone.MonoSynth;
  private readonly pad: Tone.PolySynth;
  private readonly lead: Tone.Synth;
  private readonly noise: Tone.NoiseSynth;
  private readonly thud: Tone.MembraneSynth;
  private readonly glass: Tone.MetalSynth;
  private readonly whoosh: Tone.NoiseSynth;
  private readonly shatter: Tone.NoiseSynth;
  private loop: Tone.Loop | null = null;
  private step = 0;
  private lastVoiceAt = 0;
  private lastBpm = 96;
  private lastTension = 0;
  private unlocking: Promise<void> | null = null;
  private tensionOsc: Tone.PolySynth;
  private telemetry: ScoreTelemetry = { activeFaces: 1, pressure: 0, focus: "dawn", intensity: 0.2 };
  private readonly clock = new AudioClock();

  constructor() {
    this.bass = new Tone.MonoSynth({
      oscillator: { type: "triangle" },
      envelope: { attack: 0.02, decay: 0.18, sustain: 0.45, release: 0.28 },
      filterEnvelope: { attack: 0.01, decay: 0.16, sustain: 0.4, release: 0.3, baseFrequency: 180, octaves: 2.4 },
    }).connect(this.music);
    this.bass.volume.value = -8;
    this.pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "sine" },
      envelope: { attack: 0.5, decay: 0.3, sustain: 0.7, release: 1.4 },
    }).connect(this.music);
    this.pad.volume.value = -10;
    this.lead = new Tone.Synth({
      oscillator: { type: "square" },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.03 },
    }).connect(this.sfx);
    this.lead.volume.value = -1;
    this.noise = new Tone.NoiseSynth({
      noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.035, sustain: 0, release: 0.02 },
    }).connect(this.sfx);
    this.noise.volume.value = -3;
    this.thud = new Tone.MembraneSynth({
      pitchDecay: 0.03,
      octaves: 2.4,
      envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.06 },
    }).connect(this.sfx);
    this.thud.volume.value = -8;
    this.glass = new Tone.MetalSynth({
      envelope: { attack: 0.001, decay: 0.22, release: 0.12 },
      harmonicity: 5.1,
      modulationIndex: 22,
      resonance: 4200,
      octaves: 1.1,
    }).connect(this.sfx);
    this.glass.volume.value = -3;
    this.whoosh = new Tone.NoiseSynth({
      noise: { type: "brown" },
      envelope: { attack: 0.012, decay: 0.22, sustain: 0, release: 0.1 },
    }).connect(this.sfx);
    this.whoosh.volume.value = -1;
    this.shatter = new Tone.NoiseSynth({
      noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.32, sustain: 0, release: 0.18 },
    }).connect(this.sfx);
    this.shatter.volume.value = -2;
    const types: OscillatorType[] = ["triangle", "sine", "sawtooth", "sine", "square", "triangle"];
    FACE_ORDER.forEach((id, i) => {
      const pan = new Tone.Panner([-0.7, 0.55, -0.4, 0.4, -0.2, 0.25][i]!).connect(this.music);
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: types[i]! },
        envelope: { attack: 0.02, decay: 0.18, sustain: 0.12, release: 0.28 },
      }).connect(pan);
      synth.volume.value = -12;
      this.voices.push({ synth, pan });
      void id;
    });
    this.tensionOsc = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "sawtooth" },
      envelope: { attack: 0.3, decay: 0.2, sustain: 0.5, release: 0.6 },
    }).connect(this.tension);
    this.tensionOsc.volume.value = -16;
  }

  async unlock(): Promise<void> {
    if (this.started) return;
    if (this.unlocking) return this.unlocking;
    this.unlocking = this.begin();
    try {
      await this.unlocking;
    } finally {
      this.unlocking = null;
    }
  }

  private async begin(): Promise<void> {
    await Tone.start();
    if (this.started) return;
    const transport = Tone.getTransport();
    transport.bpm.value = 96;
    this.lastBpm = 96;
    this.loop = new Tone.Loop((time) => this.tick(time), "8n").start(0);
    transport.start();
    const now = Tone.now() + 0.02;
    this.pad.triggerAttack(PROGRESSION[0]!, this.at(this.pad, now));
    this.tensionOsc.triggerAttack(["A3", "Eb4", "G4"], this.at(this.tensionOsc, now));
    this.started = true;
    this.applyTelemetry();
  }

  get unlocked(): boolean {
    return this.started;
  }

  captureStream(): MediaStream {
    if (!this.tap) {
      this.tap = Tone.getContext().createMediaStreamDestination();
      this.master.connect(this.tap);
    }
    return this.tap.stream;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.started) return;
    this.master.gain.rampTo(muted ? 0 : 0.78, 0.05);
  }

  setTelemetry(t: ScoreTelemetry): void {
    this.telemetry = t;
    if (!this.started) return;
    this.applyTelemetry();
  }

  private applyTelemetry(): void {
    const t = this.telemetry;
    const bpm = 90 + t.activeFaces * 3 + t.pressure * 16;
    const tension = t.pressure > 0.55 ? 0.18 + t.pressure * 0.35 : 0.02;
    if (Math.abs(bpm - this.lastBpm) > 0.35) {
      this.lastBpm = bpm;
      Tone.getTransport().bpm.rampTo(bpm, 0.4);
    }
    if (Math.abs(tension - this.lastTension) > 0.01) {
      this.lastTension = tension;
      this.tension.gain.rampTo(tension, 0.3);
    }
  }

  play(kind: "shift" | "rotate" | "lock" | "clear" | "warn" | "affinity" | "ring" | "cube" | "edge", face: FaceId): void {
    if (!this.started || this.muted) return;
    const voice = this.voices[FACE_ORDER.indexOf(face)] ?? this.voices[0]!;
    const hz = FACE_BY_ID[face].voiceHz;
    const when = this.nextTime();
    if (kind === "shift") {
      this.lead.triggerAttackRelease(1860, 0.035, this.at(this.lead, when), 0.9);
      this.noise.triggerAttackRelease(0.035, this.at(this.noise, when), 0.6);
    } else if (kind === "rotate") {
      this.whoosh.triggerAttackRelease(0.24, this.at(this.whoosh, when), 1);
      this.lead.triggerAttackRelease(740, 0.07, this.at(this.lead, when + 0.02), 0.4);
    } else if (kind === "lock") {
      this.glass.triggerAttackRelease(1480, 0.18, this.at(this.glass, when), 0.9);
      this.thud.triggerAttackRelease(hz * 0.5, 0.1, this.at(this.thud, when), 0.45);
    } else if (kind === "clear") {
      this.shatter.triggerAttackRelease(0.28, this.at(this.shatter, when), 0.95);
      this.glass.triggerAttackRelease(2100, 0.16, this.at(this.glass, when + 0.02), 0.55);
      this.glass.triggerAttackRelease(2800, 0.12, this.at(this.glass, when + 0.07), 0.35);
    } else if (kind === "warn") {
      voice.synth.triggerAttackRelease(hz * 0.75, "8n", this.at(voice.synth, when), 0.22);
    } else if (kind === "affinity") {
      voice.synth.triggerAttackRelease([hz * 1.25, hz * 1.5, hz * 2], "8n", this.at(voice.synth, when), 0.26);
    } else if (kind === "ring") {
      this.shatter.triggerAttackRelease(0.36, this.at(this.shatter, when), 0.8);
      this.glass.triggerAttackRelease(980, 0.28, this.at(this.glass, when), 0.7);
      this.lead.triggerAttackRelease(1320, 0.12, this.at(this.lead, when + 0.04), 0.4);
    } else if (kind === "cube") {
      this.shatter.triggerAttackRelease(0.42, this.at(this.shatter, when), 0.9);
      this.glass.triggerAttackRelease(660, 0.4, this.at(this.glass, when), 0.75);
      this.pad.triggerAttackRelease(["A3", "E4", "A4", "C#5", "E5"], "1n", this.at(this.pad, when), 0.28);
    } else {
      this.whoosh.triggerAttackRelease(0.26, this.at(this.whoosh, when), 0.9);
      this.noise.triggerAttackRelease(0.08, this.at(this.noise, when + 0.04), 0.35);
      this.glass.triggerAttackRelease(1180, 0.1, this.at(this.glass, when + 0.08), 0.4);
    }
  }

  dispose(): void {
    this.loop?.dispose();
    Tone.getTransport().stop();
    Tone.getTransport().cancel();
    this.bass.dispose();
    this.pad.dispose();
    this.lead.dispose();
    this.noise.dispose();
    this.thud.dispose();
    this.glass.dispose();
    this.whoosh.dispose();
    this.shatter.dispose();
    for (const v of this.voices) {
      v.synth.dispose();
      v.pan.dispose();
    }
    this.tensionOsc.dispose();
    this.tension.dispose();
    this.music.dispose();
    this.sfx.dispose();
    this.master.dispose();
  }

  private nextTime(): number {
    const now = Tone.now() + 0.02;
    const when = Math.max(now, this.lastVoiceAt + 0.03);
    this.lastVoiceAt = when;
    return when;
  }

  private at(target: object, requested: number): number {
    return this.clock.schedule(target, requested, Tone.now());
  }

  private tick(time: number): void {
    const t = this.telemetry;
    const chord = PROGRESSION[Math.floor(this.step / 8) % PROGRESSION.length]!;
    const root = chord[0]!;
    this.bass.triggerAttackRelease(root, "8n", this.at(this.bass, time), 0.42 + t.pressure * 0.2);
    if (this.step % 8 === 0) {
      this.pad.triggerAttackRelease(chord, "2n", this.at(this.pad, time), 0.22);
    }
    const faceCount = Math.max(1, t.activeFaces);
    for (let i = 0; i < faceCount; i++) {
      if ((this.step + i) % 2 !== 0) continue;
      const id = FACE_ORDER[i]!;
      const hz = FACE_BY_ID[id].voiceHz * (i % 2 === 0 ? 2 : 1.5);
      this.voices[i]!.synth.triggerAttackRelease(hz, "16n", this.at(this.voices[i]!.synth, time + 0.01 * i), 0.1 + t.intensity * 0.08);
    }
    if (t.pressure > 0.7) {
      this.voices[0]!.synth.triggerAttackRelease(
        FACE_BY_ID[t.focus].voiceHz * 3,
        "16n",
        this.at(this.voices[0]!.synth, time + 0.02),
        0.12,
      );
    }
    this.step++;
  }
}

/** Offline adaptive mix for the intro film. Stereo, no voice, no third-party samples. */
export async function renderIntroMix(seconds = 36): Promise<Tone.ToneAudioBuffer> {
  return Tone.Offline(() => {
    const master = new Tone.Gain(0.72).toDestination();
    const bass = new Tone.MonoSynth({
      oscillator: { type: "triangle" },
      envelope: { attack: 0.02, decay: 0.16, sustain: 0.4, release: 0.24 },
    }).connect(master);
    const pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "sine" },
      envelope: { attack: 0.35, decay: 0.2, sustain: 0.6, release: 0.9 },
    }).connect(master);
    const voices = FACE_ORDER.map((id, i) => {
      const pan = new Tone.Panner([-0.65, 0.5, -0.35, 0.35, -0.15, 0.2][i]!).connect(master);
      const voice = new Tone.Synth({
        oscillator: { type: i % 2 === 0 ? "triangle" : "sine" },
        envelope: { attack: 0.01, decay: 0.16, sustain: 0.05, release: 0.18 },
      }).connect(pan);
      voice.volume.value = -9;
      void id;
      return voice;
    });
    pad.triggerAttack(PROGRESSION[0]!, 0.05);
    const step = 60 / 96 / 2;
    for (let t = 0, i = 0; t < seconds - 0.2; t += step, i++) {
      const faces = t < 6 ? 1 : t < 12 ? 2 : t < 18 ? 3 : t < 24 ? 4 : t < 30 ? 5 : 6;
      const chord = PROGRESSION[Math.floor(i / 8) % PROGRESSION.length]!;
      bass.triggerAttackRelease(chord[0]!, "8n", t, 0.4);
      if (i % 8 === 0) pad.triggerAttackRelease(chord, "2n", t, 0.2);
      for (let f = 0; f < faces; f++) {
        if ((i + f) % 2 !== 0) continue;
        voices[f]!.triggerAttackRelease(FACE_BY_ID[FACE_ORDER[f]!].voiceHz * 2, "16n", t + 0.012 * f, 0.11);
      }
    }
    pad.triggerRelease(PROGRESSION[0]!, seconds - 0.4);
  }, seconds, 2);
}

export function audioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const channels = buffer.numberOfChannels;
  const rate = buffer.sampleRate;
  const samples = buffer.length;
  const bytes = samples * channels * 2;
  const out = new ArrayBuffer(44 + bytes);
  const view = new DataView(out);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, bytes, true);
  let o = 44;
  const chans = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  for (let i = 0; i < samples; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, chans[c]![i]!));
      view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return out;
}

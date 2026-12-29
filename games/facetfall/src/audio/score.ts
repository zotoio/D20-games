import * as Tone from "tone";
import { FACE_BY_ID, type FaceId } from "../content/index.ts";

export interface ScoreTelemetry {
  activeFaces: number;
  pressure: number;
  focus: FaceId;
  intensity: number;
}

const FACE_ORDER: FaceId[] = ["dawn", "tide", "grove", "ember", "dusk", "void"];

/** Adaptive cube score: one voice per face, layers open as more faces wake up. */
export class FacetfallScore {
  private started = false;
  private muted = false;
  private readonly master = new Tone.Gain(0.72).toDestination();
  private readonly music = new Tone.Gain(0.55).connect(this.master);
  private readonly sfx = new Tone.Gain(0.9).connect(this.master);
  private readonly voices: Tone.PolySynth[] = [];
  private readonly bass: Tone.MonoSynth;
  private readonly pad: Tone.PolySynth;
  private loop: Tone.Loop | null = null;
  private step = 0;
  private lastVoiceAt = 0;
  private telemetry: ScoreTelemetry = { activeFaces: 1, pressure: 0, focus: "dawn", intensity: 0.2 };

  constructor() {
    this.bass = new Tone.MonoSynth({
      oscillator: { type: "sawtooth" },
      envelope: { attack: 0.02, decay: 0.2, sustain: 0.4, release: 0.3 },
      filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.3, release: 0.4, baseFrequency: 80, octaves: 2.2 },
    }).connect(this.music);
    this.pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.4, decay: 0.3, sustain: 0.6, release: 1.2 },
    }).connect(this.music);
    for (const id of FACE_ORDER) {
      const voice = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sine" },
        envelope: { attack: 0.01, decay: 0.18, sustain: 0.05, release: 0.2 },
      }).connect(this.sfx);
      voice.set({ volume: -8 });
      this.voices.push(voice);
      void id;
    }
  }

  async unlock(): Promise<void> {
    if (this.started) return;
    await Tone.start();
    this.started = true;
    const transport = Tone.getTransport();
    transport.bpm.value = 92;
    this.loop = new Tone.Loop((time) => this.tick(time), "8n").start(0);
    transport.start();
    this.pad.triggerAttack(["A2", "E3", "B3"], Tone.now() + 0.02);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.master.gain.rampTo(muted ? 0 : 0.72, 0.05);
  }

  setTelemetry(t: ScoreTelemetry): void {
    this.telemetry = t;
    Tone.getTransport().bpm.rampTo(88 + t.activeFaces * 4 + t.pressure * 18, 0.4);
  }

  play(kind: "shift" | "rotate" | "lock" | "clear" | "warn" | "affinity" | "ring" | "cube" | "edge", face: FaceId): void {
    if (!this.started || this.muted) return;
    const voice = this.voices[FACE_ORDER.indexOf(face)] ?? this.voices[0]!;
    const hz = FACE_BY_ID[face].voiceHz;
    const when = this.nextTime();
    if (kind === "shift") voice.triggerAttackRelease(hz, "32n", when);
    else if (kind === "rotate") voice.triggerAttackRelease(hz * 1.25, "16n", when);
    else if (kind === "lock") voice.triggerAttackRelease(hz * 0.5, "16n", when);
    else if (kind === "clear") voice.triggerAttackRelease([hz, hz * 1.5, hz * 2], "8n", when);
    else if (kind === "warn") voice.triggerAttackRelease(hz * 0.75, "8n", when);
    else if (kind === "affinity") voice.triggerAttackRelease(hz * 1.125, "8n", when);
    else if (kind === "ring") this.pad.triggerAttackRelease(["A3", "C#4", "E4", "G#4"], "2n", when);
    else if (kind === "cube") this.pad.triggerAttackRelease(["A3", "E4", "A4", "C#5"], "1n", when);
    else voice.triggerAttackRelease(hz * 1.33, "16n", when);
  }

  dispose(): void {
    this.loop?.dispose();
    Tone.getTransport().stop();
    Tone.getTransport().cancel();
    this.bass.dispose();
    this.pad.dispose();
    for (const v of this.voices) v.dispose();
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

  private tick(time: number): void {
    const t = this.telemetry;
    const roots = [55, 55, 65.4, 73.4];
    const root = roots[this.step % roots.length]!;
    this.bass.triggerAttackRelease(root, "8n", time, 0.5 + t.pressure * 0.3);
    if (t.activeFaces >= 2 && this.step % 2 === 0) {
      this.voices[1]!.triggerAttackRelease(FACE_BY_ID.tide.voiceHz, "16n", time + 0.01, 0.15);
    }
    if (t.activeFaces >= 4 && this.step % 4 === 2) {
      this.voices[3]!.triggerAttackRelease(FACE_BY_ID.ember.voiceHz * 2, "16n", time + 0.012, 0.12);
    }
    if (t.pressure > 0.7) this.voices[0]!.triggerAttackRelease(FACE_BY_ID[t.focus].voiceHz * 0.5, "8n", time + 0.014, 0.2);
    this.step++;
  }
}

/** Offline adaptive mix for the intro film. No voice, no third-party samples. */
export async function renderIntroMix(seconds = 18): Promise<Tone.ToneAudioBuffer> {
  return Tone.Offline(() => {
    const master = new Tone.Gain(0.7).toDestination();
    const bass = new Tone.MonoSynth({
      oscillator: { type: "sawtooth" },
      envelope: { attack: 0.02, decay: 0.18, sustain: 0.35, release: 0.25 },
    }).connect(master);
    const pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.3, decay: 0.2, sustain: 0.55, release: 0.8 },
    }).connect(master);
    const voices = FACE_ORDER.map((id) => {
      const voice = new Tone.Synth({ oscillator: { type: "sine" }, envelope: { attack: 0.01, decay: 0.16, sustain: 0.04, release: 0.18 } }).connect(
        master,
      );
      voice.volume.value = -10;
      void id;
      return voice;
    });
    pad.triggerAttack(["A2", "E3", "B3"], 0.05);
    const step = 60 / 92 / 2;
    const roots = [55, 55, 65.4, 73.4];
    for (let t = 0, i = 0; t < seconds - 0.2; t += step, i++) {
      const faces = t < 4 ? 1 : t < 8 ? 2 : t < 13 ? 4 : 6;
      const pressure = Math.min(1, t / seconds);
      bass.triggerAttackRelease(roots[i % roots.length]!, "8n", t, 0.45 + pressure * 0.25);
      voices[0]!.triggerAttackRelease(FACE_BY_ID.dawn.voiceHz, "16n", t + 0.01, 0.12);
      if (faces >= 2) voices[1]!.triggerAttackRelease(FACE_BY_ID.tide.voiceHz, "16n", t + 0.03, 0.1);
      if (faces >= 4) voices[3]!.triggerAttackRelease(FACE_BY_ID.ember.voiceHz * 2, "16n", t + 0.05, 0.09);
      if (faces >= 6 && i % 4 === 0) voices[5]!.triggerAttackRelease(FACE_BY_ID.void.voiceHz, "8n", t + 0.07, 0.08);
    }
    pad.triggerRelease(["A2", "E3", "B3"], seconds - 0.4);
  }, seconds);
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

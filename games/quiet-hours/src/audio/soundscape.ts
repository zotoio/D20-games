import { AUDIO_DEFAULTS, type EmotionalState } from "../content/index.ts";
import type { FoleyCue, GameSettings } from "../world/index.ts";

/**
 * Ultra adaptive procedural WebAudio soundtrack & tactile foley synthesizer
 * with synthesized coastal convolution reverb & warm stereo slapback delay.
 * Zero external audio assets, zero Stable Audio 3, zero TTS / spoken voice.
 */
export class QuietHoursAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private foleyGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private droneOscA: OscillatorNode | null = null;
  private droneOscB: OscillatorNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private activeEmotion: EmotionalState = "overbooked";
  private pulseAcc = 0;
  private rainAcc = 0;
  private motifStep = 0;
  private started = false;
  private muted = false;
  private volume: number = AUDIO_DEFAULTS.masterVolume;

  /** Deterministic synthetic room/harbour impulse response for ConvolverNode reverb. */
  private buildCoastalImpulse(ctx: AudioContext): AudioBuffer {
    const seconds = 1.9;
    const len = Math.floor(ctx.sampleRate * seconds);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    let s = 20261228;
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const white = (s / 4294967296) * 2 - 1;
        const decay = (1 - i / len) ** 2.6;
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * decay * 0.65;
      }
    }
    return impulse;
  }

  /** Unlocks/creates the Web Audio graph on first user gesture (no-op in headless/unsupported envs). */
  unlock(): void {
    if (this.started) {
      if (this.ctx?.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const Ctor =
      typeof window !== "undefined"
        ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      const music = ctx.createGain();
      const foley = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      music.gain.value = AUDIO_DEFAULTS.musicVolume;
      foley.gain.value = AUDIO_DEFAULTS.foleyVolume;

      // Warm coastal convolution space + subtle delay bus
      const convolver = ctx.createConvolver();
      convolver.buffer = this.buildCoastalImpulse(ctx);
      const reverbReturn = ctx.createGain();
      reverbReturn.gain.value = 0.34;
      const send = ctx.createGain();
      send.gain.value = 0.55;
      send.connect(convolver);
      convolver.connect(reverbReturn);
      reverbReturn.connect(master);

      const delay = ctx.createDelay(0.6);
      delay.delayTime.value = 0.28;
      const delayFb = ctx.createGain();
      delayFb.gain.value = 0.22;
      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = "lowpass";
      delayFilter.frequency.value = 1100;
      send.connect(delay);
      delay.connect(delayFilter);
      delayFilter.connect(delayFb);
      delayFb.connect(delay);
      delayFilter.connect(reverbReturn);

      music.connect(master);
      music.connect(send);
      foley.connect(master);
      master.connect(ctx.destination);

      // Continuous low-key harmonic bed
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 320;
      filter.Q.value = 1.1;

      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = "triangle";
      oscB.type = "sine";
      oscA.frequency.value = 110;
      oscB.frequency.value = 165;
      const bedGain = ctx.createGain();
      bedGain.gain.value = 0.075;
      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(bedGain);
      bedGain.connect(music);
      oscA.start();
      oscB.start();

      // Filtered coastal breeze / rain / paper-air pink noise bed
      const bufLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let seed = 1337;
      for (let i = 0; i < bufLen; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const white = (seed / 4294967296) * 2 - 1;
        b0 = 0.96 * b0 + 0.04 * white;
        data[i] = b0 * 1.4;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;
      const nFilter = ctx.createBiquadFilter();
      nFilter.type = "bandpass";
      nFilter.frequency.value = 720;
      nFilter.Q.value = 0.9;
      const nGain = ctx.createGain();
      nGain.gain.value = 0.03;
      noiseSrc.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(music);
      noiseSrc.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.musicGain = music;
      this.foleyGain = foley;
      this.reverbSend = send;
      this.droneOscA = oscA;
      this.droneOscB = oscB;
      this.droneFilter = filter;
      this.noiseSource = noiseSrc;
      this.noiseFilter = nFilter;
      this.noiseGain = nGain;
      this.started = true;
      this.applyEmotionBed(this.activeEmotion);
    } catch {
      this.started = false;
    }
  }

  applySettings(settings: GameSettings): void {
    this.muted = settings.muted;
    this.volume = settings.masterVolume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setEmotion(emotion: EmotionalState): void {
    if (emotion === this.activeEmotion) return;
    this.activeEmotion = emotion;
    this.applyEmotionBed(emotion);
  }

  private applyEmotionBed(emotion: EmotionalState): void {
    if (!this.ctx || !this.droneOscA || !this.droneOscB || !this.droneFilter || !this.noiseFilter || !this.noiseGain) return;
    const now = this.ctx.currentTime;
    const tau = 0.5;
    if (emotion === "overbooked") {
      this.droneOscA.frequency.setTargetAtTime(98.0, now, tau);
      this.droneOscB.frequency.setTargetAtTime(146.83, now, tau);
      this.droneFilter.frequency.setTargetAtTime(260, now, tau);
      this.noiseFilter.frequency.setTargetAtTime(540, now, tau);
      this.noiseGain.gain.setTargetAtTime(0.025, now, tau);
    } else if (emotion === "dissociated") {
      this.droneOscA.frequency.setTargetAtTime(146.83, now, tau);
      this.droneOscB.frequency.setTargetAtTime(220.0, now, tau);
      this.droneFilter.frequency.setTargetAtTime(420, now, tau);
      this.noiseFilter.frequency.setTargetAtTime(980, now, tau);
      this.noiseGain.gain.setTargetAtTime(0.055, now, tau);
    } else if (emotion === "unspoken_storm") {
      this.droneOscA.frequency.setTargetAtTime(65.41, now, tau);
      this.droneOscB.frequency.setTargetAtTime(98.0, now, tau);
      this.droneFilter.frequency.setTargetAtTime(230, now, tau);
      this.noiseFilter.frequency.setTargetAtTime(1450, now, tau);
      this.noiseGain.gain.setTargetAtTime(0.075, now, tau);
    } else {
      this.droneOscA.frequency.setTargetAtTime(146.83, now, tau);
      this.droneOscB.frequency.setTargetAtTime(185.0, now, tau);
      this.droneFilter.frequency.setTargetAtTime(540, now, tau);
      this.noiseFilter.frequency.setTargetAtTime(620, now, tau);
      this.noiseGain.gain.setTargetAtTime(0.032, now, tau);
    }
  }

  /** Drives sparse Ultra emotional-state musical motifs + rain-on-glass micro-droplets. */
  step(dt: number): void {
    if (!this.started || !this.ctx || !this.musicGain || this.muted || this.ctx.state !== "running") return;

    // Subtle rain-on-glass droplets during unspoken_storm
    if (this.activeEmotion === "unspoken_storm") {
      this.rainAcc += dt;
      if (this.rainAcc >= 0.43) {
        this.rainAcc = 0;
        const now = this.ctx.currentTime;
        const drop = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        drop.type = "sine";
        const f = 1400 + ((this.motifStep * 271) % 900);
        drop.frequency.setValueAtTime(f, now);
        drop.frequency.exponentialRampToValueAtTime(f * 0.65, now + 0.035);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.018, now + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
        drop.connect(env);
        env.connect(this.reverbSend ?? this.musicGain);
        drop.start(now);
        drop.stop(now + 0.05);
      }
    }

    this.pulseAcc += dt;
    const interval =
      this.activeEmotion === "overbooked"
        ? 0.71
        : this.activeEmotion === "unspoken_storm"
          ? 1.95
          : this.activeEmotion === "dissociated"
            ? 2.35
            : 1.32;
    if (this.pulseAcc < interval) return;
    this.pulseAcc = 0;
    this.motifStep = (this.motifStep + 1) % 8;

    const now = this.ctx.currentTime;
    if (this.activeEmotion === "overbooked") {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(this.motifStep % 2 === 0 ? 780 : 620, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.055, now + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      osc.connect(env);
      env.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (this.activeEmotion === "dissociated") {
      const notes = [587.33, 659.25, 739.99, 880.0];
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(notes[this.motifStep % notes.length]!, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.032, now + 0.55);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
      osc.connect(env);
      env.connect(this.reverbSend ?? this.musicGain);
      osc.start(now);
      osc.stop(now + 1.95);
    } else if (this.activeEmotion === "unspoken_storm") {
      const notes = [130.81, 155.56, 146.83, 196.0];
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      osc.type = "sawtooth";
      filt.type = "lowpass";
      filt.frequency.value = 320;
      osc.frequency.setValueAtTime(notes[this.motifStep % notes.length]!, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.042, now + 0.45);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
      osc.connect(filt);
      filt.connect(env);
      env.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 1.65);
    } else {
      // Multi-harmonic warm felt-piano note routed into the coastal convolution room
      const notes = [293.66, 369.99, 440.0, 493.88, 587.33, 440.0, 369.99, 329.63];
      const fundamental = notes[this.motifStep]!;
      const body = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      body.type = "sine";
      overtone.type = "triangle";
      body.frequency.setValueAtTime(fundamental, now);
      overtone.frequency.setValueAtTime(fundamental * 2, now);
      const ovGain = this.ctx.createGain();
      ovGain.gain.value = 0.16;
      filt.type = "lowpass";
      filt.frequency.setValueAtTime(1400, now);
      filt.frequency.exponentialRampToValueAtTime(420, now + 0.85);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.056, now + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
      body.connect(filt);
      overtone.connect(ovGain);
      ovGain.connect(filt);
      filt.connect(env);
      env.connect(this.musicGain);
      body.start(now);
      overtone.start(now);
      body.stop(now + 1.3);
      overtone.stop(now + 1.3);
    }
  }

  /** Tactile procedural foley cues routed with subtle acoustic room ambience. */
  playFoley(cue: FoleyCue): void {
    if (!this.started || !this.ctx || !this.foleyGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.connect(env);
    env.connect(this.foleyGain);

    if (cue === "foghorn") {
      osc.type = "sawtooth";
      const filt = this.ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 230;
      osc.disconnect();
      osc.connect(filt);
      filt.connect(env);
      if (this.reverbSend) env.connect(this.reverbSend);
      osc.frequency.setValueAtTime(92, now);
      osc.frequency.linearRampToValueAtTime(86, now + 1.1);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.1, now + 0.16);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
      osc.start(now);
      osc.stop(now + 1.3);
      return;
    }

    if (cue === "rewind") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.25);
      env.gain.setValueAtTime(0.085, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);
      if (this.reverbSend) env.connect(this.reverbSend);
      osc.start(now);
      osc.stop(now + 0.29);
      return;
    }

    const freqMap: Record<Exclude<FoleyCue, "foghorn" | "rewind">, [number, number, number]> = {
      brush: [340, 260, 0.09],
      brass: [860, 520, 0.11],
      plug: [440, 175, 0.06],
      rain: [1150, 740, 0.12],
      bloom: [440, 587, 0.32],
      press: [140, 78, 0.09],
      echo: [520, 780, 0.36],
      creak: [240, 185, 0.18],
      water: [310, 480, 0.16],
    };
    const [f0, f1, dur] = freqMap[cue];
    osc.type = cue === "bloom" || cue === "echo" ? "sine" : "triangle";
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
    env.gain.setValueAtTime(0.075, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    if ((cue === "bloom" || cue === "echo" || cue === "water") && this.reverbSend) {
      env.connect(this.reverbSend);
    }
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  get running(): boolean {
    return this.started;
  }

  dispose(): void {
    try {
      this.droneOscA?.stop();
      this.droneOscB?.stop();
      this.noiseSource?.stop();
      void this.ctx?.close();
    } catch {
      // ignore teardown errors
    }
    this.ctx = null;
    this.started = false;
  }
}

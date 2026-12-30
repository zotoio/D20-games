import { FACE_BY_ID, type FaceId } from "../content/index.ts";
import { AudioClock } from "./schedule.ts";
import {
  ACID_PATTERN,
  BASS_PATTERN,
  CLOSED_HAT_PATTERN,
  computeDrive,
  computeTempoBpm,
  isBarBoundary,
  KICK_STEPS,
  LOSS_STINGER_MIDI,
  midiToHz,
  MUSIC_GAIN,
  OPEN_HAT_STEPS,
  resolveLayers,
  SFX_GAIN,
  STAB_PATTERN,
  STEPS_PER_BAR,
  STINGER_DURATION_SEC,
  TECHNO_BPM_MIN,
  TECHNO_PROGRESSION,
  WIN_STINGER_MIDI,
  type TechnoLayers,
  type TechnoTelemetry,
} from "./techno.ts";

export type ScoreTelemetry = TechnoTelemetry;

const FACE_ORDER: FaceId[] = ["dawn", "tide", "ember", "grove", "dusk", "void"];
const FACE_PAN: Record<FaceId, number> = {
  dawn: 0,
  tide: 0.72,
  ember: -0.72,
  grove: 0.38,
  dusk: -0.18,
  void: 0.18,
};

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.14;

/** Adaptive native-WebAudio driving techno score with bar-boundary layers, -6 dB SFX, and clean game-over stinger. */
export class FacetfallScore {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sidechain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private delayIn: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private tap: MediaStreamAudioDestinationNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private started = false;
  private muted = false;
  private running = false;
  private stingerActive = false;
  private unlocking: Promise<void> | null = null;
  private step = 0;
  private barIndex = 0;
  private nextStepTime = 0;
  private bpm = TECHNO_BPM_MIN;
  private layers: TechnoLayers = { padAndKick: true, hats: false, bass: false, stabs: false, acid: false };
  private fillStepsLeft = 0;
  private readonly clock = new AudioClock();
  private lastVoiceAt = 0;
  private telemetry: ScoreTelemetry = {
    activeFaces: 1,
    pressure: 0,
    focus: "dawn",
    intensity: 0,
    chapter: 1,
    lines: 0,
    speed: 1,
  };
  private readonly schedTargets = {
    kick: {},
    hat: {},
    bass: {},
    pad: {},
    stab: {},
    acid: {},
    sfx: {},
    duck: {},
  };

  async unlock(): Promise<void> {
    if (this.started && this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume().catch(() => {});
      return;
    }
    if (this.unlocking) return this.unlocking;
    this.unlocking = this.initOnGesture();
    try {
      await this.unlocking;
    } finally {
      this.unlocking = null;
    }
  }

  /** A failed init leaves `started` false, so the next user gesture retries it. */
  private async initOnGesture(): Promise<void> {
    try {
      await this.begin();
    } catch {
      this.started = false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AudioCtor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    this.ctx = new AudioCtor({ latencyHint: "interactive" });
    return this.ctx;
  }

  private async begin(): Promise<void> {
    if (this.started) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(this.muted ? 0 : 0.9, ctx.currentTime);
    master.connect(ctx.destination);
    if (this.tap) master.connect(this.tap);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-12, ctx.currentTime);
    comp.knee.setValueAtTime(14, ctx.currentTime);
    comp.ratio.setValueAtTime(4, ctx.currentTime);
    comp.attack.setValueAtTime(0.004, ctx.currentTime);
    comp.release.setValueAtTime(0.14, ctx.currentTime);
    comp.connect(master);

    const musicBus = ctx.createGain();
    musicBus.gain.setValueAtTime(MUSIC_GAIN, ctx.currentTime);
    musicBus.connect(comp);

    const sidechain = ctx.createGain();
    sidechain.gain.setValueAtTime(1, ctx.currentTime);
    sidechain.connect(musicBus);

    const sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime(SFX_GAIN, ctx.currentTime);
    sfxBus.connect(comp);

    // Subtle stereo slapback delay for techno stabs, hats, and glass shimmer.
    const delayIn = ctx.createGain();
    delayIn.gain.setValueAtTime(0.28, ctx.currentTime);
    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.36, ctx.currentTime);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = "lowpass";
    delayFilter.frequency.setValueAtTime(2600, ctx.currentTime);
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.34, ctx.currentTime);
    delayIn.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delay);
    delayFilter.connect(sidechain);

    this.master = master;
    this.musicBus = musicBus;
    this.sidechain = sidechain;
    this.sfxBus = sfxBus;
    this.delayIn = delayIn;
    this.noiseBuffer = createNoiseBuffer(ctx);

    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    this.started = true;
    this.startLoop();
  }

  get unlocked(): boolean {
    return this.started;
  }

  get state(): {
    bpm: number;
    layers: TechnoLayers;
    barIndex: number;
    step: number;
    energy: number;
    running: boolean;
    stingerActive: boolean;
    musicGain: number;
    sfxGain: number;
  } {
    return {
      bpm: this.bpm,
      layers: { ...this.layers },
      barIndex: this.barIndex,
      step: this.step,
      energy: computeDrive({ ...this.telemetry, barIndex: this.barIndex }),
      running: this.running,
      stingerActive: this.stingerActive,
      musicGain: MUSIC_GAIN,
      sfxGain: SFX_GAIN,
    };
  }

  startLoop(): void {
    if (!this.ctx || !this.musicBus || this.running) return;
    const now = this.ctx.currentTime;
    this.step = 0;
    this.barIndex = 0;
    this.stingerActive = false;
    this.fillStepsLeft = 0;
    this.bpm = computeTempoBpm({ ...this.telemetry, barIndex: 0 });
    this.layers = resolveLayers({ ...this.telemetry, barIndex: 0 });
    this.nextStepTime = now + 0.04;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(Math.max(0.0001, this.musicBus.gain.value), now);
    this.musicBus.gain.linearRampToValueAtTime(MUSIC_GAIN, now + 0.08);
    if (this.sidechain) {
      this.sidechain.gain.cancelScheduledValues(now);
      this.sidechain.gain.setValueAtTime(1, now);
    }
    this.running = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.schedulerTick(), LOOKAHEAD_MS);
    this.schedulerTick();
  }

  captureStream(): MediaStream {
    const ctx = this.ensureContext();
    if (!ctx) return new MediaStream();
    if (!this.tap) {
      this.tap = ctx.createMediaStreamDestination();
      this.master?.connect(this.tap);
    }
    return this.tap.stream;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(muted ? 0 : 0.9, now + 0.05);
  }

  setTelemetry(t: ScoreTelemetry): void {
    this.telemetry = t;
    if (!this.started) return;
    const nextBpm = computeTempoBpm({ ...t, barIndex: this.barIndex });
    // Smooth incremental tempo adjustment without jumps.
    this.bpm = Math.round((this.bpm * 0.72 + nextBpm * 0.28) * 10) / 10;
  }

  /** Immediately stop the techno loop with zero lingering drone, play a short clean stinger (< 1.5s), then silence. */
  playGameOver(won = false): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    this.fillStepsLeft = 0;
    if (!this.ctx || !this.musicBus || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    // Fade music & delay cleanly to silence within 60ms so zero drone remains.
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(Math.max(0.0001, this.musicBus.gain.value), now);
    this.musicBus.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    if (this.delayIn) {
      this.delayIn.gain.cancelScheduledValues(now);
      this.delayIn.gain.setValueAtTime(Math.max(0.0001, this.delayIn.gain.value), now);
      this.delayIn.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    }
    this.stingerActive = true;
    const notes = won ? WIN_STINGER_MIDI : LOSS_STINGER_MIDI;
    const spacing = won ? 0.12 : 0.11;
    const total = STINGER_DURATION_SEC;
    notes.forEach((midi, idx) => {
      const start = this.at(this.schedTargets.sfx, now + 0.04 + idx * spacing);
      const decay = Math.max(0.24, total - (0.04 + idx * spacing) - 0.06);
      this.triggerBell(midiToHz(midi), start, decay, won ? 0.22 : 0.2, 0, this.sfxBus!);
    });
    // Soft low crystalline resolution thud that ends well before 1.5s.
    const subStart = this.at(this.schedTargets.kick, now + 0.05);
    this.triggerSubDrop(won ? 110 : 72, won ? 82 : 41, subStart, 0.42, 0.22, this.sfxBus);
    setTimeout(() => {
      this.stingerActive = false;
    }, Math.ceil(total * 1000));
  }

  restart(): void {
    if (!this.ctx) return;
    if (this.delayIn) {
      const now = this.ctx.currentTime;
      this.delayIn.gain.cancelScheduledValues(now);
      this.delayIn.gain.setValueAtTime(0.28, now);
    }
    this.startLoop();
  }

  play(
    kind: "shift" | "rotate" | "lock" | "clear" | "warn" | "affinity" | "ring" | "cube" | "edge",
    face: FaceId,
  ): void {
    if (!this.started || !this.ctx || !this.sfxBus || this.muted) return;
    const hz = FACE_BY_ID[face].voiceHz;
    const pan = FACE_PAN[face] ?? 0;
    const when = this.nextTime();
    if (kind === "shift") {
      this.triggerTone(1480, "triangle", when, 0.032, 0.14, pan);
      this.triggerNoiseBurst(when, 0.025, 4200, "highpass", 0.08, pan);
    } else if (kind === "rotate") {
      this.triggerNoiseBurst(when, 0.14, 1400, "bandpass", 0.16, pan);
      this.triggerTone(740, "sine", when + 0.015, 0.06, 0.1, pan);
    } else if (kind === "lock") {
      this.triggerBell(hz * 2.5, when, 0.16, 0.16, pan, this.sfxBus);
      this.triggerSubDrop(hz * 0.6, 52, when, 0.09, 0.18, this.sfxBus);
    } else if (kind === "clear") {
      this.fillStepsLeft = 4;
      this.triggerNoiseBurst(when, 0.24, 3400, "highpass", 0.24, pan);
      const chord = TECHNO_PROGRESSION[this.barIndex % TECHNO_PROGRESSION.length]!.stabMidi;
      chord.slice(1, 4).forEach((midi, i) => {
        this.triggerBell(midiToHz(midi + 12), when + i * 0.045, 0.26, 0.18, pan * 0.5, this.sfxBus!);
      });
    } else if (kind === "warn") {
      // Unfocused danger audio cue: clean panned crystalline double-pulse.
      this.triggerBell(hz * 1.5, when, 0.14, 0.24, pan, this.sfxBus);
      this.triggerBell(hz * 2, when + 0.11, 0.18, 0.2, pan, this.sfxBus);
    } else if (kind === "affinity") {
      [1.25, 1.5, 2].forEach((m, i) => {
        this.triggerBell(hz * m, when + i * 0.04, 0.28, 0.14, pan, this.sfxBus!);
      });
    } else if (kind === "ring") {
      this.fillStepsLeft = 8;
      this.triggerNoiseBurst(when, 0.3, 2800, "bandpass", 0.24, 0);
      this.triggerBell(hz * 2, when, 0.34, 0.22, pan, this.sfxBus);
    } else if (kind === "cube") {
      this.fillStepsLeft = 8;
      this.triggerBell(554.37, when, 0.5, 0.24, -0.3, this.sfxBus);
      this.triggerBell(880, when + 0.05, 0.55, 0.24, 0.3, this.sfxBus);
    } else {
      this.triggerNoiseBurst(when, 0.18, 1800, "bandpass", 0.18, pan);
      this.triggerBell(1180, when + 0.04, 0.12, 0.14, pan, this.sfxBus);
    }
  }

  dispose(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    void this.ctx?.close();
    this.ctx = null;
    this.tap = null;
    this.started = false;
    this.master = null;
    this.musicBus = null;
    this.sidechain = null;
    this.sfxBus = null;
    this.delayIn = null;
  }

  private schedulerTick(): void {
    if (!this.running || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Recover gracefully if tab was backgrounded.
    if (this.nextStepTime < now - 0.15) this.nextStepTime = now + 0.02;
    while (this.nextStepTime < now + SCHEDULE_AHEAD_SEC) {
      this.scheduleStep(this.step, this.nextStepTime);
      const sixteenth = 60 / this.bpm / 4;
      this.nextStepTime += sixteenth;
      this.step++;
    }
  }

  private scheduleStep(step: number, time: number): void {
    if (!this.ctx || !this.sidechain || !this.musicBus) return;
    const stepInBar = step % STEPS_PER_BAR;
    if (isBarBoundary(step)) {
      this.barIndex = Math.floor(step / STEPS_PER_BAR);
      this.layers = resolveLayers({ ...this.telemetry, barIndex: this.barIndex });
      this.bpm = computeTempoBpm({ ...this.telemetry, barIndex: this.barIndex });
    }
    const bar = TECHNO_PROGRESSION[this.barIndex % TECHNO_PROGRESSION.length]!;
    const energy = computeDrive({ ...this.telemetry, barIndex: this.barIndex });
    const t = this.at(this.schedTargets.duck, time);

    // Layer 0 (always): warm crystalline minor pad on bar downbeat + 4-on-the-floor kick.
    if (stepInBar === 0) {
      const barDur = (60 / this.bpm) * 4;
      this.triggerPad(bar.padMidi, this.at(this.schedTargets.pad, time), barDur * 0.96, 0.14 + energy * 0.06);
    }
    if (KICK_STEPS.includes(stepInBar)) {
      this.triggerKick(this.at(this.schedTargets.kick, time), energy);
      // Gentle sidechain pump for driving techno glue.
      this.sidechain.gain.cancelScheduledValues(t);
      this.sidechain.gain.setValueAtTime(1, t);
      this.sidechain.gain.linearRampToValueAtTime(0.58 - energy * 0.14, t + 0.012);
      this.sidechain.gain.exponentialRampToValueAtTime(1, t + 0.19);
    }

    // Layer 1: crisp closed & offbeat open hi-hats.
    if (this.layers.hats) {
      const closed = CLOSED_HAT_PATTERN[stepInBar] ?? 0;
      if (closed > 0) {
        this.triggerHat(this.at(this.schedTargets.hat, time), false, closed * (0.2 + energy * 0.16));
      }
      if (OPEN_HAT_STEPS.includes(stepInBar)) {
        this.triggerHat(this.at(this.schedTargets.hat, time), true, 0.16 + energy * 0.14);
      }
    }

    // Layer 2: rolling 16th sub/saw techno bass.
    if (this.layers.bass) {
      const vel = BASS_PATTERN[stepInBar] ?? 0;
      if (vel > 0) {
        const oct = stepInBar % 4 === 2 ? 12 : 0;
        this.triggerBass(
          midiToHz(bar.bassMidi + oct),
          this.at(this.schedTargets.bass, time),
          (60 / this.bpm / 4) * 0.88,
          vel * (0.26 + energy * 0.14),
          energy,
        );
      }
    }

    // Layer 3: syncopated resonant minor chord stabs into stereo delay.
    if (this.layers.stabs) {
      const stab = STAB_PATTERN[stepInBar] ?? 0;
      if (stab > 0) {
        this.triggerStab(bar.stabMidi, this.at(this.schedTargets.stab, time), stab * (0.14 + energy * 0.09), energy);
      }
    }

    // Layer 4: TB-303-inspired resonant acid lead sequence.
    if (this.layers.acid) {
      const offset = ACID_PATTERN[stepInBar];
      if (offset !== null && offset !== undefined) {
        const acidHz = midiToHz(bar.bassMidi + 24 + offset);
        this.triggerAcid(
          acidHz,
          this.at(this.schedTargets.acid, time),
          (60 / this.bpm / 4) * 0.85,
          0.11 + energy * 0.08,
          energy,
          stepInBar % 4 === 2 ? 1.4 : 1.0,
        );
      }
    }

    // Musical fill on line clear: tight snare/clap roll + rising arp shimmer.
    if (this.fillStepsLeft > 0) {
      const idx = 4 - (this.fillStepsLeft % 4 || 4);
      const fillHz = midiToHz(bar.stabMidi[idx % bar.stabMidi.length]! + 12);
      this.triggerSnare(this.at(this.schedTargets.hat, time), 0.12 + idx * 0.04);
      this.triggerBell(fillHz, this.at(this.schedTargets.sfx, time), 0.12, 0.1, (idx - 1.5) * 0.3, this.sidechain);
      this.fillStepsLeft--;
    }
  }

  private triggerKick(time: number, energy: number): void {
    const ctx = this.ctx!;
    const out = this.musicBus!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const peak = 128 + energy * 34;
    osc.frequency.setValueAtTime(peak, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.09);
    const amp = 0.62 + energy * 0.24;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(amp, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.24 + energy * 0.08);
    osc.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + 0.36);

    // Subtle crisp beater click.
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(2200, time);
      bp.Q.setValueAtTime(1.4, time);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.14 + energy * 0.1, time);
      cg.gain.exponentialRampToValueAtTime(0.0001, time + 0.022);
      src.connect(bp);
      bp.connect(cg);
      cg.connect(out);
      src.start(time);
      src.stop(time + 0.03);
    }
  }

  private triggerHat(time: number, open: boolean, amp: number): void {
    if (!this.noiseBuffer || !this.ctx || !this.sidechain) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(open ? 5600 : 8200, time);
    const g = ctx.createGain();
    const dur = open ? 0.14 : 0.038;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.sidechain);
    if (open && this.delayIn) g.connect(this.delayIn);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private triggerSnare(time: number, amp: number): void {
    if (!this.noiseBuffer || !this.ctx || !this.sidechain) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1950, time);
    bp.Q.setValueAtTime(0.9, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp, time + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sidechain);
    src.start(time);
    src.stop(time + 0.13);
  }

  private triggerBass(hz: number, time: number, dur: number, amp: number, energy: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz, time);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.setValueAtTime(3.2 + energy * 3.5, time);
    lp.frequency.setValueAtTime(140, time);
    lp.frequency.exponentialRampToValueAtTime(520 + energy * 480, time + 0.018);
    lp.frequency.exponentialRampToValueAtTime(160, time + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sidechain!);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerPad(midis: readonly number[], time: number, dur: number, amp: number): void {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(420, time);
    lp.frequency.linearRampToValueAtTime(980, time + dur * 0.45);
    lp.frequency.linearRampToValueAtTime(460, time + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp / Math.max(1, midis.length * 0.65), time + 0.16);
    g.gain.setValueAtTime(amp / Math.max(1, midis.length * 0.65), time + Math.max(0.2, dur - 0.35));
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    lp.connect(g);
    g.connect(this.sidechain!);
    for (let i = 0; i < midis.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(midiToHz(midis[i]!), time);
      osc.detune.setValueAtTime((i - 1.5) * 6, time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + dur + 0.04);
    }
  }

  private triggerStab(midis: readonly number[], time: number, amp: number, energy: number): void {
    const ctx = this.ctx!;
    const bp = ctx.createBiquadFilter();
    bp.type = "lowpass";
    bp.Q.setValueAtTime(4.2, time);
    bp.frequency.setValueAtTime(2200 + energy * 1400, time);
    bp.frequency.exponentialRampToValueAtTime(480, time + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp / Math.max(1, midis.length * 0.7), time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
    bp.connect(g);
    g.connect(this.sidechain!);
    if (this.delayIn) g.connect(this.delayIn);
    for (let i = 0; i < midis.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(midiToHz(midis[i]!), time);
      osc.detune.setValueAtTime((i - 2) * 5, time);
      osc.connect(bp);
      osc.start(time);
      osc.stop(time + 0.22);
    }
  }

  private triggerAcid(hz: number, time: number, dur: number, amp: number, energy: number, accent: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz, time);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.setValueAtTime(8 + energy * 6, time);
    lp.frequency.setValueAtTime(320, time);
    lp.frequency.exponentialRampToValueAtTime(1600 + energy * 1400 * accent, time + 0.02);
    lp.frequency.exponentialRampToValueAtTime(380, time + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp * accent, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sidechain!);
    if (this.delayIn) g.connect(this.delayIn);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerBell(
    hz: number,
    time: number,
    dur: number,
    amp: number,
    pan: number,
    dest: AudioNode,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz, time);
    const overtone = ctx.createOscillator();
    overtone.type = "triangle";
    overtone.frequency.setValueAtTime(hz * 2, time);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.28, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), time);
    osc.connect(g);
    overtone.connect(og);
    og.connect(g);
    g.connect(panner);
    panner.connect(dest);
    osc.start(time);
    overtone.start(time);
    osc.stop(time + dur + 0.02);
    overtone.stop(time + dur + 0.02);
  }

  private triggerTone(
    hz: number,
    type: OscillatorType,
    time: number,
    dur: number,
    amp: number,
    pan: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), time);
    osc.connect(g);
    g.connect(panner);
    panner.connect(this.sfxBus!);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private triggerSubDrop(
    startHz: number,
    endHz: number,
    time: number,
    dur: number,
    amp: number,
    dest: AudioNode,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endHz), time + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerNoiseBurst(
    time: number,
    dur: number,
    freq: number,
    type: BiquadFilterType,
    amp: number,
    pan: number,
  ): void {
    if (!this.noiseBuffer || !this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(freq, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(amp, time + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), time);
    src.connect(filt);
    filt.connect(g);
    g.connect(panner);
    panner.connect(this.sfxBus);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private nextTime(): number {
    const now = (this.ctx?.currentTime ?? 0) + 0.01;
    const when = Math.max(now, this.lastVoiceAt + 0.025);
    this.lastVoiceAt = when;
    return when;
  }

  private at(target: object, requested: number): number {
    const now = this.ctx?.currentTime ?? 0;
    return this.clock.schedule(target, requested, now);
  }
}

function createNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 0.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 0x51a9d3f;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buf;
}

/** Offline adaptive techno mix for the intro film. Pure WebAudio, stereo, no external samples. */
export async function renderIntroMix(seconds = 36): Promise<{ get(): AudioBuffer }> {
  const sampleRate = 48000;
  const offline = new OfflineAudioContext(2, Math.ceil(sampleRate * seconds), sampleRate);
  const master = offline.createGain();
  master.gain.setValueAtTime(0.75, 0);
  master.connect(offline.destination);
  const noise = createNoiseBuffer(offline);
  let t = 0;
  let step = 0;
  while (t < seconds - 0.5) {
    const barIndex = Math.floor(step / STEPS_PER_BAR);
    const faces = Math.min(6, 1 + Math.floor(t / 6));
    const telemetry: TechnoTelemetry = {
      activeFaces: faces,
      pressure: Math.min(0.85, t / seconds),
      focus: FACE_ORDER[faces - 1] ?? "dawn",
      intensity: Math.min(1, t / seconds),
      chapter: faces,
      lines: Math.floor(t * 0.5),
      barIndex,
    };
    const bpm = computeTempoBpm(telemetry);
    const layers = resolveLayers(telemetry);
    const bar = TECHNO_PROGRESSION[barIndex % TECHNO_PROGRESSION.length]!;
    const stepInBar = step % STEPS_PER_BAR;
    const dur = 60 / bpm / 4;
    if (KICK_STEPS.includes(stepInBar)) {
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(132, t);
      osc.frequency.exponentialRampToValueAtTime(44, t + 0.09);
      g.gain.setValueAtTime(0.55, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.28);
    }
    if (layers.hats && (CLOSED_HAT_PATTERN[stepInBar] ?? 0) > 0) {
      const src = offline.createBufferSource();
      src.buffer = noise;
      const hp = offline.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(OPEN_HAT_STEPS.includes(stepInBar) ? 5600 : 8000, t);
      const g = offline.createGain();
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (OPEN_HAT_STEPS.includes(stepInBar) ? 0.12 : 0.035));
      src.connect(hp);
      hp.connect(g);
      g.connect(master);
      src.start(t);
      src.stop(t + 0.14);
    }
    if (layers.bass && (BASS_PATTERN[stepInBar] ?? 0) > 0) {
      const osc = offline.createOscillator();
      const lp = offline.createBiquadFilter();
      const g = offline.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(midiToHz(bar.bassMidi + (stepInBar % 4 === 2 ? 12 : 0)), t);
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(580, t);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.85);
      osc.connect(lp);
      lp.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + dur);
    }
    t += dur;
    step++;
  }
  const rendered = await offline.startRendering();
  return { get: () => rendered };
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

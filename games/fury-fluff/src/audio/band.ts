import {
  BAR,
  chordAt,
  EnginePart,
  type EngineState,
  hz,
  LiveSession,
  MusicalActionBus,
  type MusicSeed,
  noteOf,
  subOf,
} from "@demos/audio";
import { DropRig, HarmonicEngine, LoopVoice } from "@demos/audio/tone";
import { clamp01 } from "@demos/core";
import * as Tone from "tone";
import type { FuryFluffSim, SimEvent } from "../game/types.ts";
import { createMeadowMusicSeed, FLUFF_ACTIONS, type FluffActionId } from "./actions.ts";

export type BandMode = "intro" | "play" | "paused" | "ended";

export interface BandSnapshot {
  readonly unlocked: boolean;
  readonly muted: boolean;
  readonly mode: BandMode;
  readonly bpm: number;
  readonly groove: number;
  readonly build: number;
  readonly drop: number;
  readonly occupiedSteps: number;
}

/**
 * Adaptive soundtrack & musical action-SFX engine powered by @demos/audio + Tone.js.
 * - Intro screen plays a warm low-pass meadow pulse & arpeggio bed.
 * - Gameplay opens into a full adaptive band with chord-locked mower/anger bass synth,
 *   live 2-bar player action phrase looper, and Ultra-Bass Drop on Puff-Charge.
 */
export class FuryFluffBand {
  readonly tune: MusicSeed;
  readonly session: LiveSession;
  readonly actionBus: MusicalActionBus<FluffActionId>;
  readonly enginePart: EnginePart;

  private unlocked = false;
  private muted = false;
  private disposed = false;
  private mode: BandMode = "intro";
  private stepIndex = 0;
  private beats = 0;
  private intensity = 0.2;
  private angerNorm = 0;
  private mowerThreat = 0;
  private moving = 0;
  private charging = false;
  private repeatId: number | null = null;
  private unlockPromise: Promise<void> | null = null;

  private readonly nodes: Tone.ToneAudioNode[] = [];
  private master: Tone.Gain | null = null;
  private musicBus: Tone.Gain | null = null;
  private sfxBus: Tone.Gain | null = null;
  private lowBus: Tone.Gain | null = null;
  private musicFilter: Tone.Filter | null = null;
  private echo: Tone.FeedbackDelay | null = null;
  private bassSynth: Tone.MonoSynth | null = null;
  private arpSynth: Tone.PolySynth<Tone.Synth> | null = null;
  private padSynth: Tone.PolySynth<Tone.Synth> | null = null;
  private kick: Tone.MembraneSynth | null = null;
  private snare: Tone.NoiseSynth | null = null;
  private hat: Tone.NoiseSynth | null = null;
  private sfxLead: Tone.PolySynth<Tone.Synth> | null = null;
  private sfxHit: Tone.MembraneSynth | null = null;
  private engineVoice: HarmonicEngine | null = null;
  private loopVoice: LoopVoice | null = null;
  private dropRig: DropRig | null = null;

  constructor(seed: number, muted = false) {
    this.tune = createMeadowMusicSeed(seed);
    this.session = new LiveSession(this.tune, { bars: 2, keep: 0.84, floor: 0.16, most: 6 });
    this.actionBus = new MusicalActionBus(this.tune, FLUFF_ACTIONS);
    this.enginePart = new EnginePart(this.tune);
    this.muted = muted;
  }

  private keep<T extends Tone.ToneAudioNode>(n: T): T {
    this.nodes.push(n);
    return n;
  }

  async unlock(): Promise<void> {
    if (this.disposed) return;
    if (!this.unlocked) {
      if (!this.unlockPromise) {
        this.unlockPromise = (async () => {
          await Tone.start();
          if (this.disposed || this.unlocked) return;
          this.buildGraph();
          this.unlocked = true;
        })().finally(() => {
          this.unlockPromise = null;
        });
      }
      await this.unlockPromise;
      if (this.disposed || !this.unlocked) return;
    }
    const transport = Tone.getTransport();
    if (transport.state !== "started") {
      transport.bpm.value = this.tune.bpm;
      transport.start("+0.02");
    }
  }

  private buildGraph(): void {
    const limiter = this.keep(new Tone.Limiter(-1.5).toDestination());
    this.master = this.keep(new Tone.Gain(this.muted ? 0 : 0.78).connect(limiter));
    this.musicFilter = this.keep(new Tone.Filter({ frequency: 1350, type: "lowpass", rolloff: -12, Q: 1.1 }).connect(this.master));
    this.musicBus = this.keep(new Tone.Gain(0.75).connect(this.musicFilter));
    this.lowBus = this.keep(new Tone.Gain(0.85).connect(this.master));
    this.sfxBus = this.keep(new Tone.Gain(0.88).connect(this.master));
    this.echo = this.keep(new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.24, wet: 0.22 }).connect(this.musicBus));

    this.bassSynth = this.keep(
      new Tone.MonoSynth({
        oscillator: { type: "triangle" },
        filter: { type: "lowpass", rolloff: -24, Q: 2.2 },
        envelope: { attack: 0.006, decay: 0.18, sustain: 0.35, release: 0.12 },
        filterEnvelope: { attack: 0.005, decay: 0.18, sustain: 0.15, release: 0.1, baseFrequency: 120, octaves: 2.4 },
        volume: -8,
      }).connect(this.lowBus),
    );

    this.arpSynth = this.keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 8,
        options: {
          oscillator: { type: "triangle8" },
          envelope: { attack: 0.008, decay: 0.18, sustain: 0.1, release: 0.22 },
        },
      }).connect(this.echo),
    );
    this.arpSynth.volume.value = -10;

    this.padSynth = this.keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 6,
        options: {
          oscillator: { type: "sine" },
          envelope: { attack: 0.18, decay: 0.4, sustain: 0.55, release: 0.6 },
        },
      }).connect(this.musicBus),
    );
    this.padSynth.volume.value = -15;

    this.kick = this.keep(
      new Tone.MembraneSynth({
        pitchDecay: 0.04,
        octaves: 4,
        envelope: { attack: 0.002, decay: 0.22, sustain: 0, release: 0.06 },
        volume: -6,
      }).connect(this.lowBus),
    );

    const snareFilter = this.keep(new Tone.Filter(1700, "bandpass").connect(this.musicBus));
    this.snare = this.keep(
      new Tone.NoiseSynth({
        noise: { type: "pink" },
        envelope: { attack: 0.002, decay: 0.11, sustain: 0 },
        volume: -12,
      }).connect(snareFilter),
    );

    const hatFilter = this.keep(new Tone.Filter(6800, "highpass").connect(this.musicBus));
    this.hat = this.keep(
      new Tone.NoiseSynth({
        noise: { type: "white" },
        envelope: { attack: 0.001, decay: 0.045, sustain: 0 },
        volume: -17,
      }).connect(hatFilter),
    );

    this.sfxLead = this.keep(
      new Tone.PolySynth({
        voice: Tone.Synth,
        maxPolyphony: 10,
        options: {
          oscillator: { type: "triangle" },
          envelope: { attack: 0.004, decay: 0.16, sustain: 0.06, release: 0.18 },
        },
      }).connect(this.sfxBus),
    );
    this.sfxLead.volume.value = -4;

    this.sfxHit = this.keep(
      new Tone.MembraneSynth({
        pitchDecay: 0.055,
        octaves: 3.5,
        envelope: { attack: 0.002, decay: 0.26, sustain: 0, release: 0.1 },
        volume: -4,
      }).connect(this.sfxBus),
    );

    this.engineVoice = new HarmonicEngine(
      this.tune,
      {
        envelope: { attack: 0.006, decay: 0.15, sustain: 0.35, release: 0.08 },
        filterEnvelope: { decay: 0.14, octaves: 2.1 },
        distortion: 0.28,
      },
      this.musicBus,
      [this.echo],
    );
    this.loopVoice = new LoopVoice(this.musicBus, this.echo);
    this.dropRig = new DropRig(this.tune, this.lowBus, this.musicBus);

    const transport = Tone.getTransport();
    transport.cancel();
    this.repeatId = transport.scheduleRepeat((time) => this.onSixteenth(time), "16n");
  }

  setMode(mode: BandMode): void {
    this.mode = mode;
    if (!this.unlocked || !this.musicFilter) return;
    const cutoff =
      mode === "paused"
        ? 620
        : mode === "intro"
          ? 1450
          : mode === "ended"
            ? 1800
            : 2800 + this.intensity * 11000;
    this.musicFilter.frequency.rampTo(cutoff, 0.28);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.rampTo(muted ? 0 : 0.78, 0.05);
  }

  /** Updates adaptive music state from the deterministic simulation every frame. */
  update(dt: number, sim: FuryFluffSim, events: readonly SimEvent[]): void {
    const stepBeats = (dt * this.tune.bpm) / 60;
    this.beats += stepBeats;

    const p = sim.player;
    this.angerNorm = clamp01(p.anger / 100);
    this.moving = clamp01(Math.hypot(p.vx, p.vz) / 8);
    this.charging = p.chargeTimer > 0;
    const nearMower = sim.mowers.reduce(
      (best, m) => Math.max(best, clamp01(1 - Math.hypot(m.x - p.x, m.z - p.z) / 14)),
      0,
    );
    this.mowerThreat = clamp01(nearMower * 0.7 + (sim.phase === "final_wave" ? 0.45 : 0));
    this.intensity = clamp01(0.22 + this.angerNorm * 0.42 + this.mowerThreat * 0.36);

    const began = this.session.update(dt, this.beats, {
      throttle: this.moving,
      brake: p.calmFocus ? 0.85 : 0,
      drifting: p.dodgeTimer > 0,
      engine: clamp01(this.angerNorm * 0.65 + this.mowerThreat * 0.35),
      chain: clamp01(sim.restoredCount / sim.restoredGoal),
      gauge: this.angerNorm,
    });
    for (const a of began) {
      if (a === "accel" || a === "brake") this.enginePart.press(a);
    }

    for (const ev of events) {
      this.handleEvent(ev);
    }

    if (this.unlocked && this.musicFilter && this.mode === "play") {
      const targetHz = 2600 + this.intensity * 10500 + (this.charging ? 4000 : 0);
      this.musicFilter.frequency.rampTo(Math.min(16500, targetHz), 0.16);
    }
    if (this.unlocked && this.dropRig) {
      const root = noteOf(this.tune, chordAt(this.tune, this.stepIndex), 1);
      this.dropRig.wind(this.mode === "play" ? this.session.drop.build : 0, root);
    }
  }

  private handleEvent(ev: SimEvent): void {
    switch (ev.kind) {
      case "seed_pickup":
        this.triggerAction("pickup", 0.75, ev.held);
        break;
      case "plant":
        this.triggerAction("plant", 0.9, Math.min(4, ev.restored % 5));
        break;
      case "dodge":
        this.triggerAction("dodge", ev.closeCall ? 1 : 0.65, ev.closeCall ? 2 : 0);
        break;
      case "taunt":
        this.triggerAction("taunt", ev.provoked > 0 ? 0.95 : 0.7, ev.provoked);
        break;
      case "puff_charge": {
        this.triggerAction("puffCharge", 1, 0);
        const fired = this.session.unleash();
        if (fired && this.unlocked && !this.muted && this.dropRig) {
          const chord = chordAt(this.tune, this.stepIndex);
          this.dropRig.hit(Tone.now() + 0.01, subOf(noteOf(this.tune, chord)), 0.95);
        }
        break;
      }
      case "mower_bonk":
        this.triggerAction("mowerBonk", ev.destroyed ? 1 : 0.75, ev.destroyed ? 2 : 0);
        break;
      case "rival_crash":
        this.triggerAction("rivalCrash", 1, 2);
        this.session.spark();
        break;
      case "crate_break":
        this.triggerAction("crateBreak", 0.85, 0);
        break;
      case "player_hurt":
        this.triggerAction("hurt", 0.95, 0);
        break;
      case "final_wave":
        this.triggerAction("finalWave", 1, 0);
        break;
      case "win":
        this.triggerAction("win", 1, 0);
        this.setMode("ended");
        break;
      case "lose":
        this.triggerAction("lose", 0.9, 0);
        this.setMode("ended");
        break;
      default:
        break;
    }
  }

  private triggerAction(id: FluffActionId, strength: number, lift = 0): void {
    const def = FLUFF_ACTIONS[id];
    this.session.act(def, strength);
    const plan = this.actionBus.plan(id, this.beats, strength, lift);
    if (!this.unlocked || this.muted || !this.sfxLead || !this.sfxHit) return;

    const when = Tone.now() + plan.delay;
    if (id === "mowerBonk" || id === "hurt" || id === "puffCharge") {
      this.sfxHit.triggerAttackRelease(hz(plan.notes[0]!), "8n", when, plan.strength);
    }
    if (plan.notes.length === 1) {
      this.sfxLead.triggerAttackRelease(hz(plan.notes[0]!), "16n", when, plan.strength * 0.85);
    } else {
      plan.notes.forEach((midi, idx) => {
        this.sfxLead!.triggerAttackRelease(hz(midi), "16n", when + idx * 0.032, plan.strength * 0.75);
      });
    }
  }

  private onSixteenth(time: number): void {
    if (this.disposed || !this.unlocked || this.muted) return;
    const step = this.stepIndex++;
    const i = step % BAR;
    const beatSec = 60 / this.tune.bpm;
    const sixteenth = beatSec / 4;
    const chord = chordAt(this.tune, step);
    const groove = this.session.at(step);

    // Warm pastoral meadow pad on bar downbeats (plays in both intro and gameplay!)
    if (i === 0 && this.padSynth) {
      const triad = [noteOf(this.tune, chord, 1), noteOf(this.tune, chord + 2, 1), noteOf(this.tune, chord + 4, 1)];
      this.padSynth.triggerAttackRelease(
        triad.map(hz),
        beatSec * 3.4,
        time,
        this.mode === "intro" ? 0.42 : 0.28 + this.intensity * 0.22,
      );
    }

    // Seeded meadow arpeggio (gentle in intro, lively during play)
    const arpDegree = this.tune.arp[step % this.tune.arp.length]!;
    if (arpDegree >= 0 && this.arpSynth && (this.mode === "play" || i % 2 === 0)) {
      const oct = this.mode === "intro" ? 2 : this.intensity > 0.65 && i % 4 === 2 ? 3 : 2;
      this.arpSynth.triggerAttackRelease(
        hz(noteOf(this.tune, chord + arpDegree, oct)),
        sixteenth * 1.4,
        time,
        this.mode === "intro" ? 0.34 : 0.4 + this.intensity * 0.32,
      );
    }

    if (this.mode !== "play") {
      // Soft intro heartbeat pulse
      if (this.mode === "intro" && i % 8 === 0 && this.kick) {
        this.kick.triggerAttackRelease(hz(subOf(noteOf(this.tune, chord))), "8n", time, 0.28);
      }
      return;
    }

    // Gameplay rhythm section adapted by LiveSession StepGroove
    const bassMidi = i % 4 === 0 || (this.tune.motif[i] && this.intensity > 0.45) ? noteOf(this.tune, chord, 0) : null;
    if (bassMidi !== null && this.bassSynth && groove.bass > 0.1) {
      this.bassSynth.triggerAttackRelease(hz(bassMidi), sixteenth * 1.6, time, 0.45 * groove.bass);
    }

    if (this.kick && (i === 0 || i === 8 || (this.intensity > 0.5 && (i === 4 || i === 12)))) {
      this.kick.triggerAttackRelease(hz(subOf(noteOf(this.tune, chord))), "8n", time, 0.65 + this.intensity * 0.25);
    }
    if (this.snare && (i === 4 || i === 12)) {
      this.snare.triggerAttackRelease("16n", time, 0.32 + this.intensity * 0.35);
    }
    if (this.snare && groove.roll.hits > 0) {
      this.snare.triggerAttackRelease("32n", time, groove.roll.strength * 0.45);
      if (groove.roll.hits === 2) {
        this.snare.triggerAttackRelease("32n", time + sixteenth * 0.5, groove.roll.strength * 0.4);
      }
    }
    if (this.hat && i % 2 === 1 && groove.hat > 0.1) {
      this.hat.triggerAttackRelease("32n", time, (0.2 + this.intensity * 0.35) * groove.hat);
    }

    // HarmonicEngine: chord-locked mower/anger bass synth part
    if (this.engineVoice) {
      const engState: EngineState = {
        rpm: clamp01(0.25 + this.angerNorm * 0.55 + this.mowerThreat * 0.2),
        throttle: clamp01(0.35 + this.moving * 0.45 + (this.charging ? 0.2 : 0)),
        brake: 0,
        load: this.mowerThreat,
        boost: this.charging ? 1 : 0,
        charge: this.angerNorm,
        slip: 0,
        airborne: false,
        still: this.angerNorm < 0.08 && this.mowerThreat < 0.08 && this.moving < 0.05,
      };
      const engNote = this.enginePart.at(step, engState, {
        bass: bassMidi,
        sub: groove.sub === null,
        loud: 0.42 + this.angerNorm * 0.32,
      });
      if (engNote) this.engineVoice.play(engNote, time, sixteenth);
    }

    // Player ActionPhraseLooper echo inside the band
    if (groove.loop && this.loopVoice) {
      this.loopVoice.play(groove.loop, time, beatSec);
    }

    // Band call-and-response answer in open rhythmic pockets
    if (groove.answer !== null && this.arpSynth) {
      this.arpSynth.triggerAttackRelease(hz(groove.answer), sixteenth * 1.1, time, 0.5);
    }

    // Ultra-Bass Drop bassline during Puff-Charge drop window
    if (groove.sub && this.dropRig) {
      this.dropRig.play(groove.sub, time, beatSec);
    }
  }

  snapshot(): BandSnapshot {
    return {
      unlocked: this.unlocked,
      muted: this.muted,
      mode: this.mode,
      bpm: this.tune.bpm,
      groove: this.session.looper.grooveQuality,
      build: this.session.drop.build,
      drop: this.session.drop.drop,
      occupiedSteps: this.session.looper.shape.occupiedSteps.length,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.unlocked) {
      const transport = Tone.getTransport();
      if (this.repeatId !== null) {
        transport.clear(this.repeatId);
        this.repeatId = null;
      }
      transport.stop();
      transport.cancel();
    }
    this.engineVoice?.dispose();
    this.loopVoice?.dispose();
    this.dropRig?.dispose();
    for (const n of this.nodes) n.dispose();
    this.nodes.length = 0;
  }
}

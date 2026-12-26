import { clamp01 } from "@demos/core";
import { BANDS, type Beat } from "../content/beat.ts";
import type { CircuitDef } from "../content/circuits.ts";
import type { Foley, Hum, SoundId } from "./foley.ts";
import { foldBands, imagine, Listener } from "./listener.ts";
import type { Music } from "./music.ts";
import { calm, type Mood, Score } from "./score.ts";

type Kit = typeof import("./kit.ts");

/**
 * Everything heard, and what the picture dances to. Browsers allow sound only after a press, so until then, and whenever
 * the player's machine has no sound at all, the beat is worked out from the score and the clock instead.
 */
export class Audio {
  mood: Mood = calm();
  dim = false;
  private kit: Promise<Kit> | null = null;
  private live: { kit: Kit; desk: InstanceType<Kit["Desk"]>; foley: Foley } | null = null;
  private music: Music | null = null;
  private tune: { def: CircuitDef; seed: number } | null = null;
  private score: Score | null = null;
  private readonly listener = new Listener();
  private readonly raw = new Float32Array(BANDS);
  private clock = 0;
  private volume = 0.7;
  private muted = false;

  /** Fetches the synthesiser early, so that the first press can start it at once. */
  preload(): Promise<Kit> {
    this.kit ??= import("./kit.ts");
    return this.kit;
  }

  get running(): boolean {
    return this.live?.desk.running ?? false;
  }

  /** Called from a press. Safe to call again. */
  async start(): Promise<void> {
    try {
      const kit = await this.preload();
      if (!this.live) {
        const desk = new kit.Desk();
        this.live = { kit, desk, foley: new kit.Foley(desk.input) };
        desk.level(this.volume, this.muted);
        if (this.tune) this.play(this.tune.def, this.tune.seed);
      }
      await this.live.desk.resume();
    } catch (e) {
      // A machine with no sound card can still race. The beat goes on from the clock.
      console.info("No sound:", e);
    }
  }

  /** Changes the tune. */
  play(def: CircuitDef, seed: number): void {
    this.tune = { def, seed };
    this.score = new Score(def, seed);
    this.clock = 0;
    this.music?.dispose();
    this.music = null;
    if (!this.live) return;
    this.live.foley.tune(def.root);
    this.music = new this.live.kit.Music(def, seed, this.live.desk.input);
  }

  level(volume: number, muted: boolean): void {
    this.volume = clamp01(volume);
    this.muted = muted;
    this.live?.desk.level(this.volume, muted);
  }

  sound(id: SoundId, gain = 1, pan = 0, pitch = 1): void {
    if (this.running) this.live!.foley.play(id, gain, pan, pitch);
  }

  /** Beats a minute of the tune that is playing. */
  get bpm(): number {
    return this.tune?.def.bpm ?? 120;
  }

  update(dt: number, hum: Hum): Beat {
    const { live, music, raw } = this;
    this.clock += dt;
    if (live && this.running && music) {
      music.steer(this.mood, this.dim);
      live.foley.update(hum);
      foldBands(live.desk.spectrum(), live.desk.rate, raw);
      return this.listener.hear(raw, music.beats, dt);
    }
    const beats = (this.clock * this.bpm) / 60;
    const step = Math.floor(beats * 4);
    if (this.score) imagine(this.score.at(step, this.mood), ((beats * 4 - step) * 15) / this.bpm, raw);
    return this.listener.hear(raw, beats, dt);
  }

  dispose(): void {
    this.music?.dispose();
    this.live?.foley.dispose();
    this.live?.desk.dispose();
    this.music = this.live = null;
  }
}

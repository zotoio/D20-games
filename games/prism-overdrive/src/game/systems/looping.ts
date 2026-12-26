import { LiveSession } from "@demos/audio";
import { clamp01, smoothstep } from "@demos/core";
import { ACTS, type SoundId } from "../../content/acts.ts";
import { GROOVE, OVERDRIVE, TIERS } from "../../content/tuning.ts";
import { tuneOf } from "../../content/tune.ts";
import type { Craft } from "../craft.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

/** Seconds of Overdrive that are long enough for a second drop, and the share of them after which it comes. */
const LONG = 6.5;
const SECOND = 0.62;

/**
 * The player's driving as a live loop. Surges, brakes and boosts are caught on the beat, the better the loop the faster
 * the gauge fills, and firing the gauge lets the drop go. It counts its own beats, so a race with no sound scores the same.
 */
export class Looping extends System {
  readonly session: LiveSession;
  /** Beats since the race was set up. */
  beats = 0;
  /** Share of the gauge the loop is adding each second. */
  gain = 0;
  private drops = 0;
  /** True once a long boost has had its second drop. */
  private again = false;

  constructor(race: Race) {
    super(race);
    const { bus, player, world } = race;
    this.session = new LiveSession(tuneOf(world.track.def, world.seed));
    const own = (c: Craft, id: SoundId, strength = 1) => c === player && this.session.act(ACTS[id], strength);
    bus.on("release", ({ craft, tier }) => {
      own(craft, "boost", 0.6 + tier * 0.1);
      if (craft === player) this.session.spark();
    });
    bus.on("tier", ({ craft }) => own(craft, "tier"));
    bus.on("pad", ({ craft }) => own(craft, "pad", 0.85));
    bus.on("ring", ({ craft }) => own(craft, "ring", 0.9));
    bus.on("shatter", ({ craft, kind }) => own(craft, kind, kind === "barrier" ? 1 : 0.85));
    bus.on("jump", ({ craft }) => own(craft, "jump"));
    bus.on("land", ({ craft }) => own(craft, "land"));
    bus.on("overdrive", ({ craft, on }) => {
      if (!on) return;
      own(craft, "overdrive");
      if (craft !== player) return;
      this.session.unleash();
      this.again = false;
    });
    bus.on("gate", ({ craft }) => own(craft, "gate", 0.9));
    bus.on("shot", ({ craft }) => own(craft, "shot", 0.8));
    bus.on("hit", () => own(player, "hit", 0.95));
    bus.on("parry", () => own(player, "parry", 0.95));
    bus.on("calm", () => own(player, "calm", 1));
    bus.on("crash", () => own(player, "crash", 0.9));
    bus.on("push", () => own(player, "push"));
    bus.on("missile", () => own(player, "missile"));
    bus.on("portal", () => own(player, "portal"));
  }

  /**
   * Tells the race where the music the player hears has got to, as an input like the stick. Only the place in the loop
   * counts, so music that ran on through a pause does not wear the loop away.
   */
  hear(beats: number): void {
    const loop = this.session.looper.length / 4;
    const off = (((beats - this.beats + loop / 2) % loop) + loop) % loop - loop / 2;
    if (Math.abs(off) > 0.02) this.beats = Math.max(0, this.beats + off);
  }

  tick(dt: number): void {
    const { race, session } = this;
    const { player, bus } = race;
    const { controls, drift } = player;
    this.beats += (dt * session.tune.bpm) / 60;
    // A long boost winds the music up a second time, and lets it go on the first beat after two thirds of it.
    const spent = player.overdrive > 0 ? 1 - player.overdrive / player.overdriveFull : 0;
    const long = player.overdriveFull > LONG && !this.again;
    const wind = long ? clamp01(spent / SECOND) : 0;
    const running = race.phase === "run";
    const began = session.update(dt, this.beats, {
      throttle: running ? controls.throttle * (1 - controls.brake) : 0,
      brake: running ? controls.brake : 0,
      drifting: running && drift.on,
      engine: clamp01(player.ahead / player.def.top),
      chain: drift.on ? clamp01(drift.charge / TIERS.at(-1)!.charge) : 0,
      gauge: player.overdrive > 0 ? wind : player.gauge,
    });
    for (const kind of began) if (kind === "accel" || kind === "brake") bus.emit("surge", { kind });
    if (wind >= 1 && Math.floor(this.beats / 4) > Math.floor((this.beats - (dt * session.tune.bpm) / 60) / 4)) this.again = session.unleash();
    const groove = smoothstep(GROOVE.from, GROOVE.full, session.looper.grooveQuality);
    // A good loop fills the gauge, and while the gauge is being spent it makes it last.
    if (player.overdrive > 0) race.sys.rifting.prolong(OVERDRIVE.sustain * groove * dt);
    this.gain = race.phase === "run" && player.overdrive <= 0 && player.gauge < 1 ? GROOVE.rate * groove : 0;
    if (this.gain > 0) player.fill(this.gain * dt);
    if (session.drop.drops !== this.drops) {
      this.drops = session.drop.drops;
      bus.emit("drop", { strength: session.drop.strength });
    }
  }
}

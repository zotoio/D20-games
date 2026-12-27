import { clamp, clamp01 } from "@demos/core";
import type { Audio } from "../audio/index.ts";
import type { SoundId } from "../content/acts.ts";
import type { Beat } from "../content/beat.ts";
import { TIERS } from "../content/tuning.ts";
import type { Craft } from "../game/craft.ts";
import type { Race } from "../game/race.ts";

/** Metres at which a rival's noises have faded away. */
const FAR = 110;

/** Listens to the race and answers with sound. */
export class Hearing {
  private readonly race: Race;
  private readonly audio: Audio;
  private readonly title: boolean;
  private readonly off: (() => void)[];

  /** `title` is for the race that plays behind the menus: the music idles, and the race itself is silent. */
  constructor(race: Race, audio: Audio, title: boolean) {
    this.race = race;
    this.audio = audio;
    this.title = title;
    const { bus, player } = race;
    const { session } = race.sys.looping;
    audio.play(session.tune, title ? null : session);
    const from = (c: Craft, id: SoundId, gain = 1, pitch = 1) => {
      if (title) return;
      if (c === player) return audio.sound(id, gain, 0, pitch);
      const away = Math.abs(c.pose.run - player.pose.run);
      if (away < FAR) audio.sound(id, gain * 0.5 * (1 - away / FAR) ** 1.5, clamp((c.pose.x - player.pose.x) / 12, -0.9, 0.9), pitch);
    };
    const own = (c: Craft, id: SoundId, gain = 1, pitch = 1) => c === player && from(c, id, gain, pitch);
    /** Feedback for the player's own attacks meeting a rival: panned towards them, never silenced by distance. */
    const toward = (c: Craft, id: SoundId, gain = 1, pitch = 1) => {
      if (title) return;
      const away = Math.abs(c.pose.run - player.pose.run);
      const atten = 0.75 + 0.25 * clamp01(1 - away / 180);
      audio.sound(id, gain * atten, clamp((c.pose.x - player.pose.x) / 16, -0.65, 0.65), pitch);
    };
    this.off = [
      bus.on("count", () => from(player, "count")),
      bus.on("go", () => from(player, "go")),
      bus.on("surge", ({ kind }) => {
        if (title) return;
        audio.press(kind);
        audio.sound(kind, kind === "accel" ? 0.9 : 0.85);
      }),
      bus.on("drop", ({ strength }) => title || audio.drop(strength)),
      bus.on("tier", ({ craft, tier }) => own(craft, "tier", 0.8, 1 + tier * 0.25)),
      bus.on("release", ({ craft, tier }) => from(craft, "boost", 0.6 + tier * 0.12, 1 + tier * 0.12)),
      bus.on("overdrive", ({ craft, on }) => on && from(craft, "overdrive")),
      bus.on("pad", ({ craft }) => from(craft, "pad")),
      bus.on("ring", ({ craft }) => from(craft, "ring")),
      bus.on("jump", ({ craft }) => own(craft, "jump")),
      bus.on("land", ({ craft, hard }) => from(craft, "land", clamp01(0.3 + hard * 0.05))),
      bus.on("shatter", ({ craft, kind }) => from(craft, kind)),
      bus.on("wall", ({ craft, hard }) => from(craft, "wall", clamp01(0.35 + hard * 0.06))),
      bus.on("bounce", ({ craft }) => from(craft, "bump", 1, 0.8)),
      bus.on("bump", ({ a, b, hard }) => from(b === player ? b : a, "bump", clamp01(0.3 + hard * 0.08))),
      bus.on("draft", ({ craft, on }) => on && own(craft, "draft")),
      bus.on("overtake", ({ up }) => from(player, up ? "up" : "down")),
      bus.on("lap", ({ craft, best }) => own(craft, best ? "best" : "lap")),
      bus.on("gate", ({ craft }) => own(craft, "gate")),
      bus.on("shot", ({ craft }) => own(craft, "shot", 0.95)),
      bus.on("hit", ({ craft }) => toward(craft, "hit", 1)),
      bus.on("parry", () => from(player, "parry", 0.95)),
      bus.on("calm", ({ craft }) => toward(craft, "calm", 1)),
      bus.on("push", ({ target }) => toward(target, "push", 1)),
      bus.on("missile", ({ target }) => toward(target, "missile", 1)),
      bus.on("portal", ({ target }) => toward(target, "portal", 1)),
      bus.on("crash", ({ craft }) => toward(craft, "crash", 0.95)),
      bus.on("warn", () => from(player, "warn", 0.9)),
      bus.on("hurt", () => from(player, "hurt", 0.95)),
      bus.on("stage", () => from(player, "stage", 1)),
      bus.on("finish", ({ craft }) => own(craft, "finish")),
    ];
  }

  update(dt: number, paused: boolean): Beat {
    const { race, audio, title } = this;
    const { player } = race;
    const { drift } = player;
    const from = drift.tier ? TIERS[drift.tier - 1]!.charge : 0;
    const next = TIERS[drift.tier];
    audio.mood = {
      scene: title ? "title" : race.phase,
      speed: clamp01(player.ahead / 105),
      drift: drift.on ? drift.tier + (next ? clamp01((drift.charge - from) / (next.charge - from)) : 0) : 0,
      overdrive: player.overdrive > 0,
      lap: Math.max(0, player.lap),
      laps: race.laps,
    };
    audio.dim = paused;
    return audio.update(dt, {
      speed: player.ahead / 105,
      throttle: player.controls.throttle,
      brake: player.controls.brake,
      drifting: drift.on,
      tier: drift.tier,
      boost: player.overdrive > 0 ? 1 : player.boost.time > 0 ? 0.7 : 0,
      airborne: player.airborne,
      draft: player.draft,
      choir: race.sys.splitting.spread,
      still: title || paused,
    });
  }

  dispose(): void {
    for (const f of this.off) f();
  }
}

import { clamp, lerp } from "@demos/core";
import { carry, traction, visibility } from "../../world/weather.ts";
import type { P3 } from "../combat.ts";
import type { Game } from "../game.ts";
import type { SaveData } from "../save.ts";
import { System } from "../system.ts";

const SPEED_OF_SOUND = 343;

/** What the sky does to play: how far things see, hear and grip, and thunder that arrives late. */
export class Elements extends System {
  private readonly thunder: { left: number; at: P3; near: boolean; gain: number }[] = [];

  constructor(game: Game) {
    super(game);
    game.stage.onStrike = (at, d) => {
      this.thunder.push({ left: d / SPEED_OF_SOUND, at: { x: at.x, y: at.y + 60, z: at.z }, near: d < 380, gain: clamp(1.25 - d / 1500, 0.35, 1.2) });
    };
  }

  override tick(dt: number): void {
    const { stage, combat, settings } = this.game;
    const w = stage.climate.now;
    const out = 1 - stage.under;
    const on = settings.weatherPlay;
    combat.carry = on ? lerp(1, carry(w), out) : 1;
    combat.sight = on ? lerp(1, visibility(w), out) : 1;
    combat.grip = on ? lerp(1, traction(stage.climate.wet), out) : 1;
    for (let i = this.thunder.length - 1; i >= 0; i--) {
      const q = this.thunder[i]!;
      if ((q.left -= dt) > 0) continue;
      this.thunder.splice(i, 1);
      this.game.sound(q.near ? "thunder-near" : "thunder-far", q.at, q.gain * lerp(1, 0.25, stage.under), 0.85 + Math.random() * 0.3);
      if (q.near && stage.under < 0.5) {
        this.game.sys.fauna.wildlife.startle(this.game.player, 60);
        this.game.sys.camera.shake(0.12);
      }
    }
  }

  override begin(): void {
    this.set(this.game.settings.startHour / 24, 0, 0);
  }

  override load(s: SaveData): void {
    this.set(s.timeOfDay, s.day ?? 0, s.weatherClock ?? 0);
  }

  override save(out: SaveData): void {
    const { sky, climate } = this.game.stage;
    out.timeOfDay = sky.time;
    out.day = sky.day;
    out.weatherClock = climate.clock;
  }

  private set(time: number, day: number, clock: number): void {
    const { sky, climate } = this.game.stage;
    sky.time = time;
    sky.day = day;
    climate.clock = clock;
    climate.settle();
  }

  override dispose(): void {
    this.game.stage.onStrike = null;
    this.game.stage.wall = null;
  }
}

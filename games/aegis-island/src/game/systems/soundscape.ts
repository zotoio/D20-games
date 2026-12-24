import { clamp, clamp01 } from "@demos/core";
import type { EngineState } from "../../audio/audio.ts";
import { BIOMES } from "../../content/biomes.ts";
import { SEA_LEVEL } from "../../world/types.ts";
import type { Game } from "../game.ts";
import { type Frame, System } from "../system.ts";
import type { Vehicle } from "../vehicles/vehicle.ts";

/** Describes the scene to the audio engine, which decides how it sounds. */
export class Soundscape extends System {
  constructor(game: Game) {
    super(game);
    game.bus.on("explosion", ({ at, radius, kind }) => game.sound(kind === "emp" ? "emp" : "explosion", at, clamp(radius / 5, 0.6, 1.6)));
  }

  override frame({ dt }: Frame): void {
    const { stage, player: p, audio, story, won, sys } = this.game;
    const biome = sys.surroundings.biome ?? "coast";
    const v = sys.garage.riding ?? sys.garage.vehicles.find((q) => q.driver && q.alive && this.game.distance(q) < 60);
    const { volcano } = stage.world;
    audio.listener(stage.camera.position, p.yaw);
    audio.update(dt, {
      biome,
      under: stage.under,
      submerged: stage.submerged,
      night: stage.sky.night,
      rain: stage.climate.now.rain,
      wind: stage.climate.now.wind,
      heat: p.alive ? sys.surroundings.heat : 0,
      alert: story.alert / 5,
      sea: clamp01(1 - (p.y - SEA_LEVEL) / 14) * BIOMES[biome].sound.sea,
      lava: clamp01(1 - (this.game.distance(volcano) - volcano.rim * 0.5) / 160),
      won,
      low: p.alive && p.hp < 30,
      engine: v ? this.engine(v) : null,
    });
  }

  private engine(v: Vehicle): EngineState {
    return {
      kind: v.type,
      rpm: clamp01(Math.abs(v.forwardSpeed) / v.def.boostTop),
      load: Math.abs(v.throttle),
      boost: v.boosting,
      slip: v.def.drive === "wheels" ? clamp01((v.slip - 3) / 6) : 0,
      x: v.x,
      y: v.y,
      z: v.z,
      mine: v === this.game.sys.garage.riding,
    };
  }
}

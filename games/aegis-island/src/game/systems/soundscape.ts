import type { SurfaceKind } from "@demos/audio";
import { clamp, clamp01 } from "@demos/core";
import type { EngineState } from "../../audio/audio.ts";
import { roadDistance } from "../../world/sample.ts";
import { CELL, GRID, HALF, SEA_LEVEL } from "../../world/types.ts";
import type { Game } from "../game.ts";
import { oceanScene } from "../ocean-scene.ts";
import { type Frame, System } from "../system.ts";
import type { Vehicle } from "../vehicles/vehicle.ts";

const MAX_VEHICLE_REACH = 120;

/** Describes the scene to the audio engine, which decides how it sounds. */
export class Soundscape extends System {
  private lastEar = { x: 0, y: 0, z: 0 };

  constructor(game: Game) {
    super(game);
    game.bus.on("explosion", ({ at, radius, kind }) => game.sound(kind === "emp" ? "emp" : "explosion", at, clamp(radius / 5, 0.6, 1.6)));
  }

  override frame({ dt }: Frame): void {
    const { stage, player: p, audio, story, won, sys } = this.game;
    const biome = sys.surroundings.biome ?? "coast";
    const earPos = stage.camera.position;
    const earVx = dt > 1e-4 ? (earPos.x - this.lastEar.x) / dt : 0;
    const earVy = dt > 1e-4 ? (earPos.y - this.lastEar.y) / dt : 0;
    const earVz = dt > 1e-4 ? (earPos.z - this.lastEar.z) / dt : 0;
    this.lastEar = { x: earPos.x, y: earPos.y, z: earPos.z };

    const riding = sys.garage.riding;
    const nearby = sys.garage.vehicles
      .filter((q) => q !== riding && q.alive && (q.driver || q.speed > 0.6) && this.game.distance(q) < MAX_VEHICLE_REACH)
      .sort((a, b) => this.game.distance(a) - this.game.distance(b))
      .slice(0, 2);

    const vehicles: EngineState[] = [];
    if (riding?.alive) vehicles.push(this.engine(riding, true, earPos, earVx, earVy, earVz));
    for (const q of nearby) vehicles.push(this.engine(q, false, earPos, earVx, earVy, earVz));

    const { volcano } = stage.world;
    const ocean = oceanScene(stage.world, p.x, p.y, p.z, p.yaw, biome);
    audio.listener(earPos, p.yaw);
    audio.update(dt, {
      biome,
      under: stage.under,
      submerged: stage.submerged,
      night: stage.sky.night,
      rain: stage.climate.now.rain,
      wind: stage.climate.now.wind,
      heat: p.alive ? sys.surroundings.heat : 0,
      alert: story.alert / 5,
      sea: ocean.sea,
      seaPan: ocean.seaPan,
      seaOcclusion: ocean.seaOcclusion,
      lava: clamp01(1 - (this.game.distance(volcano) - volcano.rim * 0.5) / 160),
      won,
      low: p.alive && p.hp < 30,
      engine: vehicles[0] ?? null,
      vehicles,
    });
  }

  private surfaceUnder(v: Vehicle): SurfaceKind {
    const { world, collision } = this.game.stage;
    if (v.overWater || (v.y < SEA_LEVEL + 0.15 && !collision.inCave(v.x, v.y + 0.5, v.z))) return "water";
    if (collision.inCave(v.x, v.y + 0.5, v.z)) return "rock";
    if (roadDistance(world, v.x, v.z) < 0.75) return "road";
    const i = clamp(Math.round((v.x + HALF) / CELL), 0, GRID - 1);
    const j = clamp(Math.round((v.z + HALF) / CELL), 0, GRID - 1);
    const k = (j * GRID + i) * 4;
    const sand = (world.splatA[k + 1] ?? 0) / 255;
    const rock = (world.splatA[k + 2] ?? 0) / 255;
    const conc = (world.splatA[k + 3] ?? 0) / 255;
    const ash = (world.splatB[k + 1] ?? 0) / 255;
    if (conc > 0.45) return "road";
    if (rock > 0.4 || ash > 0.45) return "rock";
    if (sand > 0.4) return "sand";
    return "grass";
  }

  private engine(v: Vehicle, mine: boolean, ear: { x: number; y: number; z: number }, earVx: number, earVy: number, earVz: number): EngineState {
    // Closing speed along line of sight (positive = vehicle approaching listener) for Doppler.
    let relativeSpeed = 0;
    if (!mine) {
      const dx = ear.x - v.x;
      const dy = ear.y - v.y;
      const dz = ear.z - v.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > 0.1) {
        relativeSpeed = ((v.vx - earVx) * dx + (v.vy - earVy) * dy + (v.vz - earVz) * dz) / d;
      }
    }
    return {
      id: v.id,
      kind: v.type,
      rpm: clamp01(Math.abs(v.forwardSpeed) / v.def.boostTop),
      load: Math.abs(v.throttle),
      boost: v.boosting,
      slip: v.def.drive === "wheels" ? clamp01((v.slip - 1.5) / 8) : clamp01(v.slip / 16) * 0.45,
      speed: v.speed,
      forwardSpeed: v.forwardSpeed,
      brake: v.braking ? 1 : 0,
      surface: this.surfaceUnder(v),
      airborne: !v.grounded,
      relativeSpeed,
      x: v.x,
      y: v.y,
      z: v.z,
      mine,
    };
  }
}

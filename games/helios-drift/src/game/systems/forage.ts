import { Vector3 } from "three";
import { COMMODITIES } from "../../content/commodities.ts";
import { plantHit, type Plant } from "../../world/forage.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

/** Session forage: edible scatter depletes under the cutter and regrows in place. Not written to saves. */
export class ForageSystem implements System {
  private readonly game: Game;
  /** Growth id → time when it regrows. */
  private readonly until = new Map<string, number>();
  private readonly gone = new Set<string>();
  /** Bumps when plants appear or vanish so the view can redraw. */
  version = 0;
  target: Plant | null = null;
  progress = 0;
  private time = 0;
  private sparks = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.until.clear();
    this.gone.clear();
    this.version++;
    this.target = null;
    this.progress = 0;
    this.time = 0;
  }

  /** Ids currently harvested and waiting to regrow. */
  depleted(): ReadonlySet<string> {
    return this.gone;
  }

  update(dt: number): void {
    this.time += dt;
    for (const [id, at] of [...this.until]) {
      if (at > this.time) continue;
      this.until.delete(id);
      this.gone.delete(id);
      this.version++;
    }
  }

  /** Aims the hand cutter at an edible plant. Returns true when the beam is on a plant this frame. */
  cut(dt: number, on: boolean, from: Vector3, dir: Vector3, reach: number): boolean {
    const { place, sys, bus, crew } = this.game;
    const planet = place.planet;
    const grove = place.grove;
    if (!planet || !grove || (crew.mode !== "foot" && crew.mode !== "eva")) {
      this.target = null;
      this.progress = 0;
      return false;
    }
    const plant = plantHit(planet, grove, from, dir, reach, this.gone);
    if (plant?.growth.id !== this.target?.growth.id) this.progress = 0;
    this.target = plant;
    if (!plant || !on) return !!plant;
    const at = new Vector3(plant.pos.x, plant.pos.y, plant.pos.z);
    sys.mining.beams.push({ from: sys.mining.muzzle("hand"), to: at, color: 0x7fd89a, tool: "hand" });
    this.progress += dt / Math.max(0.35, plant.forage.gather);
    this.sparks -= dt;
    if (this.sparks <= 0) {
      this.sparks = 0.08;
      bus.emit("burst", { kind: "dust", pos: at, up: at.clone().normalize(), size: 0.35, color: COMMODITIES[plant.forage.drops[0]!.item].color });
    }
    if (this.progress < 1) return true;
    // Suit full: keep the plant, leave the beam ready, and warn once through hold.
    if (sys.hold.spare <= 0) {
      this.progress = Math.min(this.progress, 0.98);
      sys.hold.carry(plant.forage.drops[0]!.item, 1);
      return true;
    }
    this.progress = 0;
    let took = 0;
    for (const drop of plant.forage.drops) {
      const got = sys.hold.carry(drop.item, drop.units);
      took += got;
      if (got) this.game.say(`Foraged ${got} ${COMMODITIES[drop.item].name.toLowerCase()}.`, "good");
    }
    if (took <= 0) return true;
    this.gone.add(plant.growth.id);
    this.until.set(plant.growth.id, this.time + plant.forage.regrow);
    this.version++;
    this.target = null;
    bus.emit("fact", "hunted");
    bus.emit("sound", { name: "chip", gain: 0.45 });
    bus.emit("foraged", { id: plant.growth.id });
    return true;
  }
}

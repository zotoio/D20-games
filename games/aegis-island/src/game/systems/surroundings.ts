import { clamp01 } from "@demos/core";
import { ABOVE_TUNNELS, BIOMES, UNDERGROUND, type BiomeId } from "../../content/biomes.ts";
import { biomeAt } from "../../world/sample.ts";
import { Enemy } from "../enemies/enemy.ts";
import { System } from "../system.ts";

/** Where the player is, and how much trouble is close by. */
export class Surroundings extends System {
  /** Null until the first look around. */
  biome: BiomeId | null = null;
  /** Combat pressure from 0 to 1. Drives the music, the HUD and how fast the alert fades. */
  heat = 0;
  private next: BiomeId | null = null;
  private nextFor = 0;

  override survey(dt: number): void {
    this.landmarks();
    this.region(dt);
    this.heat = this.game.sys.nexus.hold ? 1 : clamp01(this.pressure());
  }

  private landmarks(): void {
    const { stage, story, player, sys } = this.game;
    for (const l of stage.world.landmarks) if (!story.landmarks.has(l.id) && this.game.distance(l) < l.radius && Math.abs(l.y - player.y) < 25) sys.progress.discover(l.id);
  }

  /** Announces a biome once the player has clearly settled into it. */
  private region(dt: number): void {
    const now = this.here();
    this.nextFor = now === this.next ? this.nextFor + dt : 0;
    this.next = now;
    if (now === this.biome || this.nextFor < (this.biome ? 1.5 : 0)) return;
    this.biome = now;
    this.game.ui.banner(BIOMES[now].name, this.game.fill(BIOMES[now].tagline));
  }

  private here(): BiomeId {
    const { stage, player: p } = this.game;
    if (stage.collision.inCave(p.x, p.y + 0.8, p.z)) return UNDERGROUND;
    const b = biomeAt(stage.world, p.x, p.z);
    return b === UNDERGROUND ? ABOVE_TUNNELS : b;
  }

  private pressure(): number {
    const { sys, net, player } = this.game;
    let n = 0;
    const count = (e: Enemy) => {
      if (this.game.distance(e) < 90 && e.state !== "patrol" && e.state !== "suspicious") n += e.def.heat;
    };
    sys.machines.list.forEach(count);
    net?.mirrors.forEach((m) => m.unit instanceof Enemy && count(m.unit));
    if (sys.skirmish.bots.some((b) => b.alive && b.team === "corsair" && b.state === "fight" && this.game.distance(b) < 60)) n += 0.5;
    for (const c of sys.fauna.wildlife.list) if (c.alive && c.mood === "attack" && c.prey === player && this.game.distance(c) < 40) n += 0.22;
    n += this.game.sys.wildfire.intensity * 0.55;
    const gun = this.game.sys.arsenal.weapons.current;
    if (gun === "hmg" || gun === "flame") n += 0.18;
    return n;
  }
}

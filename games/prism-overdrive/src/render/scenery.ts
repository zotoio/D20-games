import * as THREE from "three";
import type { Palette } from "../content/palette.ts";
import { SMASH } from "../content/tuning.ts";
import type { World } from "../world/world.ts";
import { Buildings } from "./buildings.ts";
import { Reeds, Trees } from "./flora.ts";
import { Furniture } from "./furniture.ts";
import { Shocks, SpeedLines, Stardust } from "./fx/air.ts";
import { Shards } from "./fx/shards.ts";
import { Sparks } from "./fx/sparks.ts";
import { Trails } from "./fx/trails.ts";
import { type Frame, type Part, Shared } from "./kit.ts";
import { Aurora, Lotus, Moons, Rocks } from "./landmarks.ts";
import { Road } from "./road.ts";
import { Sky } from "./sky.ts";
import { Terrain } from "./terrain.ts";
import { Water } from "./water.ts";

/** Everything there is to see of one world, apart from the craft. */
export class Scenery {
  readonly object = new THREE.Group();
  readonly shared: Shared;
  readonly road: Road;
  readonly furniture: Furniture;
  readonly reeds: Reeds;
  readonly dust: Stardust;
  readonly lines: SpeedLines;
  readonly shocks: Shocks;
  readonly shards: Shards;
  readonly sparks: Sparks;
  readonly trails: Trails;
  /** Settles once the trees have grown. */
  readonly ready: Promise<void>;
  private readonly parts: Part[];

  constructor(world: World, craft: number) {
    const { track, ground, architecture, scatter, seed } = world;
    const { def } = track;
    const shared = new Shared(def);
    this.shared = shared;
    const trees = new Trees(scatter.trees, shared);
    this.ready = trees.ready;
    this.road = new Road(track, shared);
    this.furniture = new Furniture(track, shared);
    this.reeds = new Reeds(scatter.reeds, shared);
    this.dust = new Stardust(shared);
    this.lines = new SpeedLines(shared);
    this.shocks = new Shocks(shared);
    this.shards = new Shards(SMASH.maxShards, shared);
    this.sparks = new Sparks(craft);
    this.trails = new Trails(craft * 2, shared);
    this.parts = [new Sky(shared), new Moons(def.moons, seed, shared), new Aurora(def, track, seed, shared), this.road, this.furniture, new Buildings(architecture.pieces, shared), trees, this.reeds, this.dust, this.lines, this.shocks, this.shards, this.sparks, this.trails];
    if (!ground.empty) this.parts.push(new Terrain(ground, shared, def.water));
    if (def.water !== null) this.parts.push(new Water(ground, shared, def.water));
    if (scatter.rocks.length) this.parts.push(new Rocks(scatter.rocks, shared));
    if (scatter.spires.length) this.parts.push(new Lotus(scatter.spires, shared));
    this.object.add(...this.parts.map((p) => p.object));
  }

  update(f: Frame, palette: Palette): void {
    this.shared.paint(palette);
    this.shared.update(f);
    for (const p of this.parts) p.update?.(f);
  }

  dispose(): void {
    for (const p of this.parts) p.dispose();
    this.object.removeFromParent();
    this.object.clear();
  }
}

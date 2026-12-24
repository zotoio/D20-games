import { Vector3 } from "three";
import { BIOMES } from "../../content/biomes/index.ts";
import { COMMODITIES, type CommodityId } from "../../content/commodities.ts";
import { SeededRng } from "@demos/core";
import type { Rock } from "../../world/asteroids.ts";
import { nodesOf, type Site } from "../../world/sites.ts";
import { offset } from "../../world/vec.ts";
import type { Hulk } from "../place.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

export type VeinKind = "ore" | "panel" | "spire" | "rock";

/** Something that can be cut, whatever it is part of. */
export interface Vein {
  id: string;
  kind: VeinKind;
  pos: Vector3;
  up: Vector3;
  /** Metres across, and the radius a beam has to meet. */
  size: number;
  r: number;
  turn: number;
  item: CommodityId;
  units: number;
  /** Units not taken yet. */
  left: number;
  site: Site | null;
  rock: Rock | null;
}

const REACH = 1100;
const WRECK_ITEMS: readonly CommodityId[] = ["scrap", "scrap", "salvage", "components", "food", "cryofuel"];

/** Knows what can be cut near the player, and what has been. */
export class Veins implements System {
  private readonly game: Game;
  list: Vein[] = [];
  /** Changes whenever the list does, so the view knows to rebuild. */
  version = 0;
  private readonly sites = new Map<string, Vein[]>();
  private readonly hulks = new Map<string, Vein[]>();
  private wait = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.sites.clear();
    this.hulks.clear();
    this.wait = 0;
    const { place } = this.game;
    this.list = [];
    if (place.kind === "belt") {
      for (const r of place.rocks) {
        if (!r.item) continue;
        this.list.push(this.fresh({ id: r.id, kind: "rock", pos: new Vector3(r.pos.x, r.pos.y, r.pos.z), up: new Vector3(0, 1, 0), size: r.r, r: r.r, turn: 0, item: r.item, units: r.units, site: null, rock: r }));
      }
    }
    for (const h of place.hulks) this.addHulk(h);
    this.version++;
  }

  private fresh(v: Omit<Vein, "left">): Vein {
    return { ...v, left: Math.max(0, v.units - (this.game.state.mined[this.key(v.id)] ?? 0)) };
  }

  private key(id: string): string {
    return `${this.game.place.body ?? "lane"}/${id}`;
  }

  /** Panels worth cutting out of a dead ship. */
  addHulk(h: Hulk): void {
    const rng = new SeededRng(this.game.state.seed).fork(`hulk-${this.game.place.body}-${h.id}`);
    const out = Array.from({ length: 9 }, (_, i) => {
      const a = rng.range(0, Math.PI * 2);
      const along = (i / 8 - 0.5) * h.length * 0.8;
      const pos = new Vector3(Math.cos(a) * 5.6, Math.sin(a) * 5.6, along).applyAxisAngle(new Vector3(0, 1, 0), h.yaw).add(h.pos);
      const item = rng.pick(WRECK_ITEMS);
      return this.fresh({ id: `${h.id}:${i}`, kind: "panel", pos, up: pos.clone().sub(h.pos).normalize(), size: rng.range(1.4, 2.2), r: 1.6, turn: a, item, units: rng.int(3, 6), site: null, rock: null });
    });
    this.hulks.set(h.id, out);
    this.list.push(...out);
    this.version++;
  }

  private build(site: Site): Vein[] {
    const { place, state } = this.game;
    const planet = place.planet!;
    const at = (east: number, north: number, lift: number) => {
      const d = offset(site.dir, east, north, planet.radius);
      return { up: new Vector3(d.x, d.y, d.z), pos: new Vector3(d.x, d.y, d.z).multiplyScalar(planet.radius + planet.height(d) + lift) };
    };
    const out = nodesOf(planet.id, site, state.seed).map((n) => this.fresh({ id: n.id, kind: site.kind === "wreck" ? "panel" : "ore", ...at(n.east, n.north, 0.2), size: n.size, r: 0.9 + n.size * 0.7, turn: n.turn, item: n.item, units: n.units, site, rock: null }));
    const count = site.kind === "deposit" ? BIOMES[place.planet!.def.biome!].floaters : 0;
    const rng = new SeededRng(state.seed).fork(`spires-${planet.id}-${site.id}`);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const far = rng.range(70, 210);
      out.push(this.fresh({ id: `${site.id}:s${i}`, kind: "spire", ...at(Math.cos(a) * far, Math.sin(a) * far, rng.range(70, 220)), size: rng.range(9, 20), r: 13, turn: a, item: site.item!, units: rng.int(10, 20), site, rock: null }));
    }
    return out;
  }

  update(dt: number): void {
    const { place, ship, crew } = this.game;
    if (!place.planet || (this.wait -= dt) > 0) return;
    this.wait = 0.5;
    const from = crew.outside ? crew.pos : ship.pos;
    const near = place.planet.sites.filter((s) => (s.kind === "deposit" || s.kind === "wreck") && Math.hypot(s.dir.x * place.planet!.radius - from.x, s.dir.y * place.planet!.radius - from.y, s.dir.z * place.planet!.radius - from.z) < REACH + 900 + Math.max(0, from.length() - place.planet!.radius));
    let changed = false;
    for (const s of near) {
      if (this.sites.has(s.id)) continue;
      if (Math.hypot(s.dir.x * place.planet.radius - from.x, s.dir.y * place.planet.radius - from.y, s.dir.z * place.planet.radius - from.z) > REACH + 1200) continue;
      this.sites.set(s.id, this.build(s));
      changed = true;
    }
    for (const id of [...this.sites.keys()]) {
      if (near.some((s) => s.id === id)) continue;
      this.sites.delete(id);
      changed = true;
    }
    if (changed) {
      this.list = [...this.sites.values()].flat();
      this.version++;
    }
  }

  /** The nearest thing a ray meets. `slack` widens it, in metres per metre, for tools that aim themselves. */
  hit(from: Vector3, dir: Vector3, reach: number, slack: number): Vein | null {
    let best: Vein | null = null;
    let least = Infinity;
    for (const v of this.list) {
      if (v.left <= 0) continue;
      const x = v.pos.x - from.x;
      const y = v.pos.y - from.y;
      const z = v.pos.z - from.z;
      const along = x * dir.x + y * dir.y + z * dir.z;
      if (along < 0 || along - v.r > reach) continue;
      const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
      if (off > v.r + along * slack) continue;
      const score = off * 2 + along * 0.2 - v.r;
      if (score < least) {
        least = score;
        best = v;
      }
    }
    return best;
  }

  /** Takes units out of a vein and remembers it. */
  take(v: Vein, n: number): void {
    const { state, bus } = this.game;
    v.left -= n;
    state.log.mined += n;
    // Hulks met between worlds are gone for good once left behind.
    if (this.game.place.body) state.mined[this.key(v.id)] = (state.mined[this.key(v.id)] ?? 0) + n;
    if (v.left > 0) return;
    bus.emit("burst", { kind: "ore", pos: v.pos.clone(), up: v.up, size: v.kind === "rock" ? v.r * 0.5 : v.size * 2, color: COMMODITIES[v.item].color });
    bus.emit("sound", { name: "crumble", pos: v.pos });
    this.version++;
  }
}

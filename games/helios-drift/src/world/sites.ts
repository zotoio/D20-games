import { SeededRng, clamp } from "@demos/core";
import { BIOMES, type BiomeDef } from "../content/biomes/index.ts";
import { BODIES, type BodyId } from "../content/bodies.ts";
import type { CommodityId } from "../content/commodities.ts";
import type { EnemyId } from "../content/enemies.ts";
import { STATIONS, STATION_IDS } from "../content/stations.ts";
import { dot, latLon, norm, offset, v3, type V3 } from "./vec.ts";

export type SiteKind = "deposit" | "wreck" | "flat" | "hazard";

export interface Site {
  /** Stable for a seed, so saves can refer to it. */
  id: string;
  kind: SiteKind;
  dir: V3;
  /** Metres. How far the site reaches. */
  radius: number;
  item: CommodityId | null;
  /** 0 to 1. */
  richness: number;
  guards: readonly EnemyId[];
}

/** Something to cut. Offsets are metres east and north of the site. */
export interface OreNode {
  id: string;
  east: number;
  north: number;
  size: number;
  turn: number;
  item: CommodityId;
  units: number;
}

const inBall = (rng: SeededRng): V3 => {
  for (;;) {
    const d = v3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1));
    const l = Math.hypot(d.x, d.y, d.z);
    if (l > 0.1 && l < 1) return norm(d);
  }
};

/** Share of full daylight a deposit forms in, by commodity. Only matters on worlds that do not turn. */
const LIGHT: Partial<Record<CommodityId, readonly [number, number]>> = { silica: [0.2, 0.62], nightcrystal: [-0.62, -0.2] };

/** Everything worth visiting on a body. The ones near its station come first. */
export function buildSites(body: BodyId, seed: number, noon: V3): Site[] {
  const def = BODIES[body];
  if (!def.biome || def.radius === 0) return [];
  const biome: BiomeDef = BIOMES[def.biome];
  const rng = new SeededRng(seed).fork(`sites-${body}`);
  const station = STATION_IDS.find((s) => STATIONS[s].body === body);
  const home = station ? latLon(STATIONS[station].site.lat, STATIONS[station].site.lon) : null;
  const out: Site[] = [];
  const pool = biome.deposits.flatMap((d) => Array.from({ length: d.weight }, () => d.item));
  const locked = def.day === 0;
  const place = (near: boolean, light?: readonly [number, number]): V3 => {
    for (let i = 0; i < 400; i++) {
      const spread = near && home && !light;
      const angle = rng.range(0, Math.PI * 2);
      const far = rng.range(2600, 11_000);
      const d = spread ? offset(home, Math.cos(angle) * far, Math.sin(angle) * far, def.radius) : inBall(rng);
      if (light && (dot(d, noon) < light[0] || dot(d, noon) > light[1])) continue;
      if (out.some((s) => dot(s.dir, d) > 1 - (900 / def.radius) ** 2 / 2)) continue;
      return d;
    }
    return inBall(rng);
  };
  const dusk: readonly [number, number] = [-0.16, 0.16];

  for (let i = 0; i < def.sites; i++) {
    const near = i < 9;
    const item = i === 0 ? biome.deposits[0]!.item : rng.pick(pool);
    const richness = clamp(rng.next() ** 1.4 + (near ? 0 : 0.12), 0, 1);
    const guarded = richness > 0.55 && i > 2;
    const n = guarded ? 1 + Math.floor(richness * 2.6) : 0;
    out.push({
      id: `d${i}`,
      kind: "deposit",
      dir: place(near, locked ? LIGHT[item] ?? dusk : undefined),
      radius: 62,
      item,
      richness,
      guards: Array.from({ length: n }, () => rng.pick(biome.guards)),
    });
  }
  for (let i = 0; i < def.wrecks; i++) out.push({ id: `w${i}`, kind: "wreck", dir: place(i < 2, locked ? dusk : undefined), radius: 50, item: "scrap", richness: rng.next(), guards: rng.chance(0.4) ? [rng.pick(biome.guards)] : [] });
  for (let i = 0; i < 9; i++) out.push({ id: `f${i}`, kind: "flat", dir: place(i < 3, locked ? dusk : undefined), radius: 90, item: null, richness: 0, guards: [] });
  // Some of the hazards sit on top of the best ground.
  const rich = out.filter((s) => s.kind === "deposit" && s.richness > 0.5);
  for (let i = 0; i < 9; i++) {
    const over = i < 5 ? rich[i * 2] : undefined;
    out.push({ id: `h${i}`, kind: "hazard", dir: over ? offset(over.dir, rng.range(-120, 120), rng.range(-120, 120), def.radius) : place(false), radius: rng.range(260, 620), item: null, richness: rng.range(0.4, 1), guards: [] });
  }
  return out;
}

const WRECK_YIELD: readonly CommodityId[] = ["scrap", "scrap", "salvage", "components"];

/** The pieces to cut at one site. */
export function nodesOf(body: BodyId, site: Site, seed: number): OreNode[] {
  if (site.kind !== "deposit" && site.kind !== "wreck") return [];
  const rng = new SeededRng(seed).fork(`nodes-${body}-${site.id}`);
  const biome = BIOMES[BODIES[body].biome!];
  const row = biome.deposits.find((d) => d.item === site.item);
  const count = site.kind === "wreck" ? 6 : 7 + Math.round(site.richness * 6);
  const turn = rng.range(0, Math.PI * 2);
  return Array.from({ length: count }, (_, i) => {
    // An arc round one side, which leaves the middle clear to land on.
    const a = turn + (i / count) * Math.PI * 1.25 + rng.range(-0.12, 0.12);
    const r = site.kind === "wreck" ? rng.range(6, 13) : rng.range(31, 52);
    const [lo, hi] = row?.units ?? [2, 5];
    return {
      id: `${site.id}:${i}`,
      east: Math.cos(a) * r,
      north: Math.sin(a) * r,
      size: rng.range(0.8, 1.25) + site.richness * 0.5,
      turn: rng.range(0, Math.PI * 2),
      item: site.kind === "wreck" ? rng.pick(WRECK_YIELD) : site.item!,
      units: Math.round(rng.range(lo, hi) * (0.7 + site.richness * 0.6)),
    };
  });
}

/** Where a guard stands: round the ore, facing out. */
export function guardSpot(site: Site, i: number, radius: number): V3 {
  const a = i * 2.4 + site.richness * 9;
  return offset(site.dir, Math.cos(a) * 44, Math.sin(a) * 44, radius);
}

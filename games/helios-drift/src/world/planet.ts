import { hashString } from "@demos/core";
import { BIOMES, type BiomeDef, type Hazards } from "../content/biomes/index.ts";
import { BODIES, type BodyDef, type BodyId } from "../content/bodies.ts";
import { STATIONS, STATION_IDS } from "../content/stations.ts";
import { Noise3 } from "./noise3.ts";
import { buildSites, type Site } from "./sites.ts";
import { TERRAIN, type TerrainFn, type TerrainOut } from "./terrain/index.ts";
import { step } from "./terrain/types.ts";
import { dot, latLon, tangents, v3, type V3 } from "./vec.ts";

interface Flat {
  x: number;
  y: number;
  z: number;
  /** Cosine at the outer edge, for a quick no. */
  cos: number;
  inner: number;
  outer: number;
  h: number;
}

export interface Paint {
  r: number;
  g: number;
  b: number;
  /** Emissive share, liquid share and roughness, 0 to 1. */
  glow: number;
  liquid: number;
  rough: number;
}

type Rgb = readonly [number, number, number];
/** Stored colours are sRGB. Vertex colours are linear. */
export const linear = (hex: number): Rgb => [hex >> 16, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2) as unknown as Rgb;

/** A world as a function: ask for the ground anywhere, at any time, without a mesh. */
export class Planet {
  readonly id: BodyId;
  readonly def: BodyDef;
  readonly biome: BiomeDef;
  readonly radius: number;
  readonly seed: number;
  readonly sites: readonly Site[];
  /** Towards the star at noon on longitude 0. Bodies that do not turn keep it there. */
  readonly noon: V3 = { x: 1, y: 0, z: 0 };
  readonly locked: boolean;
  /** Circles where nothing grows: landing pads and sites. */
  readonly clearings: { dir: V3; cos: number }[] = [];
  private readonly noise: Noise3;
  private readonly shape: TerrainFn;
  private readonly flats: Flat[] = [];
  private readonly out: TerrainOut = { h: 0, glow: 0, accent: 0 };
  private readonly rgb: Record<"low" | "mid" | "high" | "steep" | "accent" | "sea", Rgb>;
  private readonly input: { n: Noise3; sun: number };

  constructor(id: BodyId, seed: number) {
    this.id = id;
    this.def = BODIES[id];
    if (!this.def.biome) throw new Error(`${id} has no surface`);
    this.biome = BIOMES[this.def.biome];
    this.radius = this.def.radius;
    this.seed = seed;
    this.locked = this.def.day === 0;
    this.noise = new Noise3(hashString(id, seed));
    this.input = { n: this.noise, sun: 0 };
    this.shape = TERRAIN[this.def.biome];
    const g = this.biome.ground;
    this.rgb = { low: linear(g.low), mid: linear(g.mid), high: linear(g.high), steep: linear(g.steep), accent: linear(g.accent), sea: linear(this.biome.sea?.color ?? 0) };
    this.sites = buildSites(id, seed, this.noon);
    if (this.radius === 0) return;
    const sea = (this.biome.sea?.level ?? -1e9) + 6;
    const level = (d: V3, inner: number, outer: number) => {
      const h = Math.max(this.raw(d), sea);
      this.flats.push({ ...d, cos: Math.cos((outer * 1.02) / this.radius), inner, outer, h });
      this.clearings.push({ dir: d, cos: Math.cos((inner * 0.95) / this.radius) });
    };
    for (const s of STATION_IDS) if (STATIONS[s].body === id && STATIONS[s].site.surface) level(latLon(STATIONS[s].site.lat, STATIONS[s].site.lon), 210, 460);
    for (const s of this.sites) if (s.kind !== "hazard") level(s.dir, s.radius, s.radius + 120);
  }

  private raw(d: V3): number {
    this.input.sun = dot(d, this.noon);
    this.shape(d.x * this.radius, d.y * this.radius, d.z * this.radius, this.input, this.out);
    return this.out.h;
  }

  /** Ground height in metres above the body's radius. May be under the sea. */
  ground(d: V3): number {
    let h = this.raw(d);
    for (const f of this.flats) {
      const c = f.x * d.x + f.y * d.y + f.z * d.z;
      if (c < f.cos) continue;
      const far = this.radius * Math.sqrt(Math.max(0, 2 - 2 * c));
      const t = step(f.outer, f.inner, far);
      h += (f.h - h) * t;
      this.out.glow *= 1 - t;
    }
    return h;
  }

  /** What you would stand on: the ground, or the surface of the sea over it. */
  height(d: V3): number {
    const h = this.ground(d);
    const sea = this.biome.sea;
    return sea && h < sea.level ? sea.level : h;
  }

  isLiquid(d: V3): boolean {
    return this.biome.sea !== null && this.ground(d) < this.biome.sea.level;
  }

  /** Up at a point, tilted by the slope. */
  normal(d: V3, span = 3): V3 {
    const t = tangents(d);
    const k = span / this.radius;
    const at = (v: V3, s: number) => this.height(unit(d.x + v.x * s, d.y + v.y * s, d.z + v.z * s));
    const e = (at(t.east, k) - at(t.east, -k)) / (2 * span);
    const n = (at(t.north, k) - at(t.north, -k)) / (2 * span);
    return unit(d.x - t.east.x * e - t.north.x * n, d.y - t.east.y * e - t.north.y * n, d.z - t.east.z * e - t.north.z * n);
  }

  /** 0 on the level, 1 on a cliff. */
  slope(d: V3, span = 6): number {
    return 1 - dot(this.normal(d, span), d);
  }

  /** Emissive and accent share of the point last passed to `ground`. */
  get marks(): Readonly<TerrainOut> {
    return this.out;
  }

  /** Colours a point from what `ground` and `marks` said about it. */
  paint(d: V3, h: number, slope: number, glow: number, accent: number, o: Paint): void {
    const { low, mid, high, steep, accent: acc, sea } = this.rgb;
    const [b0, b1] = this.biome.bands;
    const x = d.x * this.radius;
    const y = d.y * this.radius;
    const z = d.z * this.radius;
    const j = this.noise.get(x / 210, y / 210, z / 210);
    const spread = (b1 - b0) * 0.35;
    const a = step(b0 - 30, b0 + 40, h + j * 34);
    const b = step(b1 - spread, b1 + spread, h + j * spread);
    const s = step(0.1, 0.34, slope + j * 0.05);
    const k = 0.86 + 0.24 * this.noise.get(x / 23, y / 23, z / 23) + 0.12 * j;
    const mixed = (i: 0 | 1 | 2) => {
      let c = low[i] + (mid[i] - low[i]) * a;
      c += (high[i] - c) * b;
      c += (acc[i] - c) * accent * 0.75;
      c += (steep[i] - c) * s;
      return c * k;
    };
    o.r = mixed(0);
    o.g = mixed(1);
    o.b = mixed(2);
    o.glow = glow > 1 ? 1 : glow < 0 ? 0 : glow;
    o.rough = this.biome.ground.detail === "ice" ? 0.34 + 0.3 * s + 0.2 * j : 0.92;
    o.liquid = 0;
    const lv = this.biome.sea?.level;
    if (lv !== undefined && h < lv) {
      o.liquid = 1;
      o.r = sea[0];
      o.g = sea[1];
      o.b = sea[2];
      o.rough = 0.12;
    }
  }

  /** Towards the star, seen from this body, after `t` seconds here. */
  sunAt(t: number): V3 {
    if (this.locked) return this.noon;
    const a = (t / this.def.day) * Math.PI * 2;
    return { x: Math.cos(a), y: 0.18, z: Math.sin(a) };
  }

  /** What standing here does to you. Zones add to the world's own weather, and a locked world depends on which side you are. */
  hazardsAt(d: V3, sun: V3): Hazards & { zone: number } {
    let zone = 0;
    for (const s of this.sites) {
      if (s.kind !== "hazard") continue;
      const far = this.radius * Math.sqrt(Math.max(0, 2 - 2 * dot(s.dir, d)));
      if (far < s.radius) zone = Math.max(zone, step(s.radius, s.radius * 0.6, far) * (0.4 + 0.6 * s.richness));
    }
    const z = this.biome.hazards;
    const light = dot(d, sun);
    const day = this.locked ? step(0.12, 0.55, light) : 1;
    const night = this.locked ? step(-0.12, -0.5, light) : 1;
    const more = 1 + zone * 1.6;
    return { ...z, heat: z.heat * day * more, cold: z.cold * night * more, radiation: z.radiation * (0.12 + zone * 1.4), lightning: z.lightning * more, scramble: z.scramble * zone, zone };
  }

  /** Tonnes this patch of ice will carry. Infinite on solid ground. */
  bearing(d: V3): number {
    const limit = this.biome.hazards.iceLimit;
    if (limit === 0) return Infinity;
    if (this.ground(d) > 60) return Infinity;
    const k = 1 / 1700;
    const thick = 0.5 + 0.9 * this.noise.get(d.x * this.radius * k + 40, d.y * this.radius * k, d.z * this.radius * k);
    return limit * (0.35 + 2.6 * Math.max(0, thick));
  }

  site(id: string): Site | undefined {
    return this.sites.find((s) => s.id === id);
  }
}

const unit = (x: number, y: number, z: number): V3 => {
  const k = 1 / Math.sqrt(x * x + y * y + z * z);
  return v3(x * k, y * k, z * k);
};

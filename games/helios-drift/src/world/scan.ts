import { SeededRng } from "@demos/core";
import type { Planet } from "./planet.ts";
import type { Site } from "./sites.ts";
import { step } from "./terrain/types.ts";
import { dot, tangents, v3 } from "./vec.ts";

/** Sites a scan resolves, richest signals first. A sharper sensor finds the faint ones too. */
export function resolve(p: Planet, detail: number): Site[] {
  const rng = new SeededRng(p.seed).fork(`echo-${p.id}`);
  const order = p.sites.map((s) => ({ s, k: rng.next() * 0.8 + (s.kind === "flat" || s.kind === "hazard" ? 0.02 : 0.22) - s.richness * 0.2 }));
  return order.filter(({ s, k }) => k < detail || s.id === "d0").map(({ s }) => s);
}

export const MAP_W = 192;
export const MAP_H = 96;

/** The overlay painted on the world: red channel resources, green hazard, blue flat ground. Longitude runs along x. */
export function heatmap(p: Planet, known: readonly Site[]): Uint8Array {
  const out = new Uint8Array(MAP_W * MAP_H * 4);
  const d = v3();
  for (let j = 0; j < MAP_H; j++) {
    const lat = ((j + 0.5) / MAP_H - 0.5) * Math.PI;
    for (let i = 0; i < MAP_W; i++) {
      const lon = ((i + 0.5) / MAP_W - 0.5) * Math.PI * 2;
      d.x = Math.cos(lat) * Math.cos(lon);
      d.y = Math.sin(lat);
      d.z = Math.cos(lat) * Math.sin(lon);
      let ore = 0;
      let bad = 0;
      for (const s of known) {
        const a = Math.acos(Math.min(1, dot(s.dir, d)));
        if (a > 0.24) continue;
        if (s.kind === "hazard") bad = Math.max(bad, step(0.14, 0, a) * s.richness);
        else if (s.kind !== "flat") ore = Math.max(ore, step(0.17, 0, a) * (0.35 + 0.65 * s.richness));
      }
      const t = tangents(d);
      const k = 160 / p.radius;
      const h = p.height(d);
      const e = p.height({ x: d.x + t.east.x * k, y: d.y + t.east.y * k, z: d.z + t.east.z * k });
      const n = p.height({ x: d.x + t.north.x * k, y: d.y + t.north.y * k, z: d.z + t.north.z * k });
      const rough = Math.hypot(e - h, n - h) / 160;
      const o = (j * MAP_W + i) * 4;
      out[o] = ore * 255;
      out[o + 1] = bad * 255;
      out[o + 2] = step(0.2, 0.03, rough) * (p.isLiquid(d) ? 0 : 1) * 255;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Credits a research spire pays for the data. New ground is worth most. */
export const surveyValue = (found: readonly Site[]): number => found.reduce((n, s) => n + (s.kind === "deposit" ? 16 + s.richness * 26 : s.kind === "wreck" ? 24 : 7), 0);

import { SeededRng, clamp, hashString } from "@demos/core";
import { COMMODITIES, COMMODITY_IDS, type CommodityId } from "../content/commodities.ts";
import { DAY } from "../content/rules.ts";
import { STATIONS, STATION_IDS, STATION_KINDS, type StationId } from "../content/stations.ts";

/** What a station has seen lately. Positive glut means it has more than it wants. */
export interface Shelf {
  glut: number;
  stock: number;
}
export type Shelves = Record<StationId, Record<CommodityId, Shelf>>;

const TAX = { buy: 1.07, sell: 0.95 } as const;

const wave = (s: StationId, c: CommodityId, seed: number, t: number): number => {
  const h = hashString(`${s}/${c}`, seed);
  const a = (h % 1000) / 1000;
  const b = ((h >>> 10) % 1000) / 1000;
  const d = t / DAY;
  return 0.65 * Math.sin((d / (7 + a * 9) + b) * Math.PI * 2) + 0.35 * Math.sin((d / (2.6 + b * 3) + a) * Math.PI * 2);
};

/** Units traded before the price moves by about a third. Cheap goods have deep markets. */
export const depth = (c: CommodityId): number => clamp(7200 / COMMODITIES[c].price, 18, 260);
/** Most a station keeps of something it stocks. */
export const shelfSize = (c: CommodityId): number => Math.round(depth(c) * 1.4);

export function openMarkets(seed: number): Shelves {
  const rng = new SeededRng(seed).fork("markets");
  return Object.fromEntries(
    STATION_IDS.map((s) => [s, Object.fromEntries(COMMODITY_IDS.map((c) => [c, { glut: rng.range(-0.25, 0.25), stock: STATIONS[s].stocks.includes(c) ? Math.round(shelfSize(c) * rng.range(0.5, 1)) : 0 }]))]),
  ) as Shelves;
}

/** Going rate at a station, before its cut. */
export function rate(s: StationId, c: CommodityId, seed: number, t: number, glut: number): number {
  const def = COMMODITIES[c];
  const st = STATIONS[s];
  const want = (st.wants[c] ?? 1) * (STATION_KINDS[st.kind].wants[c] ?? 1);
  return def.price * want * (1 + def.swing * wave(s, c, seed, t)) * (1 - 0.55 * Math.tanh(glut));
}

export interface Quote {
  /** Credits for the next unit, each way. */
  sell: number;
  buy: number;
  /** -1 falling, 0 steady, 1 rising. */
  trend: -1 | 0 | 1;
}

export function quote(s: StationId, c: CommodityId, seed: number, t: number, shelf: Shelf): Quote {
  const now = rate(s, c, seed, t, shelf.glut);
  const soon = rate(s, c, seed, t + DAY, shelf.glut * 0.8);
  const k = soon / now - 1;
  return { sell: Math.max(1, Math.round(now * TAX.sell)), buy: Math.max(1, Math.round(now * TAX.buy)), trend: k > 0.015 ? 1 : k < -0.015 ? -1 : 0 };
}

/** What `units` would fetch, or cost, with the price moving under each one. Leaves the shelf alone unless told to commit. */
export function trade(s: StationId, c: CommodityId, seed: number, t: number, shelf: Shelf, units: number, way: "buy" | "sell", commit: boolean): number {
  const per = (way === "sell" ? 1 : -1) / depth(c);
  let glut = shelf.glut;
  let sum = 0;
  for (let i = 0; i < units; i++) {
    sum += Math.max(1, rate(s, c, seed, t, glut) * TAX[way]);
    glut += per;
  }
  if (commit) {
    shelf.glut = clamp(glut, -2.5, 2.5);
    shelf.stock = Math.max(0, shelf.stock + (way === "sell" ? units : -units));
  }
  return Math.round(sum);
}

/** Lets markets settle for `days`. */
export function settle(shelves: Shelves, days: number): void {
  const keep = Math.exp(-days / 4.5);
  for (const s of STATION_IDS) {
    for (const c of COMMODITY_IDS) {
      const x = shelves[s][c];
      x.glut *= keep;
      const full = STATIONS[s].stocks.includes(c) ? shelfSize(c) : 0;
      x.stock = full + (x.stock - full) * keep;
    }
  }
}

/** The best price for something among all stations, for the scanner's comparison. */
export function bestBuyer(c: CommodityId, seed: number, t: number, shelves: Shelves): { station: StationId; price: number } {
  let best: { station: StationId; price: number } = { station: STATION_IDS[0]!, price: 0 };
  for (const s of STATION_IDS) {
    const price = quote(s, c, seed, t, shelves[s][c]).sell;
    if (price > best.price) best = { station: s, price };
  }
  return best;
}

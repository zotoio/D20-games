import { SeededRng } from "@demos/core";
import { BODIES, PORTS_OF_CALL, type BodyId } from "../content/bodies.ts";
import { COMMODITIES, type CommodityId } from "../content/commodities.ts";
import { ENEMIES, type EnemyId } from "../content/enemies.ts";
import { DAY, GM } from "../content/rules.ts";
import { STATIONS, STATION_IDS, type ContractKind, type StationId } from "../content/stations.ts";
import type { Orbits } from "./orbits.ts";
import { dist } from "./vec.ts";

export interface Contract {
  id: string;
  kind: ContractKind;
  from: StationId;
  /** Where to hand it in. */
  to: StationId;
  /** Where the work is, for bounties and surveys. */
  body: BodyId | null;
  enemy: EnemyId | null;
  item: CommodityId | null;
  /** Units to carry, kills to make, or sites to resolve. */
  count: number;
  reward: number;
  /** Seconds since the start of the game. */
  deadline: number;
}

/** A board changes this often. */
const EPOCH = 4 * DAY;
export const epochOf = (t: number): number => Math.floor(t / EPOCH);

/** Worlds with ground to survey. */
const SURFACES: readonly BodyId[] = PORTS_OF_CALL.filter((b) => BODIES[b].radius > 0);
const LOADS: readonly CommodityId[] = ["food", "medicine", "machinery", "components"];
const TARGETS: readonly { enemy: EnemyId; count: readonly [number, number]; each: number }[] = [
  { enemy: "raider", count: [2, 4], each: 480 },
  { enemy: "drone", count: [3, 5], each: 330 },
  { enemy: "corvette", count: [1, 1], each: 2300 },
  { enemy: "walker", count: [2, 4], each: 380 },
];

/** What is pinned to a station's board right now. */
export function boardFor(s: StationId, seed: number, orbits: Orbits, t: number): Contract[] {
  const e = epochOf(t);
  const rng = new SeededRng(seed).fork(`board-${s}-${e}`);
  const here = STATIONS[s];
  const away = (b: BodyId) => dist(orbits.at(here.body, t), orbits.at(b, t)) / GM;
  const kinds = here.contracts;
  return Array.from({ length: 5 }, (_, i) => {
    const kind = kinds[i % kinds.length]!;
    const id = `${s}-${e}-${i}`;
    if (kind === "delivery") {
      const to = rng.pick(STATION_IDS.filter((x) => x !== s));
      const item = rng.pick(LOADS);
      const count = rng.int(2, 5) * 8;
      const far = away(STATIONS[to].body);
      return { id, kind, from: s, to, body: null, enemy: null, item, count, reward: round(260 + count * COMMODITIES[item].price * 0.24 + far * 4.4 * (1 + BODIES[STATIONS[to].body].risk)), deadline: t + (12 + far / 9) * DAY };
    }
    if (kind === "bounty") {
      const target = rng.pick(TARGETS);
      const count = rng.int(...target.count);
      return { id, kind, from: s, to: s, body: null, enemy: target.enemy, item: null, count, reward: round(count * target.each * rng.range(0.9, 1.25)), deadline: t + 60 * DAY };
    }
    const local = i < 3 && SURFACES.includes(here.body);
    const real = local ? here.body : rng.pick(SURFACES);
    const count = rng.int(8, 14);
    return { id, kind, from: s, to: s, body: real, enemy: null, item: null, count, reward: round(300 + count * 34 + away(real) * 5), deadline: t + (30 + away(real) / 6) * DAY };
  });
}

const round = (n: number): number => Math.round(n / 10) * 10;

export function describe(c: Contract): { title: string; detail: string } {
  if (c.kind === "delivery") return { title: `Carry ${c.count} ${COMMODITIES[c.item!].name.toLowerCase()} to ${STATIONS[c.to].name}`, detail: `Loaded when you accept. ${c.count / 8} crates.` };
  if (c.kind === "bounty") return { title: `Destroy ${c.count} ${ENEMIES[c.enemy!].name.toLowerCase()}${c.count > 1 ? "s" : ""}`, detail: `Any lane, any world. Report back to ${STATIONS[c.to].name}.` };
  return { title: `Survey ${BODIES[c.body!].name}`, detail: `Resolve ${c.count} sites from orbit, then bring the data to ${STATIONS[c.to].name}.` };
}

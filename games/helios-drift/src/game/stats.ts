import { COMMODITIES, COMMODITY_IDS, type CommodityId } from "../content/commodities.ts";
import type { SubsystemId } from "../content/faults.ts";
import { RULES } from "../content/rules.ts";
import { SHIPS } from "../content/ships/index.ts";
import { UPGRADES, type UpgradeId } from "../content/upgrades.ts";
import type { Drive } from "../world/orbits.ts";
import type { Hold, State } from "./state.ts";

/** Multiplier from an upgrade at its fitted level. */
export const boost = (s: State, id: UpgradeId): number => UPGRADES[id].steps[levelOf(s, id)]!;
export const levelOf = (s: State, id: UpgradeId): number => (UPGRADES[id].on === "ship" ? s.ship.upgrades : s.pilot.upgrades)[id] ?? 0;
export const faulty = (s: State, id: SubsystemId): boolean => s.ship.faults.includes(id);
/** 1 at two pips. */
const pipped = (n: number): number => 0.5 + n * 0.25;

export const units = (h: Hold): number => COMMODITY_IDS.reduce((n, c) => n + (h[c] ?? 0), 0);
export const entries = (h: Hold): [CommodityId, number][] => COMMODITY_IDS.flatMap((c) => ((h[c] ?? 0) > 0 ? [[c, h[c]!] as [CommodityId, number]] : []));
export function put(h: Hold, c: CommodityId, n: number): void {
  const next = (h[c] ?? 0) + n;
  if (next > 0) h[c] = next;
  else delete h[c];
}
/** Crates a hold takes up. Each crate holds one kind of thing. */
export const crates = (h: Hold): number => entries(h).reduce((n, [, u]) => n + Math.ceil(u / RULES.cargo.unitsPerCrate), 0);
/** Units of `c` that still fit. */
export function room(h: Hold, c: CommodityId, limit: number): number {
  const per = RULES.cargo.unitsPerCrate;
  const have = h[c] ?? 0;
  const slack = Math.ceil(have / per) * per - have;
  return slack + Math.max(0, limit - crates(h)) * per;
}
export const worth = (h: Hold): number => entries(h).reduce((n, [c, u]) => n + COMMODITIES[c].price * u, 0);

/** The ship as it flies today: its plans, what has been bolted on, what is broken and where the power goes. */
export function shipStats(s: State) {
  const def = SHIPS[s.ship.id];
  const p = s.ship.power;
  const drive = faulty(s, "engines") ? 0.6 : 1;
  const reactor = boost(s, "reactor") * (faulty(s, "reactor") ? 0.5 : 1);
  return {
    def,
    hull: def.hull * boost(s, "plating"),
    shield: def.shield * boost(s, "shield"),
    regen: faulty(s, "shields") ? 0 : def.regen * boost(s, "shield") * p.shields * 0.5,
    tank: def.tank * boost(s, "tank"),
    top: def.top * (0.7 + p.engines * 0.15) * drive,
    thrust: def.thrust * boost(s, "engine") * pipped(p.engines) * drive,
    turn: def.turn * (0.8 + p.engines * 0.1),
    damage: boost(s, "guns") * (0.6 + p.weapons * 0.2),
    /** Weapon capacitor refill per second, out of 100. */
    refill: 14 * reactor * pipped(p.weapons),
    rate: faulty(s, "weapons") ? 0.5 : 1,
    laser: def.mining.power * boost(s, "laser") * (faulty(s, "reactor") ? 0.6 : 1),
    scan: { range: def.scanner.range * boost(s, "sensors"), detail: Math.min(1, def.scanner.detail * (0.6 + 0.4 * boost(s, "sensors"))), seconds: def.scanner.seconds / boost(s, "sensors") },
    mass: def.mass + s.ship.fuel + units(s.ship.cargo) * RULES.cargo.tonnesPerUnit,
    /** Life-support draw in kW, and the reactor's output share. */
    draw: def.draw / boost(s, "reactor"),
    reactor,
  };
}
export type ShipStats = ReturnType<typeof shipStats>;

export function driveOf(s: State): Drive {
  const st = shipStats(s);
  return { dry: st.mass - s.ship.fuel, fuel: s.ship.fuel, accel: st.def.torch * boost(s, "engine") * (faulty(s, "engines") ? 0.6 : 1) };
}
export const suitCarry = (s: State): number => Math.round(RULES.suit.carry * (0.6 + 0.4 * boost(s, "suit")));
export const cutterPower = (s: State): number => boost(s, "cutter");

import { SeededRng } from "@demos/core";
import { z } from "zod";
import { BODY_IDS, PORTS_OF_CALL } from "../content/bodies.ts";
import { COMMODITY_IDS } from "../content/commodities.ts";
import { ENEMY_IDS } from "../content/enemies.ts";
import { SUBSYSTEM_IDS } from "../content/faults.ts";
import { GUIDE, type GuideFact } from "../content/guide.ts";
import { RULES } from "../content/rules.ts";
import { SHIPS, SHIP_IDS } from "../content/ships/index.ts";
import { STATION_IDS } from "../content/stations.ts";
import { ENCOUNTER_IDS, PROFILE_IDS } from "../content/travel.ts";
import { MAX_LEVEL, UPGRADE_IDS } from "../content/upgrades.ts";
import { openMarkets } from "../world/market.ts";
import { shipName } from "../world/names.ts";

const ids = <T extends string>(list: readonly T[]) => z.enum(list as readonly [T, ...T[]]);
const count = z.number().int().min(0).max(1e6);
const amount = z.number().finite().min(0).max(1e12);
const real = z.number().finite().min(-1e15).max(1e15);
const point = z.strictObject({ x: real, y: real, z: real });
const quat = z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()]);
const hold = z.partialRecord(ids(COMMODITY_IDS), count);
const levels = z.partialRecord(ids(UPGRADE_IDS), z.number().int().min(0).max(MAX_LEVEL));
const pips = z.number().int().min(0).max(8);
const key = z.string().max(60);

const Contract = z.strictObject({
  id: key,
  kind: z.enum(["delivery", "bounty", "survey"]),
  from: ids(STATION_IDS),
  to: ids(STATION_IDS),
  body: ids(BODY_IDS).nullable(),
  enemy: ids(ENEMY_IDS).nullable(),
  item: ids(COMMODITY_IDS).nullable(),
  count,
  reward: amount,
  deadline: amount,
  done: count,
});

const Voyage = z.strictObject({
  from: ids(BODY_IDS),
  to: ids(BODY_IDS),
  profile: ids(PROFILE_IDS),
  start: amount,
  duration: z.number().finite().positive().max(1e12),
  distance: amount,
  dv: amount,
  fuel: amount,
  accel: z.number().finite().positive().max(1000),
  p0: point,
  p1: point,
  bend: point,
});

/** Everything a save holds. The type the game plays with is made from this, so nothing can be saved that would not load. */
export const StateSchema = z.strictObject({
  seed: z.number().int().min(0).max(4294967295),
  /** Ship clock, in seconds since the start. */
  time: amount,
  /** Seconds somebody spent playing. */
  played: amount,
  credits: z.number().finite().min(-1e9).max(1e12),
  ship: z.strictObject({
    id: ids(SHIP_IDS),
    name: z.string().max(60),
    fuel: amount,
    hull: amount,
    shield: amount,
    supplies: amount,
    /** Overcharged rounds left from the ammunition locker. */
    charged: count,
    power: z.strictObject({ engines: pips, shields: pips, weapons: pips }),
    faults: z.array(ids(SUBSYSTEM_IDS)).max(SUBSYSTEM_IDS.length),
    upgrades: levels,
    cargo: hold,
    pos: point,
    quat,
    landed: z.boolean(),
  }),
  pilot: z.strictObject({ health: amount, oxygen: amount, upgrades: levels, carried: hold }),
  crew: z.strictObject({
    mode: z.enum(["seat", "walk", "foot", "eva", "rover"]),
    /** Ship space while aboard, the world's space outside. */
    pos: point,
    yaw: real,
    pitch: real,
    facing: point,
  }),
  rover: z.strictObject({ out: z.boolean(), health: amount, pos: point, facing: point, cargo: hold }),
  body: ids(PORTS_OF_CALL),
  station: ids(STATION_IDS),
  docked: z.boolean(),
  voyage: Voyage.nullable(),
  /** Trouble still ahead on this crossing. */
  ahead: z.array(z.strictObject({ id: ids(ENCOUNTER_IDS), along: z.number().min(0).max(1) })).max(6),
  /** Units taken from each vein, by "body/vein". */
  mined: z.record(key, count),
  dead: z.array(key).max(5000),
  scans: z.partialRecord(ids(BODY_IDS), z.array(key).max(200)),
  /** Credits' worth of survey data not sold yet. */
  data: amount,
  /** Where the marker is set: a site or a station. */
  target: key.nullable(),
  shelves: z.record(ids(STATION_IDS), z.record(ids(COMMODITY_IDS), z.strictObject({ glut: z.number().finite().min(-10).max(10), stock: amount }))),
  contracts: z.array(Contract).max(8),
  /** Contracts already taken off a board. */
  taken: z.array(key).max(2000),
  caches: z.array(z.strictObject({ id: key, body: ids(BODY_IDS), pos: point, fuel: amount, supplies: amount })).max(24),
  facts: z.array(ids(GUIDE.map((g) => g.fact) as GuideFact[])).max(GUIDE.length),
  log: z.strictObject({ crossings: count, metres: amount, earned: amount, kills: count, mined: count, rescues: count, visited: z.array(ids(BODY_IDS)).max(BODY_IDS.length) }),
});

export type State = z.infer<typeof StateSchema>;
export type ShipState = State["ship"];
export type Hold = State["ship"]["cargo"];
export type ActiveContract = State["contracts"][number];
export type CrewMode = State["crew"]["mode"];

const zero = () => ({ x: 0, y: 0, z: 0 });

export function newShip(id: State["ship"]["id"], seed: number, bought: number): ShipState {
  const def = SHIPS[id];
  const rng = new SeededRng(seed).fork(`name-${id}-${bought}`);
  return { id, name: shipName(rng), fuel: def.tank, hull: def.hull, shield: def.shield, supplies: def.supplies, charged: 0, power: { engines: 2, shields: 2, weapons: 2 }, faults: [], upgrades: {}, cargo: {}, pos: zero(), quat: [0, 0, 0, 1], landed: false };
}

export function newState(seed: number): State {
  const s = RULES.start;
  return {
    seed,
    time: 0,
    played: 0,
    credits: s.credits,
    ship: newShip(s.ship, seed, 0),
    pilot: { health: RULES.suit.health, oxygen: RULES.suit.oxygen, upgrades: {}, carried: {} },
    crew: { mode: "seat", pos: zero(), yaw: 0, pitch: 0, facing: { x: 0, y: 0, z: -1 } },
    rover: { out: false, health: RULES.rover.health, pos: zero(), facing: zero(), cargo: {} },
    body: s.body,
    station: s.station,
    docked: false,
    voyage: null,
    ahead: [],
    mined: {},
    dead: [],
    scans: {},
    data: 0,
    target: null,
    shelves: openMarkets(seed),
    contracts: [],
    taken: [],
    caches: [],
    facts: [],
    log: { crossings: 0, metres: 0, earned: 0, kills: 0, mined: 0, rescues: 0, visited: [s.body] },
  };
}

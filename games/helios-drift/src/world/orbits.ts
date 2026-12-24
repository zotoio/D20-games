import { SeededRng, clamp01 } from "@demos/core";
import { BODIES, BODY_IDS, type BodyDef, type BodyId } from "../content/bodies.ts";
import { DAY, GM, RULES } from "../content/rules.ts";
import { PROFILES, type ProfileId } from "../content/travel.ts";
import { add, dist, len, norm, scale, sub, type V3 } from "./vec.ts";

/** Gravitational parameters in m³/s²: an orange dwarf, a rocky planet, a gas giant. */
const MU = { star: 1.06e20, planet: 4e14, giant: 1.27e17 } as const;

/** The world a body's own system turns around: a planet, for its moons and for itself. */
const rootOf = (b: BodyId): BodyId => BODIES[b].parent ?? b;
const muOf = (parent: BodyId | null): number => (parent === null ? MU.star : BODIES[parent].kind === "giant" ? MU.giant : MU.planet);
export const periodOf = (b: BodyDef): number => Math.PI * 2 * Math.sqrt((b.orbit * GM) ** 3 / muOf(b.parent));

/** Where every body is. A system is nothing but its starting angles. */
export class Orbits {
  private readonly phase: Readonly<Record<BodyId, number>>;

  constructor(seed: number) {
    const rng = new SeededRng(seed).fork("orbits");
    this.phase = Object.fromEntries(BODY_IDS.map((b) => [b, rng.range(0, Math.PI * 2)])) as Record<BodyId, number>;
  }

  /** Metres from the star after `t` seconds. The y axis is up out of the plane. */
  at(id: BodyId, t: number): V3 {
    const b = BODIES[id];
    const a = this.phase[id] + (t / periodOf(b)) * Math.PI * 2;
    const r = b.orbit * GM;
    const p = { x: Math.cos(a) * r, y: Math.sin(a * 1 + this.phase[id] * 3) * r * 0.012, z: Math.sin(a) * r };
    return b.parent ? add(this.at(b.parent, t), p) : p;
  }

  velocity(id: BodyId, t: number): V3 {
    return scale(sub(this.at(id, t + 60), this.at(id, t - 60)), 1 / 120);
  }
}

/** What the planner needs to know about a ship. Tonnes and m/s². */
export interface Drive {
  /** Hull and cargo, without fuel. */
  dry: number;
  fuel: number;
  accel: number;
}

export interface Journey {
  from: BodyId;
  to: BodyId;
  profile: ProfileId;
  /** Seconds since the start of the game. */
  start: number;
  duration: number;
  /** Metres along the path. */
  distance: number;
  /** m/s, both burns and matching orbits. */
  dv: number;
  /** Tonnes. */
  fuel: number;
  accel: number;
  p0: V3;
  p1: V3;
  /** Bends the path round the star. */
  bend: V3;
}

export type Leg = "burn" | "coast" | "flip" | "brake" | "arrived";
export interface Progress {
  leg: Leg;
  /** 0 to 1 along the path. */
  along: number;
  /** m/s relative to the start. */
  speed: number;
  pos: V3;
  /** Way the ship is moving. */
  heading: V3;
  remaining: number;
  /** Share of the fuel for this crossing that is gone. */
  burnt: number;
}

/** Share of the crossing given to turning the ship round. */
const FLIP = 0.02;

/** The burn that covers `d` metres: accelerate for a share of the time, coast, turn round, and slow down. */
export function burn(d: number, accel: number, share: number): { duration: number; dv: number } {
  const duration = Math.sqrt((2 * d) / (accel * share * (1 - share / 2)));
  return { duration, dv: accel * share * duration };
}

export const fuelFor = (dv: number, d: Drive): number => (d.dry + d.fuel) * (1 - Math.exp(-dv / RULES.travel.exhaust));

/** Plans a crossing that meets the target where it will be, not where it is. */
export function plan(orbits: Orbits, from: BodyId, to: BodyId, start: number, profile: ProfileId, drive: Drive): Journey {
  const share = PROFILES[profile].burn;
  const p0 = orbits.at(from, start);
  // Between moons of one planet both ends share its motion, so the path is drawn as the planet sees it.
  const root = rootOf(from);
  const local = root === rootOf(to);
  const base = orbits.at(root, start);
  const target = (t: number): V3 => (local ? sub(orbits.at(to, t), sub(orbits.at(root, t), base)) : orbits.at(to, t));
  let p1 = target(start);
  let bend = { x: 0, y: 0, z: 0 };
  let distance = 0;
  let b = { duration: 0, dv: 0 };
  for (let i = 0; i < 7; i++) {
    bend = bendOf(p0, p1);
    distance = arcLength(p0, p1, bend);
    b = burn(distance, drive.accel, share);
    p1 = target(start + b.duration);
  }
  bend = bendOf(p0, p1);
  const drift = local ? sub(orbits.velocity(root, start + b.duration), orbits.velocity(root, start)) : { x: 0, y: 0, z: 0 };
  const match = len(sub(sub(orbits.velocity(to, start + b.duration), orbits.velocity(from, start)), drift));
  const dv = b.dv + match;
  return { from, to, profile, start, duration: b.duration, distance, dv, fuel: fuelFor(dv, drive), accel: drive.accel, p0, p1, bend };
}

/** The cheapest day to leave in the next `days`. */
export function bestWindow(orbits: Orbits, from: BodyId, to: BodyId, now: number, profile: ProfileId, drive: Drive, days: number = RULES.travel.window): { wait: number; journey: Journey } {
  let best = { wait: 0, journey: plan(orbits, from, to, now, profile, drive) };
  for (let d = 1; d <= days; d++) {
    const journey = plan(orbits, from, to, now + d * DAY, profile, drive);
    if (journey.fuel < best.journey.fuel) best = { wait: d, journey };
  }
  return best;
}

/** Pushes the middle of the path away from the star, further when the straight line would pass close to it. */
function bendOf(a: V3, b: V3): V3 {
  const mid = scale(add(a, b), 0.5);
  const d = dist(a, b);
  const r = len(mid);
  const clear = d > GM ? Math.max(0, 26 * GM - r) * 2 : 0;
  const out = r > 1 ? norm(mid) : norm({ x: -a.z, y: 0, z: a.x });
  return add(mid, out, d * 0.11 + clear);
}

export const onPath = (a: V3, b: V3, c: V3, t: number): V3 => {
  const s = 1 - t;
  return { x: s * s * a.x + 2 * s * t * c.x + t * t * b.x, y: s * s * a.y + 2 * s * t * c.y + t * t * b.y, z: s * s * a.z + 2 * s * t * c.z + t * t * b.z };
};

function arcLength(a: V3, b: V3, c: V3): number {
  let sum = 0;
  let last = a;
  for (let i = 1; i <= 16; i++) {
    const p = onPath(a, b, c, i / 16);
    sum += dist(last, p);
    last = p;
  }
  return sum;
}

/** Where a crossing has got to. */
export function progress(j: Journey, t: number): Progress {
  const e = clamp01((t - j.start) / j.duration) * j.duration;
  const tb = (PROFILES[j.profile].burn * j.duration) / 2;
  const top = j.accel * tb;
  const ts = j.duration - tb;
  const full = j.accel * tb * tb + top * (ts - tb);
  const gone = e < tb ? 0.5 * j.accel * e * e : e < ts ? 0.5 * j.accel * tb * tb + top * (e - tb) : full - 0.5 * j.accel * (j.duration - e) ** 2;
  const speed = e < tb ? j.accel * e : e < ts ? top : j.accel * (j.duration - e);
  const along = clamp01(gone / full);
  const pos = onPath(j.p0, j.p1, j.bend, along);
  const flip = Math.max(FLIP * j.duration, 1);
  const leg: Leg = e >= j.duration ? "arrived" : e < tb - flip / 2 ? "burn" : e < ts - flip / 2 ? (ts - tb < flip * 1.5 ? "flip" : "coast") : e < ts + flip / 2 ? "flip" : "brake";
  const burnt = clamp01((Math.min(e, tb) + Math.max(0, e - ts)) / (2 * tb));
  return { leg, along, speed, pos, heading: norm(sub(onPath(j.p0, j.p1, j.bend, Math.min(1, along + 0.01)), onPath(j.p0, j.p1, j.bend, Math.max(0, along - 0.01)))), remaining: j.duration - e, burnt };
}

/** 0 before the flip, 1 after. The ship's attitude follows it. */
export function flipAt(j: Journey, t: number): number {
  const ts = j.duration - (PROFILES[j.profile].burn * j.duration) / 2;
  const flip = Math.max(FLIP * j.duration, 1);
  return clamp01((t - j.start - (ts - flip / 2)) / flip);
}

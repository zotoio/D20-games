import { clamp } from "@demos/core";
import { FIXTURES, type FixtureDef, type FixtureKind } from "../content/fixtures.ts";
import { RULES } from "../content/rules.ts";
import type { DeckDef, RoomDef, ShipDef, Side } from "../content/ships/index.ts";

/** An axis-aligned solid in ship space. */
export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** Something to stand on. `ya` and `yb` are its heights at the low and high end of `along`. */
export interface Floor {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  ya: number;
  yb: number;
  along: "x" | "z";
}

export type WallSide = Exclude<Side, "roof">;
/** One rectangle of wall. `u` runs along it and `v` up from y = 0. */
export interface WallPiece {
  room: string;
  side: WallSide;
  /** The wall's plane: x for port and starboard, z for fore and aft. */
  at: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}
export interface Pane extends WallPiece {
  roof?: { z0: number; z1: number; y: number; x0: number; x1: number };
}

export interface Doorway {
  id: string;
  side: WallSide;
  /** Middle of the opening. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /** Gap between the two rooms' walls. */
  gap: number;
}

export interface Spot {
  id: string;
  kind: FixtureKind;
  def: FixtureDef;
  room: string;
  x: number;
  y: number;
  z: number;
  turn: number;
  /** Where a hand would go. */
  reach: { x: number; y: number; z: number };
}

/** The way out. Heads outwards from the hull along (dx, dz), sloping down to the ground. */
export interface Ramp {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  w: number;
  h: number;
  length: number;
  drop: number;
  /** Shuts the opening while the ramp is up. */
  door: Box;
}

export interface Hull {
  boxes: readonly Box[];
  floors: readonly Floor[];
  walls: readonly WallPiece[];
  panes: readonly Pane[];
  doorways: readonly Doorway[];
  spots: readonly Spot[];
  ramp: Ramp;
  /** Middle of each crate slot, in the order they fill. */
  slots: readonly { x: number; y: number; z: number }[];
}

const OPPOSITE: Record<WallSide, WallSide> = { fore: "aft", aft: "fore", port: "starboard", starboard: "port" };
const WALLS: readonly WallSide[] = ["fore", "aft", "port", "starboard"];
const THICK = 0.1;

const plane = (r: RoomDef, s: WallSide): number => (s === "fore" ? r.z[0] : s === "aft" ? r.z[1] : s === "port" ? r.x[0] : r.x[1]);
const span = (r: RoomDef, s: WallSide): readonly [number, number] => (s === "fore" || s === "aft" ? r.x : r.z);

interface Hole {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** Turns a ship's floor plan into walls, floors, solids and things to use. */
export function compile(ship: ShipDef): Hull {
  const { rooms, doors, decks, rails, fixtures, ramp } = ship.interior;
  const boxes: Box[] = [];
  const floors: Floor[] = [];
  const walls: WallPiece[] = [];
  const panes: Pane[] = [];
  const doorways: Doorway[] = [];
  const holes = new Map<string, Hole[]>();
  const cut = (room: string, side: WallSide, hole: Hole) => holes.set(`${room}/${side}`, [...(holes.get(`${room}/${side}`) ?? []), hole]);

  for (const d of doors) {
    const a = rooms[d.a]!;
    const b = rooms[d.b]!;
    const y = d.y ?? a.y;
    const hole = { u0: d.at - d.w / 2, u1: d.at + d.w / 2, v0: y, v1: y + d.h };
    cut(d.a, d.side, hole);
    cut(d.b, OPPOSITE[d.side], hole);
    const pa = plane(a, d.side);
    const pb = plane(b, OPPOSITE[d.side]);
    const [lo, hi] = pa < pb ? [pa, pb] : [pb, pa];
    const mid = (lo + hi) / 2;
    const across = d.side === "fore" || d.side === "aft";
    floors.push(across ? { x0: hole.u0, x1: hole.u1, z0: lo - 0.02, z1: hi + 0.02, ya: y, yb: y, along: "x" } : { x0: lo - 0.02, x1: hi + 0.02, z0: hole.u0, z1: hole.u1, ya: y, yb: y, along: "x" });
    doorways.push({ id: `${d.a}-${d.b}`, side: d.side, x: across ? d.at : mid, y, z: across ? mid : d.at, w: d.w, h: d.h, gap: hi - lo });
  }

  const rr = rooms[ramp.room]!;
  const rp = plane(rr, ramp.side);
  const out = ramp.side === "fore" || ramp.side === "port" ? -1 : 1;
  const across = ramp.side === "fore" || ramp.side === "aft";
  cut(ramp.room, ramp.side, { u0: ramp.at - ramp.w / 2, u1: ramp.at + ramp.w / 2, v0: rr.y, v1: rr.y + ramp.h });
  const near = rp + out * 0.02;
  const far = rp + out * (THICK + 0.05);
  const [d0, d1] = near < far ? [near, far] : [far, near];
  const door: Box = across ? { x0: ramp.at - ramp.w / 2, x1: ramp.at + ramp.w / 2, z0: d0, z1: d1, y0: rr.y, y1: rr.y + ramp.h } : { x0: d0, x1: d1, z0: ramp.at - ramp.w / 2, z1: ramp.at + ramp.w / 2, y0: rr.y, y1: rr.y + ramp.h };
  const compiledRamp: Ramp = { x: across ? ramp.at : rp, y: rr.y, z: across ? rp : ramp.at, dx: across ? 0 : out, dz: across ? out : 0, w: ramp.w, h: ramp.h, drop: ship.gear + rr.y, length: (ship.gear + rr.y) * 1.95, door };

  for (const [name, r] of Object.entries(rooms)) {
    floors.push({ x0: r.x[0], x1: r.x[1], z0: r.z[0], z1: r.z[1], ya: r.y, yb: r.y, along: "x" });
    for (const w of r.windows ?? []) {
      if (w.side === "roof") {
        panes.push({ room: name, side: "fore", at: 0, u0: 0, u1: 0, v0: 0, v1: 0, roof: { x0: r.x[0] + 0.15, x1: r.x[1] - 0.15, z0: w.from, z1: w.to, y: r.y + r.h } });
        continue;
      }
      const hole = { u0: w.from, u1: w.to, v0: r.y + w.sill, v1: r.y + w.head };
      cut(name, w.side, hole);
      const pane = { room: name, side: w.side, at: plane(r, w.side), ...hole };
      panes.push(pane);
      boxes.push(slab(pane));
    }
    for (const side of WALLS) {
      const [a, b] = span(r, side);
      for (const p of tile(a, b, r.y, r.y + r.h, holes.get(`${name}/${side}`) ?? [])) {
        const piece = { room: name, side, at: plane(r, side), ...p };
        walls.push(piece);
        boxes.push(slab(piece));
      }
    }
  }
  for (const d of decks) floors.push({ x0: d.x[0], x1: d.x[1], z0: d.z[0], z1: d.z[1], ya: d.y[0], yb: d.y[1], along: d.along ?? "x" });
  for (const r of rails) boxes.push({ x0: Math.min(r.from[0], r.to[0]) - 0.04, x1: Math.max(r.from[0], r.to[0]) + 0.04, z0: Math.min(r.from[1], r.to[1]) - 0.04, z1: Math.max(r.from[1], r.to[1]) + 0.04, y0: r.y, y1: r.y + 1.05 });

  const spots: Spot[] = [];
  const slots: { x: number; y: number; z: number }[] = [];
  const seen = new Map<string, number>();
  for (const f of fixtures) {
    const def = FIXTURES[f.kind];
    const y = f.y ?? rooms[f.room]!.y;
    if (f.kind === "crates") {
      const [nx, nz, ny] = f.stack ?? [1, 1, 1];
      const s = ship.crateSize + 0.05;
      for (let k = 0; k < ny; k++) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) slots.push({ x: f.x + (i - (nx - 1) / 2) * s, y: y + (k + 0.5) * ship.crateSize, z: f.z + (j - (nz - 1) / 2) * s });
      boxes.push({ x0: f.x - (nx * s) / 2, x1: f.x + (nx * s) / 2, z0: f.z - (nz * s) / 2, z1: f.z + (nz * s) / 2, y0: y, y1: y + ny * s });
      continue;
    }
    const turn = f.turn ?? 0;
    const [w, d] = turn % 2 === 0 ? [def.size[0], def.size[1]] : [def.size[1], def.size[0]];
    if (!def.hung) boxes.push({ x0: f.x - w / 2, x1: f.x + w / 2, z0: f.z - d / 2, z1: f.z + d / 2, y0: y, y1: y + def.size[2] });
    const nth = (seen.get(f.kind) ?? 0) + 1;
    seen.set(f.kind, nth);
    const face = [[0, 1], [1, 0], [0, -1], [-1, 0]][turn]!;
    const front = def.size[1] / 2;
    const lift = def.hung ? 1.35 : 0;
    spots.push({ id: `${f.kind}${nth}`, kind: f.kind, def, room: f.room, x: f.x, y: y + lift, z: f.z, turn, reach: { x: f.x + face[0]! * front, y: y + lift + (def.hung ? 0 : Math.min(1.2, def.size[2] * 0.75)), z: f.z + face[1]! * front } });
  }
  return { boxes, floors, walls, panes, doorways, spots, ramp: compiledRamp, slots };
}

function slab(p: WallPiece): Box {
  const out = p.side === "fore" || p.side === "port" ? -1 : 1;
  const [a, b] = out < 0 ? [p.at - THICK, p.at] : [p.at, p.at + THICK];
  return p.side === "fore" || p.side === "aft" ? { x0: p.u0, x1: p.u1, z0: a, z1: b, y0: p.v0, y1: p.v1 } : { x0: a, x1: b, z0: p.u0, z1: p.u1, y0: p.v0, y1: p.v1 };
}

/** Cuts holes out of a wall and returns the rectangles that are left. */
function tile(u0: number, u1: number, v0: number, v1: number, holes: readonly Hole[]): Hole[] {
  const cuts = [...new Set([u0, u1, ...holes.flatMap((h) => [clamp(h.u0, u0, u1), clamp(h.u1, u0, u1)])])].sort((a, b) => a - b);
  const out: Hole[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]!;
    const b = cuts[i + 1]!;
    if (b - a < 1e-4) continue;
    const over = holes.filter((h) => h.u0 < b - 1e-4 && h.u1 > a + 1e-4).sort((p, q) => p.v0 - q.v0);
    let v = v0;
    for (const h of over) {
      if (h.v0 > v + 1e-4) out.push({ u0: a, u1: b, v0: v, v1: h.v0 });
      v = Math.max(v, h.v1);
    }
    if (v < v1 - 1e-4) out.push({ u0: a, u1: b, v0: v, v1 });
  }
  return out;
}

export function floorHeight(f: Floor, x: number, z: number): number {
  if (f.ya === f.yb) return f.ya;
  const t = f.along === "x" ? (x - f.x0) / (f.x1 - f.x0) : (z - f.z0) / (f.z1 - f.z0);
  return f.ya + (f.yb - f.ya) * clamp(t, 0, 1);
}

export interface Walker {
  x: number;
  y: number;
  z: number;
}

/** Distance out along the ramp and to its side. */
export const rampCoords = (r: Ramp, x: number, z: number): { along: number; side: number } => ({ along: (x - r.x) * r.dx + (z - r.z) * r.dz, side: (x - r.x) * r.dz + (z - r.z) * r.dx });
export const rampFloor = (r: Ramp, along: number): number => r.y - (clamp(along, 0, r.length) / r.length) * r.drop;

/** The floor under someone, or null over a hole. `open` lets them out onto the ramp. */
export function floorAt(h: Hull, p: Walker, open: boolean): number | null {
  let best: number | null = null;
  const reach = p.y + RULES.walk.step;
  for (const f of h.floors) {
    if (p.x < f.x0 || p.x > f.x1 || p.z < f.z0 || p.z > f.z1) continue;
    const y = floorHeight(f, p.x, p.z);
    if (y <= reach && (best === null || y > best)) best = y;
  }
  if (open) {
    const { along, side } = rampCoords(h.ramp, p.x, p.z);
    if (along > -0.05 && Math.abs(side) <= h.ramp.w / 2) {
      const y = rampFloor(h.ramp, along);
      if (y <= reach && (best === null || y > best)) best = y;
    }
  }
  return best;
}

/** Moves someone by (dx, dz) and slides them along whatever they meet. */
export function walk(h: Hull, p: Walker, dx: number, dz: number, open: boolean): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
  for (let s = 0; s < steps; s++) {
    p.x += dx / steps;
    p.z += dz / steps;
    for (let pass = 0; pass < 2; pass++) {
      for (const b of h.boxes) push(p, b);
      if (!open) push(p, h.ramp.door);
    }
    const { along, side } = rampCoords(h.ramp, p.x, p.z);
    if (open && along > 0.2 && Math.abs(side) <= h.ramp.w / 2) {
      const edge = h.ramp.w / 2 - RULES.walk.radius * 0.6;
      const over = clamp(side, -edge, edge) - side;
      p.x += h.ramp.dz * over;
      p.z += h.ramp.dx * over;
    }
  }
}

function push(p: Walker, b: Box): void {
  if (b.y1 <= p.y + RULES.walk.step || b.y0 >= p.y + RULES.walk.height) return;
  const r = RULES.walk.radius;
  const nx = clamp(p.x, b.x0, b.x1);
  const nz = clamp(p.z, b.z0, b.z1);
  const dx = p.x - nx;
  const dz = p.z - nz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    p.x = nx + (dx / d) * r;
    p.z = nz + (dz / d) * r;
    return;
  }
  const gaps = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z];
  const k = gaps.indexOf(Math.min(...gaps));
  if (k === 0) p.x = b.x0 - r;
  else if (k === 1) p.x = b.x1 + r;
  else if (k === 2) p.z = b.z0 - r;
  else p.z = b.z1 + r;
}

export function roomAt(ship: ShipDef, p: Walker): string | null {
  for (const [name, r] of Object.entries(ship.interior.rooms)) if (p.x >= r.x[0] - 0.12 && p.x <= r.x[1] + 0.12 && p.z >= r.z[0] - 0.12 && p.z <= r.z[1] + 0.12 && p.y >= r.y - 0.6 && p.y <= r.y + r.h) return name;
  return null;
}

export const isStairs = (d: DeckDef): boolean => d.look === "stairs";

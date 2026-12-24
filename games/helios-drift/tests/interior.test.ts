import { describe, expect, it } from "vitest";
import { FIXTURES } from "../src/content/fixtures.ts";
import { SUBSYSTEM_IDS } from "../src/content/faults.ts";
import { RULES } from "../src/content/rules.ts";
import { SHIPS, SHIP_IDS, type ShipId } from "../src/content/ships/index.ts";
import { compile, floorAt, rampCoords, roomAt, walk, type Walker } from "../src/world/interior.ts";

/** Walks a crew member everywhere they can get to, in small steps. */
function explore(id: ShipId): { visited: Walker[]; rooms: Set<string> } {
  const ship = SHIPS[id];
  const hull = compile(ship);
  const seat = hull.spots.find((s) => s.kind === "helm")!;
  const start = { x: seat.reach.x, y: seat.y, z: seat.reach.z + 0.45 };
  const key = (p: Walker) => `${Math.round(p.x / 0.25)},${Math.round(p.y / 0.5)},${Math.round(p.z / 0.25)}`;
  const seen = new Map([[key(start), start]]);
  const queue = [start];
  while (queue.length) {
    const p = queue.pop()!;
    for (const [dx, dz] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]] as const) {
      const q = { ...p };
      walk(hull, q, dx, dz, true);
      const y = floorAt(hull, q, true);
      if (y === null || y < q.y - 0.6) continue;
      q.y = y;
      if (seen.has(key(q)) || rampCoords(hull.ramp, q.x, q.z).along > hull.ramp.length + 0.5) continue;
      seen.set(key(q), q);
      queue.push(q);
    }
  }
  const visited = [...seen.values()];
  return { visited, rooms: new Set(visited.map((p) => roomAt(ship, p)).filter((r): r is string => r !== null)) };
}

describe.each(SHIP_IDS)("%s interior", (id) => {
  const ship = SHIPS[id];
  const hull = compile(ship);
  const { visited, rooms } = explore(id);

  it("lets you walk from the seat to every room", () => {
    expect([...rooms].sort()).toEqual(Object.keys(ship.interior.rooms).sort());
  });

  it("puts everything usable within reach of somewhere you can stand in its own room", () => {
    for (const s of hull.spots.filter((x) => x.def.use)) {
      const near = Math.min(...visited.filter((p) => roomAt(ship, p) === s.room && Math.abs(p.y - (s.reach.y - 1)) < 1.2).map((p) => Math.hypot(p.x - s.reach.x, p.z - s.reach.z)));
      expect(near, s.id).toBeLessThan(1.1);
    }
  });

  it("reaches the ground down the ramp", () => {
    const low = Math.min(...visited.map((p) => p.y));
    expect(low).toBeLessThan(-ship.gear + 0.4);
  });

  it("keeps people in when the ramp is up", () => {
    const r = hull.ramp;
    const p = { x: r.x - r.dx * 0.6, y: r.y, z: r.z - r.dz * 0.6 };
    for (let i = 0; i < 20; i++) walk(hull, p, r.dx * 0.2, r.dz * 0.2, false);
    expect(rampCoords(r, p.x, p.z).along).toBeLessThan(0);
  });

  it("has human headroom, one slot for each crate, and somewhere to fix every system", () => {
    for (const r of Object.values(ship.interior.rooms)) expect(r.h).toBeGreaterThan(RULES.walk.height + 0.2);
    expect(hull.slots.length).toBe(ship.crates);
    const fixes = new Set(hull.spots.flatMap((s) => s.def.fixes ?? []));
    expect([...fixes].sort()).toEqual([...SUBSYSTEM_IDS].sort());
    for (const use of ["helm", "cryo", "rest", "suit", "airlock"]) expect(hull.spots.some((s) => s.def.use === use), use).toBe(true);
  });

  it("keeps furniture inside its room", () => {
    for (const s of hull.spots) {
      const r = ship.interior.rooms[s.room]!;
      const [w, d] = s.turn % 2 === 0 ? [s.def.size[0], s.def.size[1]] : [s.def.size[1], s.def.size[0]];
      expect(s.x - w / 2, s.id).toBeGreaterThan(r.x[0] - 0.02);
      expect(s.x + w / 2, s.id).toBeLessThan(r.x[1] + 0.02);
      expect(s.z - d / 2, s.id).toBeGreaterThan(r.z[0] - 0.02);
      expect(s.z + d / 2, s.id).toBeLessThan(r.z[1] + 0.02);
      expect(FIXTURES[s.kind].size[2]).toBeLessThan(r.h);
    }
  });
});

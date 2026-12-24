import { SeededRng, clamp01, hash2, smoothstep } from "@demos/core";
import { BoxBuilder } from "./citygen.ts";
import { caveSample, roadDistance, terrainHeight, terrainNormal, touchesRoad } from "./sample.ts";
import { CELL, GRID, HALF, LAVA_LEVEL, type EnemyKind, type World } from "./types.ts";

interface Sites {
  camp: { x: number; z: number };
  ruins: { x: number; z: number };
  lookout: { x: number; z: number };
  angles: { city: number; forest: number; caves: number; camp: number };
  topY: number;
}

/** Yaw whose forward (-sin, -cos) points along dx,dz. */
export const yawToward = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

export function populate(world: World, rng: SeededRng, sites: Sites): void {
  const ground = (x: number, z: number) => terrainHeight(world.height, x, z);
  const { volcano, city } = world;
  let crateNo = 0;
  let canNo = 0;
  const crate = (x: number, z: number, tier: 1 | 2 | 3, y = ground(x, z), yaw = rng.range(0, 6.28)) =>
    world.crates.push({ id: `crate-${crateNo++}`, x, y, z, yaw, tier });
  const canister = (x: number, z: number, y = ground(x, z)) => world.canisters.push({ id: `cell-${canNo++}`, x, y, z });
  const garrison = (id: string, x: number, z: number, y: number, radius: number, units: EnemyKind[]) => world.garrisons.push({ id, x, z, y, radius, units });
  const terminal = (id: string, x: number, z: number, y: number, yaw: number) => world.terminals.push({ id, x, y, z, yaw });
  const landmark = (id: string, name: string, biome: World["landmarks"][number]["biome"], x: number, z: number, radius: number, y = ground(x, z)) =>
    world.landmarks.push({ id, name, biome, x, z, y, radius });

  // ---- Landfall camp -----------------------------------------------------
  {
    const { camp, angles } = sites;
    const yaw = -angles.camp;
    const y = ground(camp.x, camp.z);
    const b = new BoxBuilder(world.boxes, camp.x, camp.z, yaw, y);
    const container = (u: number, v: number, turn: number, tint: number, up = 0) => {
      b.add("metal", u, up, v, 6.1, 2.6, 2.44, tint, true, turn);
      b.add("dark", u, up + 2.6, v, 6.2, 0.12, 2.5, 0x33363c, false, turn);
      b.add("dark", u, up - 0.02, v, 6.2, 0.14, 2.5, 0x33363c, false, turn);
    };
    container(-9, -13, 0.12, 0x3f6f6b);
    container(-2.4, -13.6, -0.05, 0x8c7a66);
    container(-6, -13.2, 0.04, 0x5b6a68, 2.72);
    container(13, -4, Math.PI / 2 - 0.1, 0x3f6f6b);
    container(12.4, 6, Math.PI / 2 + 0.16, 0x9a5b3c);
    const open = (u: number, v: number, r: number) => {
      const p = b.at(u, v);
      return !touchesRoad(world, p.x, p.z, r);
    };
    const tents = ([[3, 12, 0.2], [-6, 13, -0.15], [12, 14, -0.3], [-14, 11, 0.4], [-16, -4, 1.4]] as const).filter(([u, v]) => open(u, v, 3)).slice(0, 2);
    for (const [u, v, t] of tents) {
      b.add("canvas", u, 0, v, 4.6, 1.5, 3.6, 0x7d8168, true, t);
      b.add("canvas", u, 1.5, v, 4.2, 0.5, 2.6, 0x6e735c, false, t);
      b.add("canvas", u, 2, v, 4, 0.4, 1.3, 0x646952, false, t);
    }
    b.add("metal", 4.6, 0, -5.4, 2.6, 0.95, 1.1, 0x6f7a78, true, 0.3);
    b.add("dark", 4.6, 0.95, -5.4, 0.8, 0.5, 0.3, 0x26282b, false, 0.3);
    b.add("glowCool", 4.55, 1.02, -5.23, 0.66, 0.36, 0.04, 0xffffff, false, 0.3);
    b.add("dark", 8, 0, 14, 0.4, 13, 0.4, 0x33363c);
    b.add("glowCool", 8, 13, 14, 0.4, 0.4, 0.4, 0xffffff, false);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.62 + i * 0.125);
      if (!open(Math.cos(a) * 17, Math.sin(a) * 17, 1.6)) continue;
      b.add("canvas", Math.cos(a) * 17, -0.1, Math.sin(a) * 17, 3.1, 0.95, 0.95, 0x9a8f74, true, -a + Math.PI / 2);
    }
    const fire = b.at(-1, 2);
    world.lights.push({ x: fire.x, y: y + 1, z: fire.z, color: 0xff9a4a, intensity: 40, range: 20, flame: true });
    b.add("dark", -1, -0.25, 2, 1.0, 0.32, 1.0, 0x1b1917, false, 0.5);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      b.add("stone", -1 + Math.cos(a) * 0.68, -0.12, 2 + Math.sin(a) * 0.68, 0.36, 0.3 + (i % 3) * 0.05, 0.28, 0x8c877c, false, a * 1.7);
    }
    for (let i = 0; i < 3; i++) b.add("canvas", -1, 0.05 + i * 0.09, 2, 0.95, 0.12, 0.13, 0x3a2a1e, false, i * 1.05 + 0.2);
    const s = b.at(6, 3);
    world.spawn = { x: s.x, y, z: s.z, yaw: yawToward(-Math.cos(angles.camp), -Math.sin(angles.camp)) };
    const ines = b.at(2.4, -3.4);
    world.npcs.push({ id: "okafor", x: ines.x, y, z: ines.z, yaw: yawToward(s.x - ines.x, s.z - ines.z) });
    const t = b.at(-3.5, -9.4);
    terminal("log-landfall", t.x, t.z, y, yaw + Math.PI);
    const c1 = b.at(9.4, -8);
    crate(c1.x, c1.z, 1);
    const c2 = b.at(8.6, 9.8);
    crate(c2.x, c2.z, 1);
    const rv = b.at(-15, 5);
    world.vehicles.push({ id: "rover-camp", kind: "rover", x: rv.x, z: rv.z, yaw: world.spawn.yaw });
    const sk = b.at(24, 0);
    world.vehicles.push({ id: "skiff-camp", kind: "skiff", x: sk.x, z: sk.z, yaw: world.spawn.yaw + Math.PI / 2 });
    landmark("camp", "Landfall Camp", "coast", camp.x, camp.z, 55);
  }

  // ---- City --------------------------------------------------------------
  {
    const b = new BoxBuilder([], city.x, city.z, city.yaw, city.y);
    landmark("city", "Citadel District", "city", city.x, city.z, 150, city.y);
    const plaza = b.at(0, 48);
    garrison("city-plaza", plaza.x, plaza.z, city.y, 26, ["mech", "drone", "drone", "stalker"]);
    const spots: [number, number, 1 | 2 | 3][] = [[-24, 0, 1], [24, -48, 2], [-72, 72, 1], [72, 24, 2], [24, 100, 2], [-100, -24, 1], [48, -104, 2], [-48, 28, 1]];
    for (const [u, v, tier] of spots) {
      const p = b.at(u + rng.range(-3, 3), v + rng.range(-3, 3));
      crate(p.x, p.z, tier, city.y);
      if (rng.chance(0.75)) {
        const q = b.at(u + 4.5, v + 2);
        canister(q.x, q.z, city.y);
        const q2 = b.at(u + 5.4, v + 2.5);
        canister(q2.x, q2.z, city.y);
      }
    }
    const patrols: [string, number, number, EnemyKind[]][] = [
      ["city-north", 72, -72, ["drone", "drone"]],
      ["city-south", -72, 72, ["stalker", "drone"]],
      ["city-gate", -120, 24, ["mech", "drone"]],
    ];
    for (const [id, u, v, units] of patrols) {
      const p = b.at(u, v);
      garrison(id, p.x, p.z, city.y, 24, units);
    }
    const t1 = b.at(10, 31);
    terminal("log-citadel", t1.x, t1.z, city.y, city.yaw + Math.PI);
    const t2 = b.at(-88, 29.6);
    terminal("log-transit", t2.x, t2.z, city.y, city.yaw + Math.PI);
    const r = b.at(-168, 34);
    const ry = ground(r.x, r.z);
    world.npcs.push({ id: "rourke", x: r.x, y: ry, z: r.z, yaw: city.yaw + Math.PI / 2 });
    const cover = new BoxBuilder(world.boxes, r.x, r.z, city.yaw, ry);
    cover.add("concrete", 2.6, -0.4, 0, 0.8, 1.6, 4.5, 0xb9b6ae);
    cover.add("metal", -2.4, -0.3, 3, 1.7, 1.6, 1.7, 0x3f6f6b, true, 0.4);
    const v1 = b.at(-72, 24);
    world.vehicles.push({ id: "rover-city", kind: "rover", x: v1.x, z: v1.z, yaw: city.yaw + Math.PI / 2 });
    const v2 = b.at(72, -24);
    world.vehicles.push({ id: "skiff-city", kind: "skiff", x: v2.x, z: v2.z, yaw: city.yaw });
  }

  // ---- Rainforest ruins --------------------------------------------------
  {
    const { ruins, angles } = sites;
    const y = ground(ruins.x, ruins.z);
    const yaw = -angles.forest;
    const b = new BoxBuilder(world.boxes, ruins.x, ruins.z, yaw, y);
    const moss = [0x8b9378, 0x9b9c86, 0x7a8468];
    // Terraces step down the side that faces the trail so the top is always reachable on foot.
    const pyr = 26;
    const tier = 1.9;
    for (let i = 0; i < 4; i++) {
      const size = 21 - i * 4.4;
      b.add("stone", pyr, -3, 0, size, tier * (i + 1) + 3, size, moss[i % 3]);
    }
    const rise = tier * 4;
    const topY = y + rise;
    const steps = Math.ceil(rise / 0.42);
    for (let i = 0; i < steps; i++) {
      const top = ((i + 1) / steps) * rise;
      const u = pyr - 13.8 + i * ((13.8 - 3.8) / steps);
      b.add("stone", u, -1, 0, 1.1, top + 1, 4.2, 0xa8a792);
    }
    const p = b.at(pyr, 0);
    world.relays.push({ id: "rainforest", name: "Canopy Relay", x: p.x, y: topY, z: p.z, yaw });
    world.lights.push({ x: p.x, y: topY + 4, z: p.z, color: 0xff5a36, intensity: 130, range: 28 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng.range(-0.1, 0.1);
      const r = rng.range(17, 23);
      const u = pyr + Math.cos(a) * r;
      const v = Math.sin(a) * r;
      if (u < 12 && Math.abs(v) < 5) continue;
      const q = b.at(u, v);
      const h = rng.chance(0.5) ? rng.range(5, 7.5) : rng.range(1.2, 3);
      if (touchesRoad(world, q.x, q.z, 1.4)) continue;
      const off = ground(q.x, q.z) - y;
      b.add("stone", u, off - 1, v, 1.5, h + 1, 1.5, rng.pick(moss), true, a);
      if (h > 5) b.add("stone", u, off + h, v, 2.1, 0.6, 2.1, rng.pick(moss), false, a);
    }
    for (let i = 0; i < 9; i++) {
      const u = rng.range(-18, 8);
      const v = rng.range(8, 24) * (rng.chance(0.5) ? 1 : -1);
      const q = b.at(u, v);
      if (touchesRoad(world, q.x, q.z, 3)) continue;
      b.add("stone", u, ground(q.x, q.z) - y - 0.8, v, rng.range(3, 7), rng.range(1.8, 3.2), 1.1, rng.pick(moss), true, rng.range(0, 3));
    }
    garrison("ruins", p.x, p.z, y, 24, ["mech", "stalker", "stalker", "drone"]);
    const m = b.at(-13, 5);
    world.npcs.push({ id: "moss", x: m.x, y: ground(m.x, m.z), z: m.z, yaw: yawToward(ruins.x - m.x, ruins.z - m.z) });
    const t = b.at(pyr - 3, 14);
    terminal("log-canopy", t.x, t.z, ground(t.x, t.z), yaw);
    for (const [u, v, tier] of [[pyr + 14, 4, 2], [pyr, -15, 2], [-4, -12, 1]] as const) {
      const q = b.at(u, v);
      crate(q.x, q.z, tier);
    }
    landmark("ruins", "Drowned Terraces", "rainforest", ruins.x, ruins.z, 80);
    const { lookout } = sites;
    landmark("lookout", "Heron Lookout", "rainforest", lookout.x, lookout.z, 45);
    crate(lookout.x + 6, lookout.z, 2);
    world.vehicles.push({ id: "skiff-lookout", kind: "skiff", x: lookout.x, z: lookout.z, yaw: rng.range(0, 6) });
    terminal("log-lookout", lookout.x - 5, lookout.z + 3, ground(lookout.x - 5, lookout.z + 3), 0.8);
    const trail = world.roads.find((r) => r.id === "forest-trail")!.points;
    const mid = trail[Math.floor(trail.length * 0.5)]!;
    garrison("forest-patrol", mid.x, mid.z, mid.y, 30, ["stalker", "drone"]);
    world.vehicles.push({ id: "rover-forest", kind: "rover", x: trail[4]!.x, z: trail[4]!.z, yaw: 1 });
  }

  // ---- Caves -------------------------------------------------------------
  {
    const [mA, hall, vault, crystal, mB, cache] = world.caveNodes;
    const cs = { sd: 0, floor: 0, ceil: 0 };
    landmark("cave-sea", "Seaward Cut", "caves", mA!.x, mA!.z, 32, mA!.floor);
    landmark("cave-inland", "Inland Adit", "caves", mB!.x, mB!.z, 32, mB!.floor);
    landmark("vault", "Vault Kestrel", "caves", vault!.x, vault!.z, 20, vault!.floor);

    for (const m of world.mouths) {
      const b = new BoxBuilder(world.boxes, m.x, m.z, Math.atan2(m.dx, m.dz), m.floor);
      // Local +v runs into the hill. The steel portal hides the seam where the hillside opens.
      for (const s of [-1, 1]) {
        b.add("concrete", s * 6.4, -1.5, 0.6, 2.4, 9.6, 3.4, 0xa5a39c);
        b.add("dark", s * 5.05, 0, -0.9, 0.4, 7.2, 0.6, 0x33363c, false);
        b.add("glow", s * 4.95, 0.8, -1.05, 0.12, 5.4, 0.12, 0xffffff, false);
        b.add("concrete", s * 9.6, -1.5, -0.6, 4.6, 6.4, 1.6, 0xa5a39c, true, s * 0.35);
      }
      b.add("concrete", 0, 6.7, 0.6, 15.2, 3, 3.6, 0xb9b6ae);
      b.add("hazard", 0, 7, -1.25, 9, 0.9, 0.16, 0xffffff, false);
    }

    const v = new BoxBuilder(world.boxes, vault!.x, vault!.z, rng.range(0, 6), vault!.floor);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = vault!.r - 4.2;
      const p = v.at(Math.cos(a) * r, Math.sin(a) * r);
      const clear = world.caveEdges.every((e) => {
        const n = world.caveNodes[e.a]!;
        const o = world.caveNodes[e.b]!;
        const l = Math.hypot(o.x - n.x, o.z - n.z);
        const t = clamp01(((p.x - n.x) * (o.x - n.x) + (p.z - n.z) * (o.z - n.z)) / (l * l));
        return Math.hypot(p.x - n.x - (o.x - n.x) * t, p.z - n.z - (o.z - n.z) * t) > e.r + 1.6;
      });
      if (!clear) continue;
      v.add("dark", Math.cos(a) * r, -0.3, Math.sin(a) * r, 1.1, 3.4, 2.6, 0x3d4147, true, -a);
      v.add(i % 3 === 0 ? "glow" : "glowCool", Math.cos(a) * (r - 0.57), 0.5, Math.sin(a) * (r - 0.57), 0.05, 2, 0.12, 0xffffff, false, -a);
    }
    v.add("dark", 0, -0.2, 0, 7, 0.6, 7, 0x4a4e54);
    world.relays.push({ id: "caves", name: "Vault Relay", x: vault!.x, y: vault!.floor + 0.4, z: vault!.z, yaw: 0 });
    world.lights.push({ x: vault!.x, y: vault!.floor + 5, z: vault!.z, color: 0xff5a36, intensity: 150, range: 26 });
    garrison("vault", vault!.x, vault!.z, vault!.floor, 13, ["mech", "drone", "drone"]);
    garrison("crystal-hall", crystal!.x, crystal!.z, crystal!.floor, 20, ["stalker", "stalker", "drone"]);

    for (const node of [hall!, vault!, crystal!, cache!]) {
      const n = Math.round(node.r * 1.5);
      for (let i = 0; i < n; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = node.r * rng.range(0.8, 0.99);
        const x = node.x + Math.cos(a) * r;
        const z = node.z + Math.sin(a) * r;
        caveSample(world, x, z, cs);
        if (cs.sd > -0.3 || cs.sd < -4) continue;
        const s = rng.range(0.5, 1.7) * (node === crystal ? 1.5 : 1);
        world.crystals.push({ x, y: cs.floor, z, s, rot: rng.range(0, 6.28), kind: rng.chance(0.7) ? 0 : 1 });
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + rng.next();
        world.lights.push({
          x: node.x + Math.cos(a) * node.r * 0.72,
          y: node.floor + 2.5,
          z: node.z + Math.sin(a) * node.r * 0.72,
          color: node === cache ? 0x9a7bff : i % 2 ? 0x37d6c4 : 0x5aa9ff,
          intensity: 70,
          range: 26,
        });
      }
    }
    for (const e of world.caveEdges) {
      const a = world.caveNodes[e.a]!;
      const b = world.caveNodes[e.b]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 12; s < len; s += 15) {
        const side = rng.chance(0.5) ? 1 : -1;
        const x = a.x + ((b.x - a.x) * s) / len + ((-(b.z - a.z)) / len) * side * (e.r - 0.5);
        const z = a.z + ((b.z - a.z) * s) / len + ((b.x - a.x) / len) * side * (e.r - 0.5);
        caveSample(world, x, z, cs);
        if (cs.sd > -0.2 || cs.sd < -1.4) continue;
        world.crystals.push({ x, y: cs.floor, z, s: rng.range(0.35, 0.8), rot: rng.range(0, 6), kind: 0 });
        world.lights.push({ x: x * 0.9 + (a.x + ((b.x - a.x) * s) / len) * 0.1, y: cs.floor + 1.6, z: z * 0.9 + (a.z + ((b.z - a.z) * s) / len) * 0.1, color: 0x37d6c4, intensity: 38, range: 18 });
      }
    }
    crate(cache!.x + 6, cache!.z, 3, cache!.floor);
    crate(cache!.x - 5, cache!.z + 5, 3, cache!.floor);
    crate(cache!.x, cache!.z - 7, 2, cache!.floor);
    crate(hall!.x + 9, hall!.z + 12, 2, hall!.floor);
    crate(vault!.x + 9, vault!.z - 7, 2, vault!.floor);
    crate(crystal!.x - 17, crystal!.z + 10, 2, crystal!.floor);
    canister(crystal!.x + 10, crystal!.z - 12, crystal!.floor);
    canister(hall!.x - 10, hall!.z + 9, hall!.floor);
    terminal("log-vault", vault!.x + 5, vault!.z + 9, vault!.floor, 0.5);
    terminal("log-adit", hall!.x - 6, hall!.z - 14, hall!.floor, 2.6);

    const m = world.mouths[0]!;
    const wx = m.x - m.dx * 17 - m.dz * 6.5;
    const wz = m.z - m.dz * 17 + m.dx * 6.5;
    world.npcs.push({ id: "wick", x: wx, y: ground(wx, wz), z: wz, yaw: yawToward(-m.dx, -m.dz) });
    crate(wx - m.dz * 2.6, wz + m.dx * 2.6, 1);
    const rx = m.x - m.dx * 34 + m.dz * 7;
    const rz = m.z - m.dz * 34 - m.dx * 7;
    world.vehicles.push({ id: "rover-cave", kind: "rover", x: rx, z: rz, yaw: yawToward(m.dx, m.dz) });
  }

  // ---- Volcano nexus -----------------------------------------------------
  {
    const y = sites.topY;
    const b = new BoxBuilder(world.boxes, volcano.x, volcano.z, 0, y);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      if (touchesRoad(world, volcano.x + Math.cos(a) * 19, volcano.z + Math.sin(a) * 19, 2)) continue;
      b.add("dark", Math.cos(a) * 19, -2, Math.sin(a) * 19, 2.6, 12, 1.5, 0x3d4147, true, -a);
      b.add("glow", Math.cos(a) * 18.2, 0.5, Math.sin(a) * 18.2, 0.1, 8, 0.24, 0xffffff, false, -a);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      if (touchesRoad(world, volcano.x + Math.cos(a) * 12, volcano.z + Math.sin(a) * 12, 2.5)) continue;
      b.add("concrete", Math.cos(a) * 12, -0.2, Math.sin(a) * 12, 0.9, 1.4, 3.6, 0x8f8f8b, true, -a);
    }
    b.add("dark", 0, -0.2, 0, 9, 0.6, 9, 0x4a4e54);
    world.relays.push({ id: "nexus", name: "Geothermal Nexus", x: volcano.x, y: y + 0.4, z: volcano.z, yaw: 0 });
    world.lights.push({ x: volcano.x, y: y + 8, z: volcano.z, color: 0xff4b2b, intensity: 300, range: 46 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      world.lights.push({ x: volcano.x + Math.cos(a) * 52, y: LAVA_LEVEL + 5, z: volcano.z + Math.sin(a) * 52, color: 0xff6a24, intensity: 520, range: 70 });
    }
    garrison("nexus", volcano.x, volcano.z, y, 17, ["mech", "mech", "drone", "drone", "stalker"]);
    landmark("nexus", "AEGIS Nexus", "volcano", volcano.x, volcano.z, 60, y);
    const road = world.roads.find((r) => r.id === "volcano-road")!.points;
    const place = (f: number) => {
      const i = Math.floor(road.length * f);
      const p = road[i]!;
      const q = road[i + 1]!;
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      return { p, dx: (q.x - p.x) / l, dz: (q.z - p.z) / l };
    };
    for (const [i, f] of [0.3, 0.55, 0.8].entries()) {
      const { p, dx, dz } = place(f);
      garrison(`slope-${i}`, p.x, p.z, p.y, 16, i === 1 ? ["mech", "drone"] : ["drone", "stalker"]);
      crate(p.x - dz * 5.5, p.z + dx * 5.5, 2);
      canister(p.x + dz * 5.2, p.z - dx * 5.2);
    }
    const s = place(0.09);
    const sx = s.p.x - s.dz * 7;
    const sz = s.p.z + s.dx * 7;
    world.npcs.push({ id: "sable", x: sx, y: ground(sx, sz), z: sz, yaw: yawToward(s.dz, -s.dx) });
    terminal("log-ash", sx + s.dx * 5, sz + s.dz * 5, ground(sx + s.dx * 5, sz + s.dz * 5), 1);
    world.vehicles.push({ id: "rover-volcano", kind: "rover", x: s.p.x + s.dx * 14, z: s.p.z + s.dz * 14, yaw: yawToward(s.dx, s.dz) });
    landmark("slag-gate", "Slag Gate", "volcano", s.p.x, s.p.z, 40);
  }

  // ---- Checkpoints on the ring road --------------------------------------
  {
    const ring = world.roads[0]!.points;
    const { angles } = sites;
    const gaps = [(angles.city + angles.camp) / 2, (angles.camp + angles.caves) / 2, angles.caves + 1.05, angles.city - 1.15];
    gaps.forEach((a, i) => {
      const k = ((Math.round((a / (Math.PI * 2)) * 480) % 480) + 480) % 480;
      const p = ring[k]!;
      const q = ring[(k + 1) % 480]!;
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      const b = new BoxBuilder(world.boxes, p.x, p.z, yaw, p.y);
      // Local v follows the road; the gate leaves a chicane wide enough for the rover.
      b.add("concrete", -3.4, -0.3, -9, 4.4, 1.3, 0.8, 0xb9b6ae);
      b.add("concrete", 3.4, -0.3, 9, 4.4, 1.3, 0.8, 0xb9b6ae);
      for (const s of [-1, 1]) {
        b.add("concrete", s * 7, -1.5, 0, 1.6, 9, 1.6, 0xa5a39c);
        b.add("glow", s * 6.1, 0.4, 0, 0.1, 6, 0.2, 0xffffff, false);
      }
      b.add("dark", 0, 7.2, 0, 15.6, 1.1, 1.2, 0x3a3e44, false);
      b.add("hazard", 0, 7.4, -0.68, 7, 0.7, 0.12, 0xffffff, false);
      const g = b.at(12, 3);
      const off = ground(g.x, g.z) - p.y;
      b.add("concrete", 12, off - 2, 3, 6.4, 5, 5.2, 0x9b9993);
      b.add("dark", 12, off + 3, 3, 7, 0.5, 5.8, 0x3d4147, false);
      const u1 = b.at(9.5, -5);
      crate(u1.x, u1.z, i % 2 ? 2 : 1);
      const u2 = b.at(-9, 4);
      canister(u2.x, u2.z);
      const u3 = b.at(-9.8, 4.7);
      canister(u3.x, u3.z);
      const lp = b.at(0, 0);
      world.lights.push({ x: lp.x, y: p.y + 6.4, z: lp.z, color: 0xff7a55, intensity: 90, range: 24 });
      garrison(`checkpoint-${i}`, p.x, p.z, p.y, 20, i % 2 ? ["mech", "drone"] : ["drone", "drone", "stalker"]);
      landmark(`checkpoint-${i}`, `Checkpoint ${["Alder", "Brine", "Cinder", "Dune"][i]}`, i === 2 ? "volcano" : "coast", p.x, p.z, 38);
      if (i === 0 || i === 3) terminal(`log-gate-${i}`, b.at(8.6, 7).x, b.at(8.6, 7).z, ground(b.at(8.6, 7).x, b.at(8.6, 7).z), yaw);
      if (i === 2) world.vehicles.push({ id: "skiff-ring", kind: "skiff", x: p.x + ((q.x - p.x) / l) * 22, z: p.z + ((q.z - p.z) / l) * 22, yaw });
    });
  }

  scatter(world, rng, sites);
}

function scatter(world: World, rng: SeededRng, sites: Sites): void {
  const { height, splatA, splatB, forest, volcano, highland } = world;
  const keepClear = [
    { x: sites.camp.x, z: sites.camp.z, r: 32 },
    { x: sites.lookout.x, z: sites.lookout.z, r: 12 },
    ...world.npcs.map((n) => ({ x: n.x, z: n.z, r: 6 })),
    ...world.vehicles.map((v) => ({ x: v.x, z: v.z, r: 7 })),
    ...world.crates.map((c) => ({ x: c.x, z: c.z, r: 3 })),
    ...world.terminals.map((t) => ({ x: t.x, z: t.z, r: 3 })),
    ...world.mouths.map((m) => ({ x: m.x - m.dx * 6, z: m.z - m.dz * 6, r: 24 })),
    ...world.garrisons.filter((g) => g.id.startsWith("checkpoint")).map((g) => ({ x: g.x, z: g.z, r: 20 })),
  ];
  const blocked = (x: number, z: number) => keepClear.some((k) => Math.abs(x - k.x) < k.r && Math.hypot(x - k.x, z - k.z) < k.r);
  const ruinX = sites.ruins.x + Math.cos(sites.angles.forest) * 26;
  const ruinZ = sites.ruins.z + Math.sin(sites.angles.forest) * 26;

  const spacing = 7.2;
  const n = Math.floor((HALF * 2) / spacing);
  const salt = rng.int(1, 1 << 30);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -HALF + (i + 0.15 + 0.7 * hash2(i, j, salt)) * spacing;
      const z = -HALF + (j + 0.15 + 0.7 * hash2(i, j, salt + 1)) * spacing;
      const k = Math.round((z + HALF) / CELL) * GRID + Math.round((x + HALF) / CELL);
      const h = height[k];
      if (h === undefined || h < 2.4) continue;
      const roll = hash2(i, j, salt + 2);
      const pick = hash2(i, j, salt + 3);
      const size = hash2(i, j, salt + 4);
      const rot = hash2(i, j, salt + 5) * Math.PI * 2;
      const jungle = splatA[k * 4]! / 255;
      const sand = splatA[k * 4 + 1]! / 255;
      const rock = splatA[k * 4 + 2]! / 255;
      const conc = splatA[k * 4 + 3]! / 255;
      const lava = splatB[k * 4]! / 255;
      const ash = splatB[k * 4 + 1]! / 255;
      if (conc > 0.3 || lava > 0.1) continue;
      const fd = Math.hypot(x - forest.x, z - forest.z);
      const fw = 1 - smoothstep(210, 335, fd);
      const rd = roadDistance(world, x, z);

      if (sand > 0.35 && h > 2.8 && h < 6.6) {
        if (roll < 0.2 && rd > 3 && !blocked(x, z)) world.trees.push({ x, y: h - 0.2, z, s: 0.8 + size * 0.55, rot, kind: 2 });
        else if (roll > 0.965 && !blocked(x, z)) world.rocks.push({ x, y: h - 0.3, z, s: 0.5 + size * 1.6, rot, kind: 1 });
        continue;
      }
      const density = jungle * (0.075 + 0.8 * fw) * (1 - rock * 0.8);
      if (roll < density && rd > 2.2 + size * 1.5) {
        const nr = terrainNormal(height, x, z);
        if (nr.y < 0.72 || blocked(x, z) || Math.hypot(x - ruinX, z - ruinZ) < 24) continue;
        const kind = fw > 0.25 ? (pick < 0.3 ? 0 : pick < 0.72 ? 1 : pick < 0.82 ? 2 : 3) : pick < 0.12 ? 0 : pick < 0.5 ? 1 : 3;
        world.trees.push({ x, y: h - 0.35, z, s: 0.75 + size * 0.5, rot, kind });
        continue;
      }
      const inHigh = Math.hypot(x - highland.x, z - highland.z) < 170;
      const vr = Math.hypot(x - volcano.x, z - volcano.z);
      const rocky = 0.006 + ash * 0.055 + rock * 0.05 + (inHigh ? 0.05 : 0);
      if (roll > 1 - rocky && rd > 1.5 && vr > 100 && !blocked(x, z)) {
        world.rocks.push({ x, y: h - 0.35 - size * 0.3, z, s: 0.6 + size * size * (ash > 0.4 || inHigh ? 3.6 : 2), rot, kind: ash > 0.4 ? 0 : 1 });
      } else if (ash > 0.5 && roll < 0.022 && vr > 230 && rd > 3) {
        world.trees.push({ x, y: h - 0.3, z, s: 0.8 + size * 0.5, rot, kind: 4 });
      }
    }
  }
}

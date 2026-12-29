import { clamp01 } from "@demos/core";
import { BoxBuilder } from "../citygen.ts";
import { caveSample } from "../sample.ts";
import { type Placer, yawToward } from "./placer.ts";

/** The tunnel system: portals, the vault, crystals and light. */
export function caves({ world, rng, ground, crate, canister, garrison, terminal, landmark }: Placer): void {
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
    // Tall AI server monoliths with dual status light strips and top conduit bridges.
    v.add("dark", Math.cos(a) * r, -0.3, Math.sin(a) * r, 1.25, 4.8, 2.7, 0x343940, true, -a);
    v.add("metal", Math.cos(a) * (r + 0.1), 4.5, Math.sin(a) * (r + 0.1), 1.4, 0.5, 2.9, 0x6f777c, false, -a);
    v.add(i % 3 === 0 ? "glow" : "glowCool", Math.cos(a) * (r - 0.65), 0.5, Math.sin(a) * (r - 0.65), 0.06, 3.5, 0.14, 0xffffff, false, -a);
    v.add(i % 2 === 0 ? "glowCool" : "glow", Math.cos(a) * (r - 0.65), 1.1, Math.sin(a) * (r - 0.65) + 0.55, 0.05, 2.2, 0.08, 0xffffff, false, -a);
  }
  // Overhead industrial catwalk ring & ceiling power conduits high above Vault Kestrel (y = 5.4m, non-blocking).
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = vault!.r - 6.8;
    v.add("metal", Math.cos(a) * r, 5.4, Math.sin(a) * r, 2.2, 0.28, 7.2, 0x636b70, false, -a);
    v.add("dark", Math.cos(a) * (r - 0.95), 5.68, Math.sin(a) * (r - 0.95), 0.1, 0.95, 7.2, 0x2c3035, false, -a);
    v.add("glowCool", Math.cos(a) * (r - 1.05), 5.36, Math.sin(a) * (r - 1.05), 0.08, 0.1, 6.8, 0xffffff, false, -a);
  }
  v.add("dark", 0, -0.2, 0, 7, 0.6, 7, 0x4a4e54);
  world.relays.push({ id: "caves", x: vault!.x, y: vault!.floor + 0.4, z: vault!.z, yaw: 0 });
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
    for (let s = 8; s < len; s += 8) {
      for (const side of [-1, 1]) {
        const x = a.x + ((b.x - a.x) * s) / len + ((-(b.z - a.z)) / len) * side * (e.r - 0.55);
        const z = a.z + ((b.z - a.z) * s) / len + ((b.x - a.x) / len) * side * (e.r - 0.55);
        caveSample(world, x, z, cs);
        if (cs.sd > -0.2 || cs.sd < -1.5) continue;
        world.crystals.push({ x, y: cs.floor, z, s: rng.range(0.45, 0.95), rot: rng.range(0, 6), kind: rng.chance(0.68) ? 0 : 1 });
        if ((Math.round(s) + side) % 2 === 0) {
          world.lights.push({ x: x * 0.9 + (a.x + ((b.x - a.x) * s) / len) * 0.1, y: cs.floor + 1.8, z: z * 0.9 + (a.z + ((b.z - a.z) * s) / len) * 0.1, color: rng.chance(0.35) ? 0x9a7bff : 0x37d6c4, intensity: 46, range: 20 });
        }
      }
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

  // Extra bioluminescent crystal clusters on a forked RNG so core spawns & paths stay invariant.
  const cx = rng.fork("cave-crystals");
  for (const node of [hall!, vault!, crystal!, cache!]) {
    const extraN = Math.round(node.r * 1.4);
    for (let i = 0; i < extraN; i++) {
      const a = cx.range(0, Math.PI * 2);
      const r = node.r * cx.range(0.84, 0.99);
      const x = node.x + Math.cos(a) * r;
      const z = node.z + Math.sin(a) * r;
      caveSample(world, x, z, cs);
      if (cs.sd > -0.25 || cs.sd < -3.2) continue;
      const s = cx.range(0.42, 1.55) * (node === crystal ? 1.45 : 0.95);
      world.crystals.push({ x, y: cs.floor, z, s, rot: cx.range(0, 6.28), kind: cx.chance(0.62) ? 0 : 1 });
    }
  }
}

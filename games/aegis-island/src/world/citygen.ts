import type { SeededRng } from "@demos/core";
import { touchesRoad } from "./sample.ts";
import type { Box, BoxMaterial, World } from "./types.ts";

const BLOCK = 48;

/** Local-to-world transform for a yawed site. Yaw matches THREE's rotation.y. */
export function siteFrame(x: number, z: number, yaw: number) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return (u: number, v: number) => ({ x: x + u * c + v * s, z: z - u * s + v * c });
}

export class BoxBuilder {
  private readonly frame: (u: number, v: number) => { x: number; z: number };
  private readonly out: Box[];
  private readonly yaw: number;
  private readonly baseY: number;

  constructor(out: Box[], x: number, z: number, yaw: number, baseY: number) {
    this.out = out;
    this.yaw = yaw;
    this.baseY = baseY;
    this.frame = siteFrame(x, z, yaw);
  }

  add(mat: BoxMaterial, u: number, y: number, v: number, w: number, h: number, d: number, tint = 0xffffff, solid = true, yaw = 0): Box {
    const p = this.frame(u, v);
    const box: Box = { x: p.x, y: this.baseY + y, z: p.z, w, h, d, yaw: this.yaw + yaw, mat, tint, solid };
    this.out.push(box);
    return box;
  }

  at(u: number, v: number) {
    return this.frame(u, v);
  }
}

const CONCRETE = [0xb9b6ae, 0xa5a39c, 0x8f8f8b, 0xc4beb1];
const DARK = [0x4a4e54, 0x3d4147, 0x565a5f];

function setbackTower(b: BoxBuilder, u: number, v: number, size: number, height: number, rng: SeededRng): void {
  const tint = rng.pick(CONCRETE);
  const dark = rng.pick(DARK);
  let y = 0;
  let w = size;
  let d = size * rng.range(0.78, 1);
  b.add("dark", u, -2, v, w + 2.4, 3.2, d + 2.4, dark);
  const tiers = rng.int(2, 4);
  for (let t = 0; t < tiers; t++) {
    const h = (height - y) * (t === tiers - 1 ? 1 : rng.range(0.42, 0.6));
    b.add("facade", u, y, v, w - 0.9, h, d - 0.9, tint);
    b.add("concrete", u, y + h - 1.2, v, w + 0.6, 1.6, d + 0.6, tint, false);
    const fins = Math.max(2, Math.round(w / 4.6));
    for (let i = 0; i <= fins; i++) {
      const fu = u - w / 2 + (w * i) / fins;
      b.add("concrete", fu, y, v - d / 2, 0.75, h, 1.1, tint, false);
      b.add("concrete", fu, y, v + d / 2, 0.75, h, 1.1, tint, false);
    }
    b.add("concrete", u - w / 2, y, v, 1.1, h, 1.4, tint, false);
    b.add("concrete", u + w / 2, y, v, 1.1, h, 1.4, tint, false);
    y += h;
    w *= rng.range(0.6, 0.82);
    d *= rng.range(0.6, 0.82);
  }
  roof(b, u, y, v, w * 1.2, rng, dark);
}

function slab(b: BoxBuilder, u: number, v: number, size: number, height: number, rng: SeededRng): void {
  const tint = rng.pick(CONCRETE);
  const dark = rng.pick(DARK);
  const long = size;
  const thin = size * 0.42;
  b.add("concrete", u, -2, v, long + 3, 6.5, thin + 7, tint);
  b.add("facade", u, 4.5, v, long, height - 4.5, thin, tint);
  for (const s of [-1, 1]) {
    b.add("concrete", u + s * (long / 2 - 0.4), 0, v, 4.4, height + 5, thin + 3, tint);
    b.add("dark", u + s * (long / 2 - 0.4), height * 0.2, v + thin / 2 + 1.55, 1.2, height * 0.7, 0.3, dark, false);
  }
  const bands = Math.floor(height / 11);
  for (let i = 1; i <= bands; i++) b.add("concrete", u, 4.5 + i * 10, v, long - 2, 1, thin + 1.8, tint, false);
  roof(b, u, height, v, thin, rng, dark);
}

function cantilever(b: BoxBuilder, u: number, v: number, size: number, height: number, rng: SeededRng): void {
  const tint = rng.pick(CONCRETE);
  const dark = rng.pick(DARK);
  const core = size * 0.5;
  const split = Math.max(9, height * rng.range(0.28, 0.42));
  b.add("dark", u, -2, v, core, split + 2, core, dark);
  for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    b.add("concrete", u + su * size * 0.4, -2, v + sv * size * 0.4, 2.2, split + 2, 2.2, tint);
  }
  b.add("concrete", u, split, v, size + 1.6, 2.2, size + 1.6, tint);
  b.add("facade", u, split + 2.2, v, size, height - split - 4, size, tint);
  b.add("concrete", u, height - 1.8, v, size + 1.6, 2.4, size + 1.6, tint);
  b.add("glow", u, split - 0.16, v, size * 0.86, 0.16, 0.5, 0xffffff, false);
  roof(b, u, height + 0.6, v, size * 0.6, rng, dark);
}

function plant(b: BoxBuilder, u: number, v: number, size: number, rng: SeededRng): void {
  const tint = rng.pick(CONCRETE);
  const dark = rng.pick(DARK);
  const h = rng.range(7, 12);
  b.add("concrete", u, -2, v, size, h + 2, size * 0.7, tint);
  b.add("dark", u, h, v, size * 0.86, 1.2, size * 0.56, dark, false);
  for (let i = 0; i < 3; i++) {
    const su = u - size * 0.3 + i * size * 0.3;
    b.add("metal", su, h + 1, v, 3.2, rng.range(6, 13), 3.2, 0x9aa3a8, false);
    b.add("dark", su, h + 0.8, v, 4, 1, 4, dark, false);
  }
  for (let i = 0; i < 4; i++) b.add("metal", u - size * 0.42 + i * size * 0.28, 1.2 + i * 0.5, v + size * 0.36, size * 0.26, 0.5, 0.5, 0x8c7a66, false);
  b.add("hazard", u, 0, v + size * 0.36, 5.5, 4.2, 0.4, 0xffffff, false);
}

function roof(b: BoxBuilder, u: number, y: number, v: number, w: number, rng: SeededRng, dark: number): void {
  b.add("dark", u, y, v, w * 0.55, 2.6, w * 0.4, dark, false);
  for (let i = 0; i < 3; i++) b.add("metal", u + rng.range(-0.35, 0.35) * w, y, v + rng.range(-0.35, 0.35) * w, 1.5, rng.range(1, 2), 1.5, 0x8d9498, false);
  if (rng.chance(0.55)) {
    const mast = rng.range(7, 17);
    b.add("dark", u + w * 0.2, y, v - w * 0.1, 0.35, mast, 0.35, dark, false);
    b.add("glow", u + w * 0.2, y + mast, v - w * 0.1, 0.5, 0.5, 0.5, 0xffffff, false);
  }
}

export function buildCity(world: World, rng: SeededRng): void {
  const { city } = world;
  const b = new BoxBuilder(world.boxes, city.x, city.z, city.yaw, city.y);
  const reach = city.radius - 22;
  // The ring road clips the outer blocks on some seeds, so nothing solid goes up beside it.
  const nearRoad = (u: number, v: number, within: number) => {
    const p = b.at(u, v);
    return touchesRoad(world, p.x, p.z, within);
  };

  // The citadel: a split monolith the rest of the skyline defers to.
  for (const s of [-1, 1]) {
    b.add("dark", s * 8.5, -2, 0, 11, 112, 22, 0x3a3e44);
    b.add("facade", s * 8.5, 8, 0, 11.6, 84, 17, 0x8f8f8b, false);
    b.add("concrete", s * 14.6, -2, 0, 2.6, 74, 25, 0x8f8f8b);
    b.add("concrete", s * 17.6, -2, 0, 3.4, 40, 18, 0xa5a39c);
  }
  b.add("glow", 0, 3, 0, 2.2, 116, 3.4, 0xffffff, false);
  b.add("dark", 0, -2, 0, 6.2, 10, 16, 0x3a3e44);
  b.add("dark", 0, 104, 0, 30, 5, 26, 0x33363c, false);
  b.add("concrete", 0, 96, 0, 24, 2, 23.5, 0x8f8f8b, false);

  // Passive footprint tracker so elevated skybridges plug strictly into two real tall towers.
  const towers = new Map<string, { u: number; v: number; hw: number; hd: number; minY: number; maxY: number }>();
  towers.set("0,0", { u: 0, v: 0, hw: 14, hd: 11, minY: 14, maxY: 96 });

  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const u = i * BLOCK;
      const v = j * BLOCK;
      if (Math.hypot(u, v) > reach) continue;
      if (i === 0 && j === 0) continue;
      b.add("concrete", u, -3, v, 35.4, 3.22, 35.4, 0x9b9993);
      if (i === 0 && j === 1) {
        relayPlaza(world, b, u, v);
        continue;
      }
      if (nearRoad(u, v, 20)) continue;
      const closeness = 1 - Math.hypot(u, v) / reach;
      const height = 14 + closeness * 46 + rng.range(0, 22);
      const style = rng.next();
      if (style < 0.3) {
        const size = rng.range(22, 28);
        setbackTower(b, u, v, size, height + 8, rng);
        towers.set(`${i},${j}`, { u, v, hw: size * 0.34, hd: size * 0.3, minY: 15, maxY: height - 2 });
      } else if (style < 0.55) {
        slab(b, u, v - 9, 28, height, rng);
        if (rng.chance(0.6)) plant(b, u, v + 9.5, 15, rng);
      } else if (style < 0.78) {
        const size = rng.range(20, 25);
        cantilever(b, u, v, size, height, rng);
        towers.set(`${i},${j}`, { u, v, hw: size * 0.48, hd: size * 0.48, minY: Math.max(15, height * 0.45 + 3), maxY: height - 5 });
      } else {
        for (const [su, sv] of [[-8.5, -8.5], [8.5, -8.5], [-8.5, 8.5], [8.5, 8.5]] as const) {
          if (rng.chance(0.3)) plant(b, u + su, v + sv, 14, rng);
          else setbackTower(b, u + su, v + sv, 13, height * rng.range(0.35, 0.8), rng);
        }
      }
    }
  }

  // Street furniture: lamps, conduits, barriers and crates that work as cover.
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const u = (i + 0.5) * BLOCK;
      const v = (j + 0.5) * BLOCK;
      if (Math.hypot(u, v) > reach) continue;
      lamp(world, b, u - 7.4, v - 7.4);
      if ((i + j) % 2 === 0) lamp(world, b, u + 7.4, v + 7.4);
      const n = rng.int(2, 4);
      for (let c = 0; c < n; c++) {
        const along = rng.range(-15, 15);
        const off = rng.range(-3.8, 3.8);
        const flip = rng.chance(0.5);
        const cu = flip ? u + off : u + along;
        const cv = flip ? v + along : v + off;
        if (nearRoad(cu, cv, 3)) continue;
        if (rng.chance(0.55)) {
          const yaw = (flip ? 0 : Math.PI / 2) + rng.range(-0.25, 0.25);
          b.add("concrete", cu, -0.1, cv, 3.2, 0.45, 0.9, 0xb9b6ae, true, yaw);
          b.add("concrete", cu, 0.35, cv, 3.2, 0.75, 0.42, 0xb9b6ae, true, yaw);
        } else if (rng.chance(0.6)) {
          const yaw = rng.range(0, 3);
          b.add("metal", cu, -0.05, cv, 1.7, 1.5, 1.7, 0x6f7a78, true, yaw);
          if (rng.chance(0.5)) b.add("metal", cu, 1.45, cv, 1.3, 1.1, 1.3, 0x8c7a66, true, yaw + 0.3);
        } else {
          wreck(b, cu, cv, rng.range(0, 6.2));
        }
      }
    }
  }
  for (let j = -3; j <= 3; j++) {
    const v = j * BLOCK + 17.4;
    if (Math.abs(v) > reach - 20) continue;
    const len = Math.sqrt(reach * reach - v * v) * 2 - 30;
    b.add("dark", 0, 0.2, v + 0.55, len, 0.3, 0.7, 0x3a3e44, false);
    b.add("glow", 0, 0.5, v + 0.55, len, 0.07, 0.16, 0xffffff, false);
  }

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const gu = Math.round((Math.cos(a) * 118) / BLOCK - 0.5) * BLOCK + 24;
    const gv = Math.round((Math.sin(a) * 118) / BLOCK - 0.5) * BLOCK + 24;
    const p = b.at(gu + 9.5, gv - 9.5);
    world.pylons.push({ x: p.x, y: city.y, z: p.z, h: 19 });
  }

  // AAA architectural accents on an isolated RNG fork so core layout & spawns stay invariant:
  // elevated skybridges, Citadel structural ribs, rooftop comms arrays & holographic skyline signage.
  const ex = rng.fork("city-aaa");
  // Citadel structural exterior ribs & crowning antenna array.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      b.add("dark", s * 14.8, 12 + k * 19, -9 + k * 4.5, 3.2, 1.4, 2.2, 0x33363c, false);
    }
    b.add("glow", s * 14.8, 10, -12.6, 0.28, 62, 0.28, 0xffffff, false);
    b.add("glow", s * 14.8, 10, 12.6, 0.28, 62, 0.28, 0xffffff, false);
    b.add("metal", s * 8.5, 109, 0, 2.6, 18, 2.6, 0x8b9396, false);
    b.add("glow", s * 8.5, 127, 0, 0.65, 1.2, 0.65, 0xffffff, false);
  }
  b.add("metal", 0, 109, 0, 16, 1.2, 16, 0x5c646a, false);

  // Elevated skybridges strictly anchored facade-to-facade between adjacent full-height towers.
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const a = towers.get(`${i},${j}`);
      if (!a) continue;
      const right = towers.get(`${i + 1},${j}`);
      if (right && ex.chance(0.68)) {
        const lo = Math.max(a.minY, right.minY);
        const hi = Math.min(a.maxY, right.maxY) - 6;
        if (hi > lo + 2) {
          const y = ex.range(lo, hi);
          const x0 = a.u + a.hw - 1.5;
          const x1 = right.u - right.hw + 1.5;
          const span = x1 - x0;
          const bu = (x0 + x1) * 0.5;
          const bv = a.v + ex.range(-2.5, 2.5);
          b.add("dark", bu, y, bv, span, 1.0, 4.2, 0x363a40, false);
          b.add("facade", bu, y + 1.0, bv, span - 0.8, 3.0, 3.6, 0x9aa3a8, false);
          b.add("dark", bu, y + 4.0, bv, span, 0.65, 4.4, 0x2f3338, false);
          b.add(ex.chance(0.6) ? "glow" : "glowCool", bu, y - 0.12, bv, span - 2.4, 0.16, 0.35, 0xffffff, false);
        }
      }
      const next = towers.get(`${i},${j + 1}`);
      if (next && ex.chance(0.68)) {
        const lo = Math.max(a.minY, next.minY);
        const hi = Math.min(a.maxY, next.maxY) - 6;
        if (hi > lo + 2) {
          const y = ex.range(lo, hi);
          const z0 = a.v + a.hd - 1.5;
          const z1 = next.v - next.hd + 1.5;
          const span = z1 - z0;
          const bu = a.u + ex.range(-2.5, 2.5);
          const bv = (z0 + z1) * 0.5;
          b.add("dark", bu, y, bv, 4.2, 1.0, span, 0x363a40, false);
          b.add("facade", bu, y + 1.0, bv, 3.6, 3.0, span - 0.8, 0x9aa3a8, false);
          b.add("dark", bu, y + 4.0, bv, 4.4, 0.65, span, 0x2f3338, false);
          b.add(ex.chance(0.55) ? "glow" : "glowCool", bu, y - 0.12, bv, 0.35, 0.16, span - 2.4, 0xffffff, false);
        }
      }
    }
  }
}

function lamp(world: World, b: BoxBuilder, u: number, v: number): void {
  b.add("dark", u, 0, v, 0.22, 6.4, 0.22, 0x33363c);
  b.add("dark", u + 0.8, 6.3, v, 2, 0.14, 0.34, 0x33363c, false);
  b.add("glowWarm", u + 1.2, 6.24, v, 1.1, 0.07, 0.24, 0xffffff, false);
  const p = b.at(u + 1.2, v);
  world.lights.push({ x: p.x, y: world.city.y + 5.9, z: p.z, color: 0xffd2a0, intensity: 60, range: 22 });
}

function wreck(b: BoxBuilder, u: number, v: number, yaw: number): void {
  b.add("metal", u, 0.35, v, 2, 0.75, 4.4, 0x66625b, true, yaw);
  b.add("dark", u, 1.05, v, 1.7, 0.6, 2.2, 0x26282b, true, yaw);
  b.add("dark", u, 0, v, 2.1, 0.5, 3.2, 0x1c1d1f, false, yaw);
}

function relayPlaza(world: World, b: BoxBuilder, u: number, v: number): void {
  b.add("dark", u, 0.2, v, 16, 0.4, 16, 0x4a4e54);
  b.add("dark", u, 0.6, v, 10, 0.4, 10, 0x3d4147);
  for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    b.add("concrete", u + su * 11, 0, v + sv * 11, 2, 7, 2, 0xa5a39c);
    b.add("glow", u + su * 11, 7, v + sv * 11, 1.2, 0.3, 1.2, 0xffffff, false);
    b.add("concrete", u + su * 13.5, 0, v + sv * 3, 1, 1.15, 5, 0xb9b6ae);
  }
  const p = b.at(u, v);
  world.relays.push({ id: "city", x: p.x, y: world.city.y + 1, z: p.z, yaw: world.city.yaw });
  world.lights.push({ x: p.x, y: world.city.y + 6, z: p.z, color: 0xff5a36, intensity: 160, range: 30 });
}

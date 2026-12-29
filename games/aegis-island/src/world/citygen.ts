import type { SeededRng } from "@demos/core";
import { touchesRoad } from "./sample.ts";
import type {
  Box,
  BoxMaterial,
  CityBuildingMeta,
  CityCrowdSpawn,
  CityData,
  CityFire,
  CityFlag,
  CityGullFlock,
  CityNeonSign,
  CityShop,
  CityStall,
  CitySteamVent,
  CityWire,
  CrowdRole,
  RoofKind,
  ShopKind,
  StallGoods,
  WallMat,
  World,
} from "./types.ts";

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
  const lv = rng.fork("living-city");
  const buildings: CityBuildingMeta[] = [];
  const alleys: CityData["alleys"] = [];
  const shops: CityShop[] = [];
  const stalls: CityStall[] = [];
  const fires: CityFire[] = [];
  const wires: CityWire[] = [];
  const steamVents: CitySteamVent[] = [];
  const flags: CityFlag[] = [];
  const neonSigns: CityNeonSign[] = [];
  const gulls: CityGullFlock[] = [];
  const crowd: CityCrowdSpawn[] = [];
  const wallMats: WallMat[] = ["plaster", "brick", "concrete", "painted_wood", "corrugated"];
  const wallTints: Record<WallMat, number[]> = {
    plaster: [0xdcccb2, 0xcab094, 0xd8c2a6, 0xbfa892, 0xcfd1c5],
    brick: [0x9f5d47, 0x8b4c3b, 0xa86c52, 0x7a4b3f],
    concrete: [0xb9b6ae, 0xa5a39c, 0x9b968c, 0xc4beb1],
    painted_wood: [0x5e8a88, 0x8f5b48, 0x5c758a, 0xa89259, 0x6f8064],
    corrugated: [0x7e8a92, 0x8e6b58, 0x697c78, 0x918472],
  };
  const registerBuilding = (u: number, v: number, w: number, h: number, d: number, yaw = 0, roofHint?: RoofKind, wallHint?: WallMat) => {
    const p = b.at(u, v);
    const wall = wallHint ?? lv.pick(wallMats);
    const roof: RoofKind = roofHint ?? (h < 22 ? (lv.chance(0.58) ? "gable" : "shed") : lv.chance(0.5) ? "parapet" : "stepped");
    buildings.push({
      x: p.x,
      y: city.y,
      z: p.z,
      w,
      h,
      d,
      yaw: city.yaw + yaw,
      roof,
      wall,
      tint: lv.pick(wallTints[wall]),
      balconies: h >= 10 ? lv.int(1, Math.min(4, Math.floor(h / 5))) : 0,
      hasStairs: h >= 11 && h <= 38 && lv.chance(0.45),
      hasWaterTank: h >= 12 && lv.chance(0.55),
      hasChimney: lv.chance(0.5),
      hasAntenna: lv.chance(0.65),
      damage: lv.range(0, 0.85),
      shutters: lv.int(2, 6),
    });
  };
  // Track market square block (-1, 1) opened up into a bustling cobble plaza!
  const marketU = -BLOCK;
  const marketV = BLOCK;
  const marketP = b.at(marketU, marketV);

  const alleyBlocks = new Set(["1,1", "-1,0", "0,-1", "-2,1", "1,0", "-1,2", "0,2"]);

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
      if (i === -1 && j === 1) {
        // Open Market Square plinth: low stone perimeter bollards & clear sightlines from Relay Plaza.
        for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          b.add("stone", u + su * 15.8, 0, v + sv * 15.8, 2.2, 0.95, 2.2, 0x8f8a7e);
          b.add("dark", u + su * 15.8, 0.95, v + sv * 15.8, 0.25, 4.4, 0.25, 0x33363c, false);
        }
        continue;
      }
      if (nearRoad(u, v, 20)) continue;
      if (alleyBlocks.has(`${i},${j}`)) {
        // Split block into two low/mid-rise shophouses flanking a walkable 4.6m pedestrian alley!
        const splitX = lv.chance(0.5);
        const h1 = lv.range(10, 21);
        const h2 = lv.range(9, 19);
        if (splitX) {
          b.add("facade", u - 8.8, 0, v, 13.0, h1, 29.0, lv.pick(CONCRETE));
          b.add("facade", u + 8.8, 0, v, 13.0, h2, 29.0, lv.pick(CONCRETE));
          registerBuilding(u - 8.8, v, 13.0, h1, 29.0, 0, "gable");
          registerBuilding(u + 8.8, v, 13.0, h2, 29.0, 0, "parapet");
          const ap = b.at(u, v);
          alleys.push({ x: ap.x, y: city.y, z: ap.z, yaw: city.yaw, len: 30, width: 4.6 });
          wires.push({
            ax: b.at(u - 2.3, v - 9).x, ay: city.y + Math.min(h1, h2) - 2.2, az: b.at(u - 2.3, v - 9).z,
            bx: b.at(u + 2.3, v - 9).x, by: city.y + Math.min(h1, h2) - 2.2, bz: b.at(u + 2.3, v - 9).z,
            sag: 0.9, laundry: true, stringBulbs: true,
          });
          wires.push({
            ax: b.at(u - 2.3, v + 5).x, ay: city.y + 5.6, az: b.at(u - 2.3, v + 5).z,
            bx: b.at(u + 2.3, v + 5).x, by: city.y + 5.6, bz: b.at(u + 2.3, v + 5).z,
            sag: 0.65, laundry: false, stringBulbs: true,
          });
        } else {
          b.add("facade", u, 0, v - 8.8, 29.0, h1, 13.0, lv.pick(CONCRETE));
          b.add("facade", u, 0, v + 8.8, 29.0, h2, 13.0, lv.pick(CONCRETE));
          registerBuilding(u, v - 8.8, 29.0, h1, 13.0, 0, "shed");
          registerBuilding(u, v + 8.8, 29.0, h2, 13.0, 0, "gable");
          const ap = b.at(u, v);
          alleys.push({ x: ap.x, y: city.y, z: ap.z, yaw: city.yaw + Math.PI / 2, len: 30, width: 4.6 });
          wires.push({
            ax: b.at(u - 8, v - 2.3).x, ay: city.y + 5.8, az: b.at(u - 8, v - 2.3).z,
            bx: b.at(u - 8, v + 2.3).x, by: city.y + 5.8, bz: b.at(u - 8, v + 2.3).z,
            sag: 0.72, laundry: true, stringBulbs: true,
          });
          wires.push({
            ax: b.at(u + 8, v - 2.3).x, ay: city.y + Math.min(h1, h2) - 2.5, az: b.at(u + 8, v - 2.3).z,
            bx: b.at(u + 8, v + 2.3).x, by: city.y + Math.min(h1, h2) - 2.5, bz: b.at(u + 8, v + 2.3).z,
            sag: 0.85, laundry: false, stringBulbs: true,
          });
        }
        continue;
      }
      const closeness = 1 - Math.hypot(u, v) / reach;
      const height = 14 + closeness * 46 + rng.range(0, 22);
      const style = rng.next();
      if (style < 0.3) {
        const size = rng.range(22, 28);
        setbackTower(b, u, v, size, height + 8, rng);
        registerBuilding(u, v, size - 0.9, height + 8, size * 0.85, 0, "stepped");
        towers.set(`${i},${j}`, { u, v, hw: size * 0.34, hd: size * 0.3, minY: 15, maxY: height - 2 });
      } else if (style < 0.55) {
        slab(b, u, v - 9, 28, height, rng);
        registerBuilding(u, v - 9, 28, height, 28 * 0.42, 0, "parapet");
        if (rng.chance(0.6)) {
          plant(b, u, v + 9.5, 15, rng);
          registerBuilding(u, v + 9.5, 15, 11, 10.5, 0, "shed", "corrugated");
        }
      } else if (style < 0.78) {
        const size = rng.range(20, 25);
        cantilever(b, u, v, size, height, rng);
        registerBuilding(u, v, size, height, size, 0, "parapet");
        towers.set(`${i},${j}`, { u, v, hw: size * 0.48, hd: size * 0.48, minY: Math.max(15, height * 0.45 + 3), maxY: height - 5 });
      } else {
        for (const [su, sv] of [[-8.5, -8.5], [8.5, -8.5], [-8.5, 8.5], [8.5, 8.5]] as const) {
          if (rng.chance(0.3)) {
            plant(b, u + su, v + sv, 14, rng);
            registerBuilding(u + su, v + sv, 14, 10, 9.8, 0, "shed", "corrugated");
          } else {
            const bh = height * rng.range(0.35, 0.8);
            setbackTower(b, u + su, v + sv, 13, bh, rng);
            registerBuilding(u + su, v + sv, 12.1, bh, 11.4, 0, bh < 22 ? "gable" : "parapet");
          }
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
          const wyaw = rng.range(0, 6.2);
          wreck(b, cu, cv, wyaw);
          if (fires.filter((f) => f.kind === "wreck").length < 5 && lv.chance(0.5)) {
            const wp = b.at(cu, cv);
            fires.push({
              id: `wreck-${fires.length}`,
              kind: "wreck",
              x: wp.x,
              y: city.y + 0.95,
              z: wp.z,
              yaw: city.yaw + wyaw,
              radius: 1.35,
              intensity: 1.5,
              smokeHeight: 11,
              shimmer: true,
            });
          }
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

  // ---- Living City: Market Square, 6 shop archetypes, stalls, fires, wires, life layers & crowd ----
  const shopDefs: { kind: ShopKind; sign: string; awning: number; interior: number; neon: number }[] = [
    { kind: "general", sign: "HARBOUR PROVISIONS", awning: 0x2d6a6a, interior: 0xffc680, neon: 0x45f0df },
    { kind: "food", sign: "ASH & NOODLE", awning: 0xb5442b, interior: 0xffae52, neon: 0xff7b36 },
    { kind: "workshop", sign: "CITADEL ARMOURY", awning: 0x4e5861, interior: 0xffd088, neon: 0xffa838 },
    { kind: "cafe", sign: "SALT & EMBER CAFE", awning: 0x3b6e4c, interior: 0xffbe74, neon: 0xffd36e },
    { kind: "radio", sign: "SHORTWAVE REPAIR", awning: 0x35547a, interior: 0x9ce2ff, neon: 0x3dd8ff },
    { kind: "pharmacy", sign: "PORT APOTHECARY", awning: 0xc2c8cc, interior: 0xbef5dc, neon: 0x48ffa8 },
  ];

  // Anchor distinct storefronts along the Market Square perimeter & key street blocks.
  const shopSlots: { u: number; v: number; yaw: number; w: number; defIdx: number }[] = [
    // Market Square outer apron (facing IN toward the bustling square at u=-48, v=48)
    { u: marketU - 14.5, v: marketV - 8.5, yaw: Math.PI / 2, w: 6.4, defIdx: 0 },
    { u: marketU - 14.5, v: marketV + 0.5, yaw: Math.PI / 2, w: 6.6, defIdx: 1 },
    { u: marketU - 14.5, v: marketV + 9.5, yaw: Math.PI / 2, w: 6.2, defIdx: 3 },
    { u: marketU - 6.5, v: marketV - 14.5, yaw: 0, w: 6.4, defIdx: 2 },
    { u: marketU + 5.5, v: marketV - 14.5, yaw: 0, w: 6.6, defIdx: 4 },
    { u: marketU - 6.5, v: marketV + 14.5, yaw: Math.PI, w: 6.2, defIdx: 5 },
    { u: marketU + 5.5, v: marketV + 14.5, yaw: Math.PI, w: 6.4, defIdx: 1 },
    // Street-level storefronts flanking the Relay Plaza <-> Market Square boulevard
    { u: -17.5, v: 41.5, yaw: -Math.PI / 2, w: 6.0, defIdx: 3 },
    { u: -17.5, v: 53.5, yaw: -Math.PI / 2, w: 6.0, defIdx: 0 },
    // Shophouses along north/east alleys & blocks
    { u: 48 - 17.2, v: 48 - 6.0, yaw: -Math.PI / 2, w: 6.2, defIdx: 2 },
    { u: 48 - 17.2, v: 48 + 6.0, yaw: -Math.PI / 2, w: 6.2, defIdx: 4 },
    { u: -48 + 14.5, v: 0 - 5.0, yaw: Math.PI / 2, w: 6.0, defIdx: 5 },
    { u: -48 + 14.5, v: 0 + 6.0, yaw: Math.PI / 2, w: 6.0, defIdx: 1 },
    { u: 0 - 7.0, v: -48 + 17.2, yaw: 0, w: 6.4, defIdx: 0 },
  ];

  for (let sIdx = 0; sIdx < shopSlots.length; sIdx++) {
    const slot = shopSlots[sIdx]!;
    if (nearRoad(slot.u, slot.v, 2.5)) continue;
    const def = shopDefs[slot.defIdx % shopDefs.length]!;
    const p = b.at(slot.u, slot.v);
    const syaw = city.yaw + slot.yaw;
    shops.push({
      id: `shop-${sIdx}-${def.kind}`,
      kind: def.kind,
      sign: def.sign,
      x: p.x,
      y: city.y + 0.22,
      z: p.z,
      yaw: syaw,
      width: slot.w,
      awningColor: def.awning,
      interiorColor: def.interior,
      neonColor: def.neon,
    });
    // Solid collider behind storefront glazing/counter matching warm weathered coastal shophouse walls.
    const shopWallTints: Record<ShopKind, number> = {
      general: 0xc2b49d,
      food: 0xb8866e,
      workshop: 0x7d868c,
      cafe: 0x9aa68f,
      radio: 0x7e92a3,
      pharmacy: 0xbec7c2,
    };
    b.add("concrete", slot.u - Math.sin(slot.yaw) * 1.15, 0, slot.v - Math.cos(slot.yaw) * 1.15, slot.w - 0.3, 3.8, 2.0, shopWallTints[def.kind], true, slot.yaw);
    neonSigns.push({
      x: p.x + Math.sin(syaw) * 0.75,
      y: city.y + 3.85 + (sIdx % 2) * 0.3,
      z: p.z + Math.cos(syaw) * 0.75,
      yaw: syaw,
      color: def.neon,
      label: def.sign,
      vertical: sIdx % 3 === 1,
    });
    // Shopkeeper behind the front counter.
    crowd.push({
      id: `shopkeeper-${sIdx}`,
      role: "shopkeeper",
      x: p.x - Math.sin(syaw) * 0.55,
      y: city.y + 0.22,
      z: p.z - Math.cos(syaw) * 0.55,
      yaw: syaw,
      waypoints: [{ x: p.x - Math.sin(syaw) * 0.55, z: p.z - Math.cos(syaw) * 0.55 }],
      suit: def.awning,
      armor: 0x3f3c37,
      accent: def.neon,
      skin: lv.pick([0xd9b38c, 0xc4956a, 0x9c6d49, 0x734a31, 0xe2c3a4]),
      scale: lv.range(0.96, 1.04),
      speed: 0.9,
    });
  }

  // Market stalls arrayed inside the open Market Square (-48, 48) with wide central fire plaza!
  const canopyPalette = [0xb84a32, 0x2f6b64, 0xc88d32, 0x3e5c7a, 0x7a4452, 0x5c7342];
  const goodsList: StallGoods[] = ["produce", "fish", "salvage", "cloth", "electronics", "spices"];
  const stallSlots: { u: number; v: number; yaw: number }[] = [
    { u: marketU - 7.8, v: marketV - 6.8, yaw: Math.PI / 4 },
    { u: marketU - 7.8, v: marketV + 0.2, yaw: Math.PI / 2 },
    { u: marketU - 7.8, v: marketV + 7.2, yaw: (3 * Math.PI) / 4 },
    { u: marketU + 7.6, v: marketV - 6.6, yaw: -Math.PI / 4 },
    { u: marketU + 7.6, v: marketV + 0.4, yaw: -Math.PI / 2 },
    { u: marketU + 7.6, v: marketV + 7.0, yaw: (-3 * Math.PI) / 4 },
    { u: marketU - 2.6, v: marketV - 9.0, yaw: 0 },
    { u: marketU + 2.8, v: marketV - 9.0, yaw: 0 },
    { u: marketU - 2.8, v: marketV + 9.4, yaw: Math.PI },
    { u: marketU + 2.6, v: marketV + 9.4, yaw: Math.PI },
    // Two street-side stalls near the boulevard connecting Relay Plaza & Market
    { u: -28.0, v: 42.2, yaw: Math.PI / 2 },
    { u: -28.0, v: 53.8, yaw: Math.PI / 2 },
  ];
  for (let i = 0; i < stallSlots.length; i++) {
    const sl = stallSlots[i]!;
    if (nearRoad(sl.u, sl.v, 2.2)) continue;
    const p = b.at(sl.u, sl.v);
    stalls.push({
      id: `stall-${i}`,
      x: p.x,
      y: city.y + 0.22,
      z: p.z,
      yaw: city.yaw + sl.yaw,
      canopyColor: canopyPalette[i % canopyPalette.length]!,
      goods: goodsList[i % goodsList.length]!,
      hasLantern: i % 2 === 0 || i < 6,
    });
    // Low solid counter collider matching the stall table.
    b.add("concrete", sl.u, 0.2, sl.v, 3.0, 1.0, 1.2, 0x6e5c46, true, sl.yaw);
  }

  // Fires: central Market Square brazier, cooking fires at food stalls, burn barrels in alleys.
  const fireDefs: { u: number; v: number; kind: CityFire["kind"]; r: number; int: number; smoke: number }[] = [
    // Central communal fire pit in Market Square
    { u: marketU, v: marketV, kind: "brazier", r: 0.95, int: 2.2, smoke: 10 },
    // Corner braziers welcoming visitors from Relay Plaza into the market
    { u: marketU + 13.5, v: marketV - 4.2, kind: "brazier", r: 0.55, int: 1.5, smoke: 6.5 },
    { u: marketU + 13.5, v: marketV + 4.2, kind: "brazier", r: 0.55, int: 1.5, smoke: 6.5 },
    // Cooking fires right beside food stalls & café
    { u: marketU - 11.2, v: marketV + 0.5, kind: "cooking", r: 0.45, int: 1.3, smoke: 5.5 },
    { u: marketU + 5.2, v: marketV + 11.6, kind: "cooking", r: 0.45, int: 1.25, smoke: 5.5 },
    { u: marketU - 5.2, v: marketV - 11.6, kind: "cooking", r: 0.42, int: 1.15, smoke: 5 },
    // Burn barrels in street corners & pedestrian alleys
    { u: 48, v: 48 - 9, kind: "barrel", r: 0.42, int: 1.2, smoke: 7 },
    { u: -48, v: 0 + 8, kind: "barrel", r: 0.42, int: 1.15, smoke: 7 },
    { u: 0 + 8, v: -48, kind: "barrel", r: 0.42, int: 1.2, smoke: 7 },
    { u: -18, v: 48 - 10, kind: "barrel", r: 0.42, int: 1.1, smoke: 6.5 },
    { u: -24, v: 24 + 6, kind: "barrel", r: 0.42, int: 1.1, smoke: 6.5 },
    { u: 24, v: 24 - 8, kind: "barrel", r: 0.42, int: 1.1, smoke: 6.5 },
  ];
  for (let i = 0; i < fireDefs.length; i++) {
    const fd = fireDefs[i]!;
    if (nearRoad(fd.u, fd.v, 1.5)) continue;
    const fp = b.at(fd.u, fd.v);
    fires.push({
      id: `fire-${i}-${fd.kind}`,
      kind: fd.kind,
      x: fp.x,
      y: city.y + (fd.kind === "brazier" ? 0.88 : fd.kind === "cooking" ? 0.55 : 0.92),
      z: fp.z,
      yaw: city.yaw + lv.range(0, Math.PI * 2),
      radius: fd.r,
      intensity: fd.int,
      smokeHeight: fd.smoke,
      shimmer: true,
    });
    if (fd.kind === "brazier") {
      b.add("dark", fd.u, 0.2, fd.v, fd.r * 1.6, 0.65, fd.r * 1.6, 0x2c2f33, true);
    } else if (fd.kind === "barrel") {
      b.add("metal", fd.u, 0, fd.v, 0.65, 0.92, 0.65, 0x4a3d35, true);
    }
  }

  // Crisscrossing string lights, laundry lines & power cables across Market Square!
  for (const [ua, va, ub, vb, ya, yb, sag, laundry, bulbs] of [
    [marketU - 14.5, marketV - 14.5, marketU + 14.5, marketV + 14.5, 5.4, 5.4, 1.05, false, true],
    [marketU - 14.5, marketV + 14.5, marketU + 14.5, marketV - 14.5, 5.4, 5.4, 1.05, false, true],
    [marketU - 14.5, marketV, marketU + 14.5, marketV, 5.3, 5.3, 0.85, false, true],
    [marketU, marketV - 14.5, marketU, marketV + 14.5, 5.3, 5.3, 0.85, false, true],
    [marketU - 14.5, marketV - 8, marketU - 14.5, marketV + 8, 7.6, 7.6, 0.9, true, false],
    [marketU - 16, marketV - 10, 0 - 14, 48 - 10, 7.8, 7.4, 1.6, false, false],
    [marketU - 16, marketV + 10, 0 - 14, 48 + 10, 8.2, 7.6, 1.8, true, true],
    [-48, 17, 0, 17, 9.2, 9.8, 1.7, false, false],
    [17, 48, 48, 17, 9.6, 8.8, 1.9, false, false],
    [-48, 82, -16, 62, 7.4, 8.1, 1.3, true, false],
  ] as const) {
    const pa = b.at(ua, va);
    const pb = b.at(ub, vb);
    wires.push({ ax: pa.x, ay: city.y + ya, az: pa.z, bx: pb.x, by: city.y + yb, bz: pb.z, sag, laundry, stringBulbs: bulbs });
  }

  // Street steam vents, flags & coastal gulls.
  for (const [su, sv, str] of [
    [marketU + 4.2, marketV - 12.2, 0.8],
    [marketU - 11.4, marketV + 6.5, 0.95],
    [-24, 34, 0.85],
    [24, 48, 1.0],
    [-24, 0, 0.75],
    [0, 30, 0.7],
    [48, 48, 0.85],
    [-48, 0, 0.9],
  ] as const) {
    const sp = b.at(su, sv);
    steamVents.push({ x: sp.x, y: city.y + 0.25, z: sp.z, strength: str });
  }

  const flagColors = [0xd14b34, 0x2d8a82, 0xe0aa3c, 0xc9c2b2, 0x3b638f];
  for (let i = 0; i < 12; i++) {
    const u = i < 4 ? marketU + (i % 2 === 0 ? -15.8 : 15.8) : lv.range(-95, 95);
    const v = i < 4 ? marketV + (i < 2 ? -15.8 : 15.8) : lv.range(-95, 95);
    if (i >= 4 && nearRoad(u, v, 3)) continue;
    const fp = b.at(u, v);
    flags.push({
      x: fp.x,
      y: city.y + (i < 4 ? 5.2 : 0.2),
      z: fp.z,
      yaw: city.yaw + lv.range(0, Math.PI * 2),
      color: flagColors[i % flagColors.length]!,
      height: i < 4 ? 2.4 : lv.range(5.5, 8.2),
    });
  }

  gulls.push(
    { x: marketP.x, y: city.y + 24, z: marketP.z, radius: 34, count: 9 },
    { x: city.x, y: city.y + 42, z: city.z, radius: 58, count: 8 },
    { x: b.at(24, -48).x, y: city.y + 30, z: b.at(24, -48).z, radius: 42, count: 6 },
  );

  // Fill remaining crowd slots up to 60 total (walking paths, chats, cafe seated, carriers, kids, fire tenders).
  const civSuits = [0x4c5d6e, 0x6b5848, 0x4b6352, 0x6e4a44, 0x5c5363, 0x736c58, 0x3f545e, 0x805e45];
  const civArmors = [0x3c3a35, 0x52483c, 0x38424a, 0x59423a, 0x464e44];
  const civAccents = [0xffb454, 0x4ce0d2, 0xff7b47, 0xd8d2c0, 0x7cd4ff];
  const skinTones = [0xe2c3a4, 0xd9b38c, 0xc4956a, 0x9c6d49, 0x734a31];

  const pushCiv = (role: CrowdRole, u: number, v: number, waypointsUV: [number, number][], yaw = 0, scale = 1, speed = 1.45) => {
    const p = b.at(u, v);
    crowd.push({
      id: `civ-${crowd.length}-${role}`,
      role,
      x: p.x,
      y: city.y + 0.22,
      z: p.z,
      yaw: city.yaw + yaw,
      waypoints: waypointsUV.map(([wu, wv]) => {
        const wp = b.at(wu, wv);
        return { x: wp.x, z: wp.z };
      }),
      suit: lv.pick(civSuits),
      armor: lv.pick(civArmors),
      accent: lv.pick(civAccents),
      skin: lv.pick(skinTones),
      scale,
      speed,
    });
  };

  // Tenders warming hands around the central Market Square brazier & burn barrels
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    pushCiv("tender", marketU + Math.cos(a) * 2.4, marketV + Math.sin(a) * 2.4, [[marketU + Math.cos(a) * 2.4, marketV + Math.sin(a) * 2.4]], Math.atan2(-Math.cos(a), -Math.sin(a)), lv.range(0.95, 1.04), 0.4);
  }
  pushCiv("tender", marketU - 10.0, marketV + 0.5, [[marketU - 10.0, marketV + 0.5]], -Math.PI / 2, 1.0, 0.4);
  pushCiv("tender", marketU + 12.2, marketV - 4.2, [[marketU + 12.2, marketV - 4.2]], Math.PI / 2, 0.98, 0.4);

  // Seated cafe patrons around Salt & Ember Cafe & food stalls
  for (const [cu, cv, cyaw] of [
    [marketU - 11.4, marketV + 9.2, Math.PI / 2],
    [marketU - 10.2, marketV + 10.4, Math.PI],
    [marketU - 10.2, marketV + 8.0, 0],
    [marketU + 4.2, marketV + 11.8, -Math.PI / 4],
    [marketU + 6.4, marketV + 11.8, Math.PI / 4],
    [-19.8, 41.4, -Math.PI / 2],
  ] as const) {
    pushCiv("cafe", cu, cv, [[cu, cv]], cyaw, lv.range(0.95, 1.02), 0);
  }

  // Standing chat pairs in the Market Square & Relay Plaza corridor
  for (const [cu, cv] of [
    [marketU - 4.2, marketV - 3.6],
    [marketU + 4.4, marketV + 3.2],
    [marketU + 11.2, marketV + 0.5],
    [-25.0, 48.0],
    [-10.5, 48.0],
  ] as const) {
    pushCiv("chat", cu - 0.7, cv, [[cu - 0.7, cv]], Math.PI / 2, lv.range(0.95, 1.04), 0.3);
    pushCiv("chat", cu + 0.7, cv, [[cu + 0.7, cv]], -Math.PI / 2, lv.range(0.95, 1.04), 0.3);
  }

  // Kids playing loops around Market Square
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const wps: [number, number][] = [0, 1, 2, 3].map((step) => {
      const ang = a + (step * Math.PI) / 2;
      return [marketU + Math.cos(ang) * 4.5, marketV + Math.sin(ang) * 4.5];
    });
    pushCiv("kid", wps[0]![0], wps[0]![1], wps, a, 0.72, lv.range(2.6, 3.2));
  }

  // Carriers hauling goods between stalls & storefronts
  for (const path of [
    [[marketU - 11.5, marketV - 7], [marketU - 5.2, marketV - 7], [marketU - 5.2, marketV + 7], [marketU - 11.5, marketV + 7]],
    [[marketU + 5.2, marketV - 6.5], [marketU + 12.5, marketV - 6.5], [marketU + 12.5, marketV + 6.5], [marketU + 5.2, marketV + 6.5]],
    [[-34, 48], [-18, 48], [-18, 42], [-34, 42]],
    [[marketU - 4, marketV + 11.5], [marketU + 4, marketV + 11.5], [marketU + 4, marketV - 11.5], [marketU - 4, marketV - 11.5]],
  ] as [number, number][][]) {
    pushCiv("carrier", path[0]![0], path[0]![1], path, 0, lv.range(0.98, 1.06), lv.range(1.15, 1.4));
  }

  // Walkers filling out the rest of the 60-person crowd across the city streets & alleys
  const walkLoops: [number, number][][] = [
    [[marketU - 12, marketV - 12], [marketU + 12, marketV - 12], [marketU + 12, marketV + 12], [marketU - 12, marketV + 12]],
    [[-32, 48], [-12, 48], [-12, 24], [-32, 24]],
    [[-24, 72], [-24, 24], [24, 24], [24, 72]],
    [[-72, 24], [-24, 24], [-24, -24], [-72, -24]],
    [[24, 24], [72, 24], [72, -24], [24, -24]],
    [[48 - 14, 48], [48 + 14, 48]],
    [[-48, 0 - 14], [-48, 0 + 14]],
  ];
  let wi = 0;
  while (crowd.length < 60) {
    const loop = walkLoops[wi % walkLoops.length]!;
    const shift = Math.floor(wi / walkLoops.length) % loop.length;
    const rotated = [...loop.slice(shift), ...loop.slice(0, shift)];
    const [su, sv] = rotated[0]!;
    pushCiv("walker", su + lv.range(-1.8, 1.8), sv + lv.range(-1.8, 1.8), rotated, lv.range(0, Math.PI * 2), lv.range(0.94, 1.06), lv.range(1.3, 1.75));
    wi++;
  }

  world.cityData = {
    marketCenter: { x: marketP.x, y: city.y + 0.22, z: marketP.z, size: 35.4 },
    buildings,
    shops,
    stalls,
    fires,
    wires,
    alleys,
    steamVents,
    flags,
    neonSigns,
    gulls,
    crowd: crowd.slice(0, 60),
  };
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

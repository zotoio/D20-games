import { Noise2D, SeededRng, clamp, clamp01, hash2, hashString, lerp, segDist, smoothstep } from "@demos/core";
import { BIOME_IDS } from "../content/biomes.ts";
import { buildCity } from "./citygen.ts";
import { populate } from "./places/index.ts";
import { caveSample, terrainHeight } from "./sample.ts";
import { CELL, GRID, HALF, LAVA_LEVEL, ROAD_BIAS, ROAD_SPAN, type CaveEdge, type CaveMouth, type CaveNode, type Road, type World } from "./types.ts";

const TAU = Math.PI * 2;
const VOLCANO_BASE = 430;
const VOLCANO_PEAK = 290;
const VOLCANO_RIM = 95;
const CITY_RADIUS = 190;
const CITY_HEIGHT = 16;
const RING_RADIUS = 458;

export type Progress = (fraction: number, label: string) => Promise<void> | void;

export function parseSeed(text: string): number {
  const trimmed = text.trim();
  if (trimmed === "") return Math.floor(Math.random() * 1_000_000_000);
  return /^\d{1,10}$/.test(trimmed) ? Number(trimmed) >>> 0 : hashString(trimmed.toUpperCase());
}

interface Layout {
  volcano: { x: number; z: number; rim: number; base: number };
  city: { x: number; z: number; y: number; yaw: number; radius: number };
  forest: { x: number; z: number; radius: number };
  highland: { x: number; z: number; radius: number };
  camp: { x: number; z: number };
  angles: { city: number; forest: number; caves: number; camp: number };
}

function layoutFor(rng: SeededRng): Layout {
  const turn = rng.range(0, TAU);
  const cityA = turn;
  const campA = turn + 1.02 + rng.range(-0.08, 0.08);
  const cavesA = turn + 2.02 + rng.range(-0.12, 0.12);
  const forestA = turn + 4.1 + rng.range(-0.15, 0.15);
  const volcano = { x: rng.range(-25, 25), z: rng.range(-25, 25), rim: VOLCANO_RIM, base: VOLCANO_BASE };
  const at = (a: number, r: number) => ({ x: volcano.x + Math.cos(a) * r, z: volcano.z + Math.sin(a) * r });
  return {
    volcano,
    city: { ...at(cityA, 600), y: CITY_HEIGHT, yaw: -cityA, radius: CITY_RADIUS },
    forest: { ...at(forestA, 600), radius: 320 },
    highland: { ...at(cavesA, 612), radius: 165 },
    camp: at(campA, 742),
    angles: { city: cityA, forest: forestA, caves: cavesA, camp: campA },
  };
}

function coneProfile(rr: number): number {
  return rr >= VOLCANO_BASE ? 0 : VOLCANO_PEAK * Math.pow(1 - rr / VOLCANO_BASE, 1.7);
}

function coneRadiusFor(height: number): number {
  return VOLCANO_BASE * (1 - Math.pow(clamp01(height / VOLCANO_PEAK), 1 / 1.7));
}

/** Smooths road heights and limits the grade so vehicles can always climb. */
function smoothRoad(points: { x: number; z: number; y: number }[], closed: boolean, pinStart: number | null, pinEnd: number | null): void {
  const n = points.length;
  const at = (i: number) => (closed ? points[((i % n) + n) % n]! : points[clamp(i, 0, n - 1)]!);
  for (let pass = 0; pass < 14; pass++) {
    const next = points.map((_, i) => (at(i - 2).y + at(i - 1).y * 2 + at(i).y * 2 + at(i + 1).y * 2 + at(i + 2).y) / 8);
    points.forEach((p, i) => (p.y = Math.max(3.2, next[i]!)));
    if (pinStart !== null) points[0]!.y = pinStart;
    if (pinEnd !== null) points[n - 1]!.y = pinEnd;
  }
  const maxGrade = 0.16;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < n; i++) {
      const run = Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z) * maxGrade;
      if (i !== n - 1 || pinEnd === null) points[i]!.y = clamp(points[i]!.y, points[i - 1]!.y - run, points[i - 1]!.y + run);
    }
    for (let i = n - 2; i >= 0; i--) {
      const run = Math.hypot(points[i]!.x - points[i + 1]!.x, points[i]!.z - points[i + 1]!.z) * maxGrade;
      if (i !== 0 || pinStart === null) points[i]!.y = clamp(points[i]!.y, points[i + 1]!.y - run, points[i + 1]!.y + run);
    }
  }
}

/** A gently wandering path between two points, sampled every ~6 m. */
function wander(ax: number, az: number, bx: number, bz: number, noise: Noise2D, amount: number): { x: number; z: number; y: number }[] {
  const len = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(len / 6));
  const nx = -(bz - az) / len;
  const nz = (bx - ax) / len;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const w = Math.sin(t * Math.PI) * amount * noise.fbm(ax * 0.01 + t * len * 0.012, az * 0.01, 2);
    return { x: lerp(ax, bx, t) + nx * w, z: lerp(az, bz, t) + nz * w, y: 0 };
  });
}

/**
 * Generates the whole island from one seed. No renderer types here: the same data feeds
 * rendering, collision, the tactical map, save files and the tests.
 */
export interface TerrainGrids {
  roll: Float32Array;
  detail17: Float32Array;
  detail05: Float32Array;
  detail03: Float32Array;
}

export async function generateWorld(seed: number, progress: Progress = () => undefined, grids?: TerrainGrids): Promise<World> {
  const rng = new SeededRng(seed);
  const layout = layoutFor(rng.fork("layout"));
  const { volcano, city, forest, highland, camp, angles } = layout;
  const terrainSeed = hashString("terrain", seed);
  const detailSeed = hashString("detail", seed);
  const noise = new Noise2D(terrainSeed);
  const detail = new Noise2D(detailSeed);
  const height = new Float32Array(GRID * GRID);
  const rollGrid = grids?.roll ?? null;
  const detail17 = grids?.detail17 ?? null;
  const detail05 = grids?.detail05 ?? null;
  const detail03 = grids?.detail03 ?? null;

  const cos = Math.cos;
  const sin = Math.sin;

  const caveDir = { x: -cos(angles.caves), z: -sin(angles.caves) };
  const cavePerp = { x: -caveDir.z, z: caveDir.x };
  const cavePoint = (along: number, side: number) => ({
    x: highland.x + caveDir.x * along + cavePerp.x * side,
    z: highland.z + caveDir.z * along + cavePerp.z * side,
  });

  await progress(0.02, "Raising the seabed");
  for (let iz = 0; iz < GRID; iz++) {
    if (iz % 128 === 0) await progress(0.02 + 0.4 * (iz / GRID), "Raising the island");
    const z = iz * CELL - HALF;
    for (let ix = 0; ix < GRID; ix++) {
      const x = ix * CELL - HALF;
      const r = Math.hypot(x, z);
      const inv = r > 1 ? 1 / r : 0;
      const cx = x * inv;
      const cz = z * inv;
      const coast = Math.min(955, 900 + 74 * noise.get(cx * 1.4 + 5, cz * 1.4) + 40 * noise.get(cx * 3.7, cz * 3.7 + 9) + 15 * noise.get(cx * 11, cz * 11 + 3));
      const t = r / coast;
      let h: number;
      if (t > 1.3) {
        h = -31;
      } else {
        const inland = 1 - smoothstep(0.62, 0.93, t);
        const roll = rollGrid ? rollGrid[iz * GRID + ix]! : noise.fbm(x * 0.0021, z * 0.0021, 4);
        h = -6 + 10 * (1 - smoothstep(0.93, 1.03, t)) - 25 * smoothstep(1.0, 1.25, t);
        h += inland * (9 + 13 * roll + 2.2 * (detail17 ? detail17[iz * GRID + ix]! : detail.fbm(x * 0.017, z * 0.017, 3)));

        const fd = Math.hypot(x - forest.x, z - forest.z);
        const fw = 1 - smoothstep(150, 330, fd);
        if (fw > 0) h += fw * inland * (6 + 22 * (noise.ridged(x * 0.0052, z * 0.0052, 3) - 0.35));

        const hdRaw = Math.hypot(x - highland.x, z - highland.z);
        if (hdRaw < 220) {
          const hd = hdRaw * (1 + 0.16 * noise.get(x * 0.011, z * 0.011));
          const hw = 1 - smoothstep(66, 172, hd);
          h += hw * (56 + 16 * (noise.ridged(x * 0.013, z * 0.013, 4) - 0.4) + 4 * (detail05 ? detail05[iz * GRID + ix]! : detail.fbm(x * 0.05, z * 0.05, 3)));
        }

        const vdx = x - volcano.x;
        const vdz = z - volcano.z;
        const vr = Math.hypot(vdx, vdz);
        if (vr < VOLCANO_BASE * 1.1) {
          const vi = vr > 1 ? 1 / vr : 0;
          const rr = vr * (1 + 0.05 * noise.get((vdx * vi) * 2.2, (vdz * vi) * 2.2));
          const p = clamp01(1 - rr / VOLCANO_BASE);
          let cone = coneProfile(rr);
          const gully = noise.ridged(vdx * vi * 2.7 + 40 + vr * 0.0004 * noise.get(x * 0.006, z * 0.006), vdz * vi * 2.7 + vr * 0.002, 3);
          cone -= 26 * p * (1 - p) * gully * 1.6;
          cone += 6 * p * (detail03 ? detail03[iz * GRID + ix]! : detail.fbm(x * 0.03, z * 0.03, 4));
          h = h * (1 - 0.75 * p) + cone;
          if (rr < VOLCANO_RIM) h = lerp(h, LAVA_LEVEL - 7, smoothstep(VOLCANO_RIM, VOLCANO_RIM - 26, rr));
        }

        const cd = Math.hypot(x - city.x, z - city.z);
        if (cd < CITY_RADIUS + 90) h = lerp(CITY_HEIGHT, h, smoothstep(CITY_RADIUS + 4, CITY_RADIUS + 88, cd));

        const kd = Math.hypot(x - camp.x, z - camp.z);
        if (kd < 90) h = lerp(5.2, h, smoothstep(34, 90, kd));
      }
      height[iz * GRID + ix] = h;
    }
  }

  // ---- roads -------------------------------------------------------------
  await progress(0.44, "Surveying roads");
  const roadNoise = new Noise2D(hashString("roads", seed));
  const roads: Road[] = [];
  const sampleRaw = (points: { x: number; z: number; y: number }[]) => {
    for (const p of points) p.y = terrainHeight(height, p.x, p.z);
  };

  const ringCount = 480;
  const ringPoint = (a: number) => {
    const r = RING_RADIUS + 16 * roadNoise.get(cos(a) * 1.7, sin(a) * 1.7);
    return { x: volcano.x + cos(a) * r, z: volcano.z + sin(a) * r, y: 0 };
  };
  const ring = Array.from({ length: ringCount }, (_, i) => ringPoint((i / ringCount) * TAU));
  sampleRaw(ring);
  smoothRoad(ring, true, null, null);
  roads.push({ id: "ring", points: [...ring, { ...ring[0]! }], halfWidth: 4.5, blend: 20, paved: true });
  const ringAt = (a: number) => ring[((Math.round((a / TAU) * ringCount) % ringCount) + ringCount) % ringCount]!;

  const spur = (id: string, from: { x: number; z: number; y: number }, to: { x: number; z: number }, toY: number | null, wobble: number, halfWidth: number, paved: boolean) => {
    const pts = wander(from.x, from.z, to.x, to.z, roadNoise, wobble);
    sampleRaw(pts);
    pts[0]!.y = from.y;
    smoothRoad(pts, false, from.y, toY);
    roads.push({ id, points: pts, halfWidth, blend: 13, paved });
    return pts;
  };

  const cityLocal = (u: number, v: number) => ({
    x: city.x + u * cos(city.yaw) + v * sin(city.yaw),
    z: city.z - u * sin(city.yaw) + v * cos(city.yaw),
  });
  spur("city-gate", ringAt(angles.city + 0.05), cityLocal(-120, 24), CITY_HEIGHT, 0, 6, true);
  spur("camp-road", ringAt(angles.camp - 0.08), camp, 5.2, 46, 3.2, false);

  const exitB = cavePoint(128, 0);
  const mouthA = cavePoint(-128, 0);
  const floorB = clamp(ringAt(angles.caves).y, 9, 22);
  const floorA = 9;
  spur("cave-inland", ringAt(angles.caves), exitB, floorB, 0, 4.2, false);
  const campPts = wander(camp.x, camp.z, mouthA.x - caveDir.x * 26, mouthA.z - caveDir.z * 26, roadNoise, 40);
  for (let s = 21; s >= 0; s -= 5.25) campPts.push({ x: mouthA.x - caveDir.x * s, z: mouthA.z - caveDir.z * s, y: 0 });
  sampleRaw(campPts);
  for (const p of campPts.slice(-6)) p.y = floorA;
  smoothRoad(campPts, false, 5.2, floorA);
  roads.push({ id: "coast-track", points: campPts, halfWidth: 4, blend: 13, paved: false });

  const ruins = { x: forest.x, z: forest.z };
  spur("forest-trail", ringAt(angles.forest), ruins, null, 50, 3, false);
  const lookout = { x: volcano.x + cos(angles.forest + 0.42) * 725, z: volcano.z + sin(angles.forest + 0.42) * 725 };
  spur("forest-coast", roads.at(-1)!.points.at(-1)!, lookout, null, 60, 2.6, false);

  // Volcano spiral: constant grade, radius solved from the cone so the road hugs the slope.
  const startA = angles.forest - 0.95;
  const startP = ringAt(startA);
  const topY = LAVA_LEVEL + 9;
  const spiralTurns = 1.35;
  const spiral: { x: number; z: number; y: number }[] = [{ ...startP }];
  const spiralSteps = 330;
  for (let i = 1; i <= spiralSteps; i++) {
    const t = i / spiralSteps;
    const y = lerp(startP.y, topY + 4, t);
    const rr = Math.min(lerp(RING_RADIUS, 420, Math.min(1, t * 9)), coneRadiusFor(Math.max(0.5, y - 6)));
    const a = startA + t * spiralTurns * TAU;
    spiral.push({ x: volcano.x + cos(a) * rr, z: volcano.z + sin(a) * rr, y });
  }
  const endA = startA + spiralTurns * TAU;
  const lastR = Math.hypot(spiral.at(-1)!.x - volcano.x, spiral.at(-1)!.z - volcano.z);
  for (let r = lastR - 6; r >= 18; r -= 6) {
    spiral.push({ x: volcano.x + cos(endA) * r, z: volcano.z + sin(endA) * r, y: lerp(topY, topY + 4, clamp01((r - 60) / (lastR - 60))) });
  }
  roads.push({ id: "volcano-road", points: spiral, halfWidth: 4.5, blend: 15, paved: true });

  await progress(0.5, "Carving roads");
  const cells = GRID * GRID;
  const roadSd = new Float32Array(cells).fill(99);
  const roadY = new Float32Array(cells);
  const roadBlend = new Float32Array(cells);
  const roadPaved = new Uint8Array(cells);
  for (const road of roads) {
    const reach = road.halfWidth + road.blend + 4;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      const x0 = clamp(Math.floor((Math.min(a.x, b.x) - reach + HALF) / CELL), 0, GRID - 1);
      const x1 = clamp(Math.ceil((Math.max(a.x, b.x) + reach + HALF) / CELL), 0, GRID - 1);
      const z0 = clamp(Math.floor((Math.min(a.z, b.z) - reach + HALF) / CELL), 0, GRID - 1);
      const z1 = clamp(Math.ceil((Math.max(a.z, b.z) + reach + HALF) / CELL), 0, GRID - 1);
      for (let iz = z0; iz <= z1; iz++) {
        for (let ix = x0; ix <= x1; ix++) {
          const { d, t } = segDist(ix * CELL - HALF, iz * CELL - HALF, a.x, a.z, b.x, b.z);
          const sd = d - road.halfWidth;
          const k = iz * GRID + ix;
          if (sd < roadSd[k]!) {
            roadSd[k] = sd;
            roadY[k] = lerp(a.y, b.y, t);
            roadBlend[k] = road.blend;
            roadPaved[k] = road.paved ? 1 : 0;
          }
        }
      }
    }
  }
  for (let k = 0; k < cells; k++) {
    const sd = roadSd[k]!;
    const blend = roadBlend[k]!;
    if (sd < blend) height[k] = lerp(roadY[k]!, height[k]!, smoothstep(1.6, blend, sd));
  }

  // ---- nexus platform ----------------------------------------------------
  for (let iz = 0; iz < GRID; iz++) {
    const z = iz * CELL - HALF - volcano.z;
    if (Math.abs(z) > 40) continue;
    for (let ix = 0; ix < GRID; ix++) {
      const x = ix * CELL - HALF - volcano.x;
      const d = Math.hypot(x, z);
      if (d < 38) {
        const k = iz * GRID + ix;
        height[k] = lerp(topY, height[k]!, smoothstep(27, 36, d));
      }
    }
  }

  // ---- caves -------------------------------------------------------------
  await progress(0.56, "Hollowing the caves");
  const caveNodes: CaveNode[] = [
    { ...mouthA, floor: floorA, r: 0, height: 0 },
    { ...cavePoint(-52, 8), floor: 6, r: 24, height: 15 },
    { ...cavePoint(-14, -74), floor: 5, r: 21, height: 13 },
    { ...cavePoint(44, 10), floor: 7, r: 29, height: 21 },
    { ...exitB, floor: floorB, r: 0, height: 0 },
    { ...cavePoint(34, 78), floor: 6, r: 15, height: 11 },
  ];
  const caveEdges: CaveEdge[] = [
    { a: 0, b: 1, r: 5.4, mouth: true },
    { a: 1, b: 2, r: 4.6, mouth: false },
    { a: 1, b: 3, r: 5.4, mouth: false },
    { a: 2, b: 3, r: 4.2, mouth: false },
    { a: 4, b: 3, r: 5.4, mouth: true },
    { a: 3, b: 5, r: 4.2, mouth: false },
  ];
  const mouths: CaveMouth[] = caveEdges
    .filter((e) => e.mouth)
    .map((e) => {
      const a = caveNodes[e.a]!;
      const b = caveNodes[e.b]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      return { x: a.x, z: a.z, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, floor: a.floor };
    });
  const caveWorld = { caveNodes, caveEdges, highland };
  const cs = { sd: 0, floor: 0, ceil: 0 };
  const hx0 = clamp(Math.floor((highland.x - 200 + HALF) / CELL), 0, GRID - 1);
  const hx1 = clamp(Math.ceil((highland.x + 200 + HALF) / CELL), 0, GRID - 1);
  const hz0 = clamp(Math.floor((highland.z - 200 + HALF) / CELL), 0, GRID - 1);
  const hz1 = clamp(Math.ceil((highland.z + 200 + HALF) / CELL), 0, GRID - 1);
  for (let iz = hz0; iz <= hz1; iz++) {
    for (let ix = hx0; ix <= hx1; ix++) {
      const x = ix * CELL - HALF;
      const z = iz * CELL - HALF;
      const k = iz * GRID + ix;
      caveSample(caveWorld, x, z, cs);
      let nearMouth = 1e9;
      let mouthFloor = 0;
      for (const m of mouths) {
        const s = (x - m.x) * m.dx + (z - m.z) * m.dz;
        const l = Math.abs(-(x - m.x) * m.dz + (z - m.z) * m.dx);
        if (l < 22 && s > -8 && s < 60 && s < nearMouth) {
          nearMouth = s;
          mouthFloor = m.floor;
        }
      }
      if (cs.sd < 14) {
        let need = cs.ceil + 6 - Math.max(0, cs.sd) * 1.2;
        if (nearMouth < 60) need = Math.min(need, mouthFloor + Math.max(0, nearMouth + 0.5) * 5.5);
        if (height[k]! < need) height[k] = need;
      }
    }
  }

  // ---- surface weights ---------------------------------------------------
  await progress(0.62, "Weathering the ground");
  const splatA = new Uint8Array(cells * 4);
  const splatB = new Uint8Array(cells * 4);
  const biome = new Uint8Array(cells);
  const lavaNoise = new Noise2D(hashString("lava", seed));
  for (let iz = 0; iz < GRID; iz++) {
    const z = iz * CELL - HALF;
    if (iz % 256 === 0) await progress(0.62 + 0.14 * (iz / GRID), "Weathering the ground");
    for (let ix = 0; ix < GRID; ix++) {
      const x = ix * CELL - HALF;
      const k = iz * GRID + ix;
      const h = height[k]!;
      const hl = height[iz * GRID + Math.max(0, ix - 1)]!;
      const hr = height[iz * GRID + Math.min(GRID - 1, ix + 1)]!;
      const hu = height[Math.max(0, iz - 1) * GRID + ix]!;
      const hd = height[Math.min(GRID - 1, iz + 1) * GRID + ix]!;
      const slope = Math.hypot(hr - hl, hd - hu) / (2 * CELL);
      const vr = Math.hypot(x - volcano.x, z - volcano.z);
      const cd = Math.hypot(x - city.x, z - city.z);
      const fd = Math.hypot(x - forest.x, z - forest.z);
      const gd = Math.hypot(x - highland.x, z - highland.z);
      const n = detail.fbm(x * 0.02, z * 0.02, 3);

      const volcanic = 1 - smoothstep(330, 440, vr + n * 40);
      const cityW = 1 - smoothstep(CITY_RADIUS - 6, CITY_RADIUS + 5, cd + n * 26);
      const sandW = (1 - smoothstep(3.6, 6.2, h + n * 1.6)) * (1 - cityW);
      const highlandW = 1 - smoothstep(110, 170, gd + n * 26);
      const rockW = clamp01(smoothstep(0.62, 0.95, slope + n * 0.12) + highlandW * 0.45 * smoothstep(-0.3, 0.4, n)) * (1 - cityW * 0.7);
      const ash = volcanic * (1 - rockW * 0.6) * (1 - sandW);
      const jungle = clamp01(1 - ash - sandW - cityW);

      let lava = 0;
      if (vr < 400) {
        const ang = Math.atan2(z - volcano.z, x - volcano.x);
        const swirl = lavaNoise.fbm(cos(ang) * 2.6 + vr * 0.004, sin(ang) * 2.6 - vr * 0.004, 2);
        const vein = 1 - Math.abs(swirl) * 13;
        const fall = smoothstep(395, 250, vr) * smoothstep(80, 105, vr);
        lava = clamp01(vein) * fall * smoothstep(-0.35, 0.1, lavaNoise.get(cos(ang) * 1.3 + 9, sin(ang) * 1.3));
        if (h < LAVA_LEVEL + 1.5 && vr < VOLCANO_RIM) lava = 1;
        lava *= smoothstep(1.5, 5, roadSd[k]!);
      }

      let sd = roadSd[k]!;
      let paved = roadPaved[k]!;
      if (cd < CITY_RADIUS - 6) {
        const dx = x - city.x;
        const dz = z - city.z;
        const u = dx * cos(city.yaw) - dz * sin(city.yaw);
        const v = dx * sin(city.yaw) + dz * cos(city.yaw);
        const wrap = (q: number) => Math.abs(q - 24 - 48 * Math.round((q - 24) / 48));
        const street = Math.min(wrap(u), wrap(v)) - 6;
        if (street < sd) {
          sd = street;
          paved = 1;
        }
      }

      const a = k * 4;
      splatA[a] = jungle * 255;
      splatA[a + 1] = sandW * 255;
      splatA[a + 2] = rockW * 255;
      splatA[a + 3] = cityW * 255;
      splatB[a] = lava * 255;
      splatB[a + 1] = ash * 255;
      splatB[a + 2] = clamp01((sd + ROAD_BIAS) / ROAD_SPAN) * 255;
      splatB[a + 3] = paved * 255;

      let id = 4;
      if (cd < CITY_RADIUS + 40) id = 0;
      else if (vr < 405) id = 1;
      else if (gd < 165) id = 3;
      else if (fd < 345 && h > 3.5) id = 2;
      biome[k] = id;
    }
  }

  const world: World = {
    seed,
    height,
    splatA,
    splatB,
    biome,
    roads,
    city,
    volcano,
    forest,
    highland,
    caveNodes,
    caveEdges,
    mouths,
    boxes: [],
    trees: [],
    rocks: [],
    crystals: [],
    pylons: [],
    lights: [],
    landmarks: [],
    garrisons: [],
    relays: [],
    terminals: [],
    crates: [],
    caches: [],
    canisters: [],
    npcs: [],
    vehicles: [],
    spawn: { x: camp.x, y: 5.2, z: camp.z, yaw: 0 },
  };

  await progress(0.78, "Building the city");
  buildCity(world, rng.fork("city"));
  await progress(0.84, "Planting the rainforest");
  populate(world, rng.fork("populate"), { camp, ruins, lookout, angles, topY });
  await progress(0.9, "Island ready");
  return world;
}

export { BIOME_IDS, hash2 };

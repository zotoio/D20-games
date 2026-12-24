import { describe, expect, it } from "vitest";
import { BIOMES } from "../src/content/biomes/index.ts";
import { BODIES, BODY_IDS, PORTS_OF_CALL } from "../src/content/bodies.ts";
import { DAY, GM } from "../src/content/rules.ts";
import { SHIPS } from "../src/content/ships/index.ts";
import { STATIONS, STATION_IDS } from "../src/content/stations.ts";
import { PROFILE_IDS } from "../src/content/travel.ts";
import { rockField } from "../src/world/asteroids.ts";
import { faceDir, faceOf } from "../src/world/cube.ts";
import { bestWindow, Orbits, plan, progress } from "../src/world/orbits.ts";
import { Planet } from "../src/world/planet.ts";
import { cellsAround, growCell } from "../src/world/scatter.ts";
import { heatmap, resolve } from "../src/world/scan.ts";
import { nodesOf } from "../src/world/sites.ts";
import { dist, dot, latLon, len, offset, v3 } from "../src/world/vec.ts";

const SEED = 1977;
const LAND = PORTS_OF_CALL.filter((b) => BODIES[b].radius > 0);

describe("planets", () => {
  it("are the same for the same seed and differ for another", () => {
    const [a, b, c] = [new Planet("cinder", SEED), new Planet("cinder", SEED), new Planet("cinder", SEED + 1)];
    expect(a.sites).toEqual(b.sites);
    const d = latLon(12, 40);
    expect(a.height(d)).toBe(b.height(d));
    expect(a.height(d)).not.toBe(c.height(d));
  });

  it.each(LAND)("%s has relief, level landing ground and finite heights", (id) => {
    const p = new Planet(id, SEED);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 3000; i++) {
      const h = p.height(latLon(Math.asin(((i * 0.618) % 1) * 2 - 1) * 57.3, i * 137.5));
      expect(Number.isFinite(h)).toBe(true);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    expect(hi - lo).toBeGreaterThan(150);
    expect(hi).toBeLessThan(2500);
    for (const s of p.sites.filter((x) => x.kind === "deposit" || x.kind === "flat")) {
      expect(p.slope(s.dir)).toBeLessThan(0.03);
      expect(p.isLiquid(s.dir)).toBe(false);
      expect(Math.abs(p.height(offset(s.dir, 40, 10, p.radius)) - p.height(s.dir))).toBeLessThan(2);
    }
  });

  it.each(LAND)("%s offers every ore in its table, close to its station first", (id) => {
    const p = new Planet(id, SEED);
    const found = new Set(p.sites.filter((s) => s.kind === "deposit").map((s) => s.item));
    expect([...found].length).toBeGreaterThanOrEqual(Math.min(2, BIOMES[BODIES[id].biome!].deposits.length));
    const near = p.sites.filter((s) => s.kind === "deposit").slice(0, 3);
    const station = STATION_IDS.find((s) => STATIONS[s].body === id);
    if (station && !p.locked) for (const s of near) expect(dist(s.dir, latLon(STATIONS[station].site.lat, STATIONS[station].site.lon)) * p.radius).toBeLessThan(12_000);
    for (const s of p.sites) for (const n of nodesOf(id, s, SEED)) expect(n.units).toBeGreaterThan(0);
  });

  it("keeps the night crystal on the night side and the silica in the sun", () => {
    const p = new Planet("meridian", SEED);
    for (const s of p.sites) {
      if (s.item === "silica") expect(dot(s.dir, p.noon)).toBeGreaterThan(0.1);
      if (s.item === "nightcrystal") expect(dot(s.dir, p.noon)).toBeLessThan(-0.1);
    }
    const sun = p.sunAt(0);
    expect(p.hazardsAt(latLon(0, 0), sun).heat).toBeGreaterThan(2);
    expect(p.hazardsAt(latLon(0, 90), sun).heat).toBe(0);
    expect(p.hazardsAt(latLon(0, 180), sun).cold).toBeGreaterThan(2);
  });

  it("has ice that carries a Dart in most places and a loaded Mule in few", () => {
    const p = new Planet("nereid", SEED);
    const spots = Array.from({ length: 300 }, (_, i) => p.bearing(latLon(((i * 37) % 140) - 70, i * 11)));
    const carries = (t: number) => spots.filter((b) => b > t).length / spots.length;
    expect(carries(SHIPS.dart.mass + 14)).toBeGreaterThan(0.85);
    expect(carries(SHIPS.mule.mass + 200)).toBeLessThan(0.6);
  });

  it("grows the same plants in the same cell and keeps sites clear", () => {
    const p = new Planet("verdance", SEED);
    const site = p.sites[0]!;
    const cells = cellsAround(p.radius, site.dir, 1);
    const all = cells.flatMap((c) => growCell(p, c, false, 1));
    expect(all.length).toBeGreaterThan(100);
    expect(cells.flatMap((c) => growCell(p, c, false, 1))).toEqual(all);
    for (const g of all) expect(dist(g.dir, site.dir) * p.radius).toBeGreaterThan(50);
  });

  it("maps faces of the cube onto the sphere and back", () => {
    for (let f = 0; f < 6; f++) {
      const d = faceDir(f, 0.3, -0.7, v3());
      expect(len(d)).toBeCloseTo(1);
      const b = faceOf(d);
      expect([b.face, b.u, b.v].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([f, 0.3, -0.7]);
    }
  });
});

describe("scanner", () => {
  it("resolves more with a better sensor and always finds the first deposit", () => {
    const p = new Planet("vitrea", SEED);
    const [low, high] = [resolve(p, 0.28), resolve(p, 0.85)];
    expect(low.map((s) => s.id)).toContain("d0");
    expect(high.length).toBeGreaterThan(low.length * 1.5);
    for (const s of low) expect(high).toContain(s);
    const map = heatmap(p, high);
    expect(map.filter((_, i) => i % 4 === 0).some((v) => v > 120)).toBe(true);
  });
});

describe("travel", () => {
  const orbits = new Orbits(SEED);
  const dart = { dry: SHIPS.dart.mass, fuel: SHIPS.dart.tank, accel: SHIPS.dart.torch };

  it("trades time for fuel, and never comes near light speed", () => {
    for (const to of PORTS_OF_CALL.filter((b) => b !== "vitrea")) {
      const [drift, cruise, sprint] = PROFILE_IDS.map((p) => plan(orbits, "vitrea", to, 0, p, dart));
      expect(drift!.duration).toBeGreaterThan(cruise!.duration);
      expect(cruise!.duration).toBeGreaterThan(sprint!.duration);
      expect(drift!.fuel).toBeLessThan(cruise!.fuel);
      expect(cruise!.fuel).toBeLessThan(sprint!.fuel);
      expect(sprint!.dv / 2).toBeLessThan(0.02 * 299_792_458);
    }
  });

  it("arrives where the target will be, after a burn, a flip and a brake", () => {
    const j = plan(orbits, "vitrea", "carthage", 5 * DAY, "cruise", dart);
    expect(dist(j.p1, orbits.at("carthage", j.start + j.duration))).toBeLessThan(0.01 * GM);
    const legs = Array.from({ length: 400 }, (_, i) => progress(j, j.start + (i / 399) * j.duration));
    expect([...new Set(legs.map((l) => l.leg))]).toEqual(["burn", "coast", "flip", "brake", "arrived"]);
    for (let i = 1; i < legs.length; i++) expect(legs[i]!.along).toBeGreaterThanOrEqual(legs[i - 1]!.along);
    expect(legs.at(-1)!.along).toBeCloseTo(1);
    expect(legs.at(-1)!.speed).toBeCloseTo(0);
    expect(Math.max(...legs.map((l) => l.speed))).toBeGreaterThan(1e5);
  });

  it("gives every ship a way to its nearest neighbours, and makes the far end a stretch", () => {
    for (const s of Object.values(SHIPS)) {
      const drive = { dry: s.mass, fuel: s.tank, accel: s.torch };
      expect(plan(orbits, "vitrea", "verdance", 0, "sprint", drive).fuel).toBeLessThan(s.tank * 0.2);
      for (const to of PORTS_OF_CALL) if (to !== "vitrea") expect(bestWindow(orbits, "vitrea", to, 0, "drift", drive).journey.fuel).toBeLessThan(s.tank);
      expect(plan(orbits, "vitrea", "nereid", 0, "sprint", drive).fuel).toBeGreaterThan(s.tank * 0.9);
    }
  });

  it("finds a window at least as cheap as leaving now", () => {
    const now = plan(orbits, "cinder", "carthage", 0, "cruise", dart);
    expect(bestWindow(orbits, "cinder", "carthage", 0, "cruise", dart).journey.fuel).toBeLessThanOrEqual(now.fuel);
  });
});

it("fills the ring with separate rocks and leaves the station clear", () => {
  const rocks = rockField(SEED, "ring", "shards", 300, 7000, [{ pos: v3(), r: 700 }]);
  expect(rocks.length).toBeGreaterThan(200);
  for (const r of rocks) expect(len(r.pos)).toBeGreaterThan(700);
  expect(BODY_IDS.length).toBe(9);
});

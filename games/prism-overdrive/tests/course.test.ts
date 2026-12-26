import { SeededRng } from "@demos/core";
import { describe, expect, it } from "vitest";
import { CIRCUIT_IDS, CIRCUITS } from "../src/content/circuits.ts";
import { DIMENSION_IDS, LAW_IDS, PORTAL_IDS, PORTALS } from "../src/content/dimensions.ts";
import { FLIGHT, RIFT } from "../src/content/tuning.ts";
import { Course, drawLaw, type Stretch } from "../src/world/course.ts";
import { Track } from "../src/world/track.ts";
import { distance, dot } from "../src/world/vec.ts";

const tracks = CIRCUIT_IDS.flatMap((id) => [CIRCUITS[id].seed, 1077].map((seed) => new Track(CIRCUITS[id], seed)));
const DT = 1 / 60;
/** Opens a rift as soon as there is room, and drives through it at `speed`, with the boost over after `seconds`. */
function ride(track: Track, seed: number, seconds: number, each?: (c: Course, run: number, t: number) => void, speed = 100, law = LAW_IDS[0]!): Course {
  const c = new Course(track);
  let run = 300;
  while (!c.begin(run, track.length * 9, seed, law)) run += 10;
  for (let t = 0; c.open && t < 60; t += DT) {
    c.extend(run, run + Math.max(0, seconds - t) * speed);
    c.advance(run, DT);
    each?.(c, run, t);
    run += speed * DT;
  }
  return c;
}
const copy = (s: Stretch) => JSON.parse(JSON.stringify({ ...s, things: s.things.slice(0, s.count) })) as Stretch;

describe("a rift", () => {
  it("is long, always made far ahead, and goes through several places", () => {
    for (const track of tracks) {
      const places = new Set<string>();
      let last = 0;
      const c = ride(track, 5, 11, (c, run, t) => {
        if (run < Math.min(c.to, c.made)) expect(Math.min(c.to, c.made) - run).toBeGreaterThan(c.to === Infinity ? RIFT.ahead - 1 : 0);
        const s = c.stretchAt(run);
        if (s) places.add(s.dimension);
        last = t;
      });
      expect(places.size).toBeGreaterThanOrEqual(3);
      expect(last).toBeGreaterThan(10);
      expect(c.to - c.from).toBeLessThan(track.length);
    }
  });

  it("is the same from the same seed, whenever it is asked for, and another from another", () => {
    const seen = (seed: number, speed: number) => {
      const out: Stretch[] = [];
      ride(tracks[0]!, seed, 1100 / speed, (c) => {
        for (const s of c.stretches) if (!s.home && !out[s.k]) out[s.k] = copy(s);
      }, speed);
      return out;
    };
    const a = seen(9, 100);
    const b = seen(9, 62);
    expect(a.length).toBeGreaterThan(4);
    expect(b.slice(0, 5)).toEqual(a.slice(0, 5));
    expect(seen(10, 100)[1]!.to).not.toEqual(a[1]!.to);
  });

  it("leaves the circuit and comes back to it without a step or a kink", () => {
    for (const track of tracks)
      for (const seed of [1, 2, 3, 4]) {
        let far = 0;
        ride(track, seed, 9, (c, run, t) => {
          if (t < RIFT.grow + 0.1 || Math.round(t / DT) % 20) return;
          const end = Math.min(run + 400, c.to + 60, c.made - 20);
          for (let r = Math.max(run - 60, c.from - 60); r < end; r += c.step) {
            const [p, q] = [c.place(r), c.place(r + c.step)];
            expect(distance(p.p, q.p)).toBeLessThan(c.step * 1.6);
            expect(dot(p.t, q.t)).toBeGreaterThan(0.996);
            expect(dot(p.u, q.u)).toBeGreaterThan(0.97);
            expect(Math.hypot(c.sample(c.bend, r), c.sample(c.rise, r))).toBeLessThan(1 / 48);
            const s = c.wrap(r) / c.step;
            far = Math.max(far, distance(c.points[Math.floor(s)]!, track.points[Math.floor(s)]!));
          }
          for (const r of [c.from - 10, c.to + 1]) if (r < c.made + 100) expect(distance(c.place(r).p, track.place(r).p)).toBeLessThan(1e-6);
        });
        expect(far).toBeGreaterThan(15);
      }
  });

  it("puts the old road back exactly as it was", () => {
    for (const track of tracks) {
      const c = ride(track, 3, 12, undefined, 100, LAW_IDS[1]);
      expect(c.open).toBe(false);
      expect(c.rows).toEqual(track.rows);
    }
  });

  it("never lands on a ramp", () => {
    for (const track of tracks)
      for (let seed = 0; seed < 25; seed++) {
        const c = ride(track, seed, 5 + (seed % 7), undefined, 95);
        const { to } = c;
        for (const r of track.features.ramps) for (const at of [c.from, to]) expect(track.wrap(at - r.s)).toBeGreaterThan(15);
      }
  });

  it("does not open where it could not be over before the flag", () => {
    const c = new Course(tracks[0]!);
    expect(c.begin(500, 1000, 1)).toBe(false);
    expect(c.open).toBe(false);
  });

  it("keeps a way past everything, that the drivers' line follows", () => {
    const kinds = new Set<string>();
    for (const track of tracks)
      for (let seed = 0; seed < 8; seed++) {
        let steep = 0;
        ride(track, seed, 11, (c, run, t) => {
          if (Math.round(t / DT) % 60) return;
          for (const s of c.stretches)
            for (const th of s.things.slice(0, s.count)) {
              if (th.run < run || th.run > Math.min(c.made - 40, c.to)) continue;
              kinds.add(th.kind);
              const line = c.sample(c.line, th.run);
              if (th.kind === "pillar") expect(Math.abs(th.x - line)).toBeGreaterThan(th.size + 1.35 + 0.8);
              if (th.kind === "gate") expect(Math.abs(th.x - line)).toBeLessThan(2);
            }
          for (let r = run; r < run + 300; r += 4) steep = Math.max(steep, Math.abs(c.sample(c.line, r + 2) - c.sample(c.line, r)) / 2);
        });
        expect(steep).toBeLessThan(0.3);
      }
    expect(kinds.size).toBe(4);
  });

  it("holds no more for a long one than for a short one", () => {
    const c = new Course(tracks[0]!);
    const things = new Set([...c.stretches.slots].flatMap((s) => s.things));
    const rows = c.rows.points.length;
    ride(tracks[0]!, 4, 15, (r) => {
      expect(r.stretches.slots).toHaveLength(c.stretches.slots.length);
      for (const s of r.stretches) expect(s.count).toBeLessThanOrEqual(s.things.length);
    });
    expect(things.size).toBe(c.stretches.slots.length * c.stretches.slots[0]!.things.length);
    expect(c.rows.points).toHaveLength(rows);
  });
});

describe("laws", () => {
  it("draw their numbers from the seed, inside their bounds", () => {
    for (const id of LAW_IDS) {
      expect(drawLaw(id, new SeededRng(4))).toEqual(drawLaw(id, new SeededRng(4)));
      const l = drawLaw(id, new SeededRng(5));
      for (const v of Object.values(l)) expect(Number.isFinite(v)).toBe(true);
    }
    for (const id of PORTAL_IDS) expect(PORTALS[id].laws.length).toBeGreaterThan(1);
    expect(DIMENSION_IDS.length).toBeGreaterThan(RIFT.stay);
    expect(FLIGHT.cruise).toBeLessThan(FLIGHT.ceiling);
  });

  it("change slowly along the road, and are gone at both ends", () => {
    for (const id of LAW_IDS.slice(1)) {
      let differs = 0;
      ride(tracks[1]!, 6, 10, (c, run) => {
        const at = (r: number) => ({ ...c.lawAt(r) });
        const [a, b] = [at(run), at(run + 2)];
        for (const key of ["curl", "fly", "gravity", "grip", "top"] as const) expect(Math.abs(a[key] - b[key])).toBeLessThan(0.05);
        const [l, r] = [c.edges(run), c.edges(run + 2)];
        expect(Math.abs(l[1] - r[1])).toBeLessThan(1);
        if (JSON.stringify({ ...a, radius: 0 }) !== JSON.stringify({ curl: 0, radius: 0, fly: 0, pull: 0, gravity: 1, grip: 1, top: 1 })) differs++;
      }, 100, id);
      expect(differs).toBeGreaterThan(60 * 6);
    }
  });

  it("closes the road into a tube whose two edges meet", () => {
    let closed = 0;
    ride(tracks[2]!, 6, 10, (c, run) => {
      if (c.lawAt(run).curl < 1) return;
      closed++;
      const [l, r] = c.edges(run);
      expect(distance(c.place(run, l).p, c.place(run, r).p)).toBeLessThan(0.01);
      expect(c.across(r - 1, l + 1, run)).toBeCloseTo(2);
      const { u } = c.place(run, r);
      expect(dot(u, c.place(run).u)).toBeCloseTo(-1);
    }, 100, LAW_IDS[1]);
    expect(closed).toBeGreaterThan(100);
  });

  it("can follow one another in one rift", () => {
    const seen = new Set<string>();
    let asked = false;
    ride(tracks[4]!, 6, 14, (c, run, t) => {
      if (t > 4 && !asked) {
        asked = true;
        c.rule(LAW_IDS[2]!, run + 130);
      }
      seen.add(c.lawId(run));
      for (const s of c.stretches) if (s.a > run + 400) for (const th of s.things.slice(0, s.count)) expect(Number.isFinite(th.x + th.y)).toBe(true);
    }, 100, LAW_IDS[1]);
    expect([...seen]).toEqual(expect.arrayContaining([LAW_IDS[1], LAW_IDS[2]]));
  });
});

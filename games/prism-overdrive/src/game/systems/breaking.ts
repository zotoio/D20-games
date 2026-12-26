import type RAPIER from "@dimforge/rapier3d-compat";
import { GAINS, SMASH } from "../../content/tuning.ts";
import type { Craft } from "../craft.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

interface Target {
  kind: "crystal" | "barrier" | "pillar";
  s: number;
  x: number;
  /** Radius of a crystal, or half width of a barrier. */
  size: number;
  /** Null while it is broken. */
  collider: RAPIER.Collider | null;
  back: number;
  /** A barrier that has been hit too slowly once gives way the next time. */
  cracked: boolean;
}
export interface Shard {
  body: RAPIER.RigidBody;
  size: { x: number; y: number; z: number };
  /** Seconds left. */
  left: number;
  tint: number;
}

/** Things made to be driven through. Intact they are one collider. Broken they are a handful of loose bodies that soon go away. */
export class Breaking extends System {
  readonly targets: Target[];
  readonly shards: Shard[] = [];
  /** Broken by the player in this race. */
  score = 0;
  private readonly rng;

  constructor(race: Race) {
    super(race);
    this.rng = race.rng.fork("shards");
    const { crystals, barriers } = race.world.track.features;
    this.targets = [
      ...crystals.map((c): Target => ({ kind: "crystal", s: c.s, x: c.x, size: c.size, collider: null, back: 0, cracked: false })),
      ...barriers.map((b): Target => ({ kind: "barrier", s: b.s, x: b.x, size: b.half, collider: null, back: 0, cracked: false })),
    ];
    this.targets.forEach((t, i) => this.mend(t, i));
  }

  tick(dt: number): void {
    const { crafts, course, chart, bus } = this.race;
    this.targets.forEach((t, i) => {
      if (!t.collider) {
        if ((t.back -= dt) <= 0 && !crafts.some((c) => Math.abs(course.gap(c.s, t.s)) < 30)) this.mend(t, i);
        return;
      }
      if (t.kind !== "barrier" || course.covers(t.s)) return;
      // Decided before the physics step, so that something fast enough never feels the pane.
      for (const c of crafts) {
        const d = course.gap(c.s, t.s);
        if (d < -1 || d > c.ahead * dt + 3.2 || Math.abs(c.pose.x - t.x) > t.size + 1) continue;
        if (c.ahead > SMASH.barrierSpeed || c.boost.time > 0 || c.overdrive > 0 || (t.cracked && c.sore <= 0)) this.hit(c, i);
        else if (!t.cracked) {
          c.sore = 0.5;
          t.cracked = true;
          bus.emit("bounce", { craft: c, hard: c.ahead });
        }
        break;
      }
    });
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i]!;
      if ((s.left -= dt) > 0) continue;
      chart.world.removeRigidBody(s.body);
      this.shards.splice(i, 1);
    }
  }

  hit(craft: Craft, index: number): void {
    const t = this.targets[index]!;
    if (!t.collider) return;
    this.race.chart.remove(t.collider);
    t.collider = null;
    t.back = SMASH.respawn;
    t.cracked = false;
    const y = t.kind === "crystal" ? 1.2 : 2.4;
    this.burst(craft, t, y);
    craft.fill(t.kind === "crystal" ? GAINS.crystal : GAINS.barrier);
    if (craft.overdrive <= 0) craft.body.setLinvel({ ...craft.body.linvel(), z: craft.body.linvel().z * (1 - SMASH.crystalLoss) }, true);
    if (craft.player) this.score++;
    this.race.bus.emit("shatter", { craft, index, kind: t.kind, s: t.s, x: t.x, y });
  }

  private mend(t: Target, i: number): void {
    const { chart } = this.race;
    t.collider = t.kind === "crystal" ? chart.addCrystal(i, t.s, t.x, t.size) : chart.addBarrier(t.s, t.x, t.size);
  }

  /** Pieces, thrown on in the way the craft was going. */
  burst(craft: Craft, t: Pick<Target, "kind" | "s" | "x" | "size">, y: number): void {
    const { rng } = this;
    const { chart } = this.race;
    const v = craft.body.linvel();
    const n = t.kind === "barrier" ? SMASH.perBarrier : SMASH.perCrystal;
    for (let i = 0; i < n; i++) {
      if (this.shards.length >= SMASH.maxShards) chart.world.removeRigidBody(this.shards.shift()!.body);
      const wide = t.kind === "barrier" ? t.size * 0.9 : t.size * 0.5;
      const size = { x: rng.range(0.08, 0.3), y: rng.range(0.16, 0.62), z: rng.range(0.05, 0.2) };
      const body = chart.addShard(size, { x: t.x + rng.range(-wide, wide), y: y + rng.range(-0.8, 1.4), z: -t.s + rng.range(-0.3, 0.3) });
      const out = rng.range(4, 15);
      const a = rng.range(0, Math.PI * 2);
      body.setLinvel({ x: v.x * 0.5 + Math.cos(a) * out, y: rng.range(3, 13), z: v.z * rng.range(0.55, 0.98) + Math.sin(a) * out * 0.4 }, true);
      body.setAngvel({ x: rng.range(-11, 11), y: rng.range(-11, 11), z: rng.range(-11, 11) }, true);
      this.shards.push({ body, size, left: SMASH.shardLife * rng.range(0.7, 1), tint: rng.next() });
    }
  }
}

import { clamp, clamp01, damp, lerp } from "@demos/core";
import { poseLeg } from "../../../render/models/index.ts";
import type { Enemy } from "../enemy.ts";
import type { Chassis } from "./types.ts";
import { walk } from "./walk.ts";

export class Quadruped implements Chassis {
  readonly lift = 0;
  readonly probe = 0.9;
  readonly flies = false;
  private stride = 0;
  private readonly e: Enemy;

  constructor(e: Enemy) {
    this.e = e;
  }

  move(dt: number): void {
    walk(this.e, dt, 1);
  }

  pose(dt: number, fwd: number, side: number): void {
    const e = this.e;
    const j = e.rig.joints;
    this.stride += Math.hypot(fwd, side) * dt * 0.52;
    const moving = clamp01(Math.hypot(fwd, side) / 1.5);
    const crouch = e.state === "windup" ? 0.34 : e.leap > 0 ? -0.05 : e.state === "stunned" ? 0.4 : 0;
    const b = j.body!;
    const gallop = clamp01((Math.abs(fwd) - 4) / 5);
    b.position.y = damp(b.position.y, 0.98 - crouch + Math.sin(this.stride * Math.PI * 2) * 0.06 * moving, 14, dt);
    b.rotation.x = damp(b.rotation.x, e.leap > 0 ? clamp(e.vy * 0.06, -0.4, 0.4) : Math.sin(this.stride * Math.PI * 2) * 0.09 * gallop + (e.state === "windup" ? -0.12 : 0), 12, dt);
    b.rotation.z = damp(b.rotation.z, clamp(-side * 0.05, -0.3, 0.3), 8, dt);
    j.head!.rotation.y = e.state === "patrol" ? Math.sin(e.stateTime * 1.3 + e.seed) * 0.7 : 0;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      // Trot pairs diagonals; at speed the fronts and backs gather into a bound.
      const trot = i === 0 || i === 3 ? 0 : 1;
      const ph = lerp(trot, front ? 0 : 1, gallop) + (gallop > 0.5 ? (i % 2) * 0.12 : 0);
      const c = (this.stride * 2 + ph) * Math.PI;
      const z = -Math.sin(c) * lerp(0.26, 0.42, gallop) * moving + (e.leap > 0 ? (front ? -0.5 : 0.5) : 0);
      const lift = Math.max(0, Math.cos(c)) * 0.24 * moving + (e.leap > 0 ? 0.25 : 0);
      poseLeg(j[`hip${i}`]!, j[`knee${i}`]!, 0.55, 0.56, -(b.position.y - 0.02) + lift, z, front ? -1 : 1);
    }
  }
}

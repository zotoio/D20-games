import { clamp, clamp01, damp, lerp, wrapAngle } from "@demos/core";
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

  pose(dt: number, fwd: number, side: number, aimPitch: number): void {
    const e = this.e;
    const j = e.rig.joints;
    this.stride += Math.hypot(fwd, side) * dt * 0.52;
    const moving = clamp01(Math.hypot(fwd, side) / 1.5);
    const crouch = e.state === "windup" ? 0.34 : e.leap > 0 ? -0.05 : e.state === "stunned" ? 0.4 : 0;
    const b = j.body!;
    const gallop = clamp01((Math.abs(fwd) - 4) / 5);
    b.position.y = damp(b.position.y, 0.98 - crouch + Math.sin(this.stride * Math.PI * 2) * 0.065 * moving - e.flinch * 0.08, 14, dt);
    b.rotation.x = damp(b.rotation.x, (e.leap > 0 ? clamp(e.vy * 0.06, -0.4, 0.4) : Math.sin(this.stride * Math.PI * 2) * 0.1 * gallop + (e.state === "windup" ? -0.14 : 0)) - e.flinch * 0.2, 12, dt);
    b.rotation.z = damp(b.rotation.z, clamp(-side * 0.055, -0.32, 0.32) + e.flinch * e.flinchDir * 0.28, 9, dt);
    let headYaw = 0;
    if (e.state === "patrol") headYaw = Math.sin(e.stateTime * 1.3 + e.seed) * 0.72;
    else if (e.target) headYaw = clamp(wrapAngle(Math.atan2(-(e.target.x - e.x), -(e.target.z - e.z)) - e.yaw), -0.65, 0.65);
    j.head!.rotation.y = damp(j.head!.rotation.y, headYaw, 9, dt);
    j.head!.rotation.x = damp(j.head!.rotation.x, clamp(aimPitch * 0.45, -0.3, 0.35), 9, dt);
    // Articulated whip-antenna tail sways for balance and arches aggressively on windup pounce.
    if (j.tail) {
      const tailPitch = e.state === "stunned" ? -0.45 : e.state === "windup" ? 0.45 : Math.sin(this.stride * Math.PI * 2) * 0.22 * moving + 0.08;
      const tailYaw = Math.cos(this.stride * Math.PI) * 0.28 * moving + clamp(side * 0.06, -0.3, 0.3);
      j.tail.rotation.x = damp(j.tail.rotation.x, tailPitch, 10, dt);
      j.tail.rotation.y = damp(j.tail.rotation.y, tailYaw, 10, dt);
    }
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

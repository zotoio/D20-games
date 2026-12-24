import { clamp01, damp } from "@demos/core";
import { poseLeg } from "../../../render/models/index.ts";
import type { Enemy } from "../enemy.ts";
import type { Chassis } from "./types.ts";
import { walk } from "./walk.ts";

export class Biped implements Chassis {
  readonly lift = 0;
  readonly probe = 0.9;
  readonly flies = false;
  private stride = 0;
  private readonly e: Enemy;

  constructor(e: Enemy) {
    this.e = e;
  }

  move(dt: number): void {
    walk(this.e, dt, 0.7);
  }

  pose(dt: number, fwd: number, side: number, aimPitch: number): void {
    const e = this.e;
    const j = e.rig.joints;
    this.stride += (Math.abs(fwd) + Math.abs(side) * 0.7) * dt * 0.62;
    const moving = clamp01(Math.hypot(fwd, side) / 1.2);
    const dir = fwd < -0.2 ? -1 : 1;
    const slump = e.state === "stunned" ? 0.35 : 0;
    j.hips!.position.y = 1.75 - 0.1 - slump - Math.abs(Math.sin(this.stride * Math.PI)) * 0.07 * moving;
    j.hips!.rotation.z = Math.sin(this.stride * Math.PI) * 0.045 * moving;
    for (const [n, ph] of [["L", 0], ["R", 1]] as const) {
      const c = (this.stride + ph) * Math.PI;
      const z = -Math.sin(c) * 0.62 * moving * dir;
      const lift = Math.max(0, Math.cos(c)) * 0.42 * moving;
      poseLeg(j[`hip${n}`]!, j[`knee${n}`]!, 0.86, 0.92, -(j.hips!.position.y - 0.05) + lift, z, -1);
      const step = Math.floor(this.stride + ph);
      const key = `step${n}`;
      if (e.rig.root.userData[key] !== step && step % 2 === 0 && moving > 0.5) e.ev.sound("stomp", e, 0.8);
      e.rig.root.userData[key] = step;
    }
    j.torso!.rotation.x = damp(j.torso!.rotation.x, slump * 0.8 - aimPitch * 0.4, 6, dt);
    j.head!.rotation.y = e.state === "patrol" ? Math.sin(e.stateTime * 0.7 + e.seed) * 0.6 : damp(j.head!.rotation.y, 0, 6, dt);
    const raise = e.state === "stunned" ? 0.5 : 0;
    j.armR!.rotation.x = damp(j.armR!.rotation.x, aimPitch * 0.7 - raise + (e.state === "strike" ? Math.random() * 0.03 : 0), 9, dt);
    j.armL!.rotation.x = damp(j.armL!.rotation.x, Math.sin(this.stride * Math.PI) * 0.25 * moving, 6, dt);
  }
}

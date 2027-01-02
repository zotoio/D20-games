import { clamp, clamp01, damp, wrapAngle } from "@demos/core";
import { Spring1D } from "@demos/render";
import { poseLeg } from "../../../render/models/index.ts";
import type { Enemy } from "../enemy.ts";
import type { Chassis } from "./types.ts";
import { walk } from "./walk.ts";

export class Biped implements Chassis {
  readonly lift = 0;
  readonly probe = 0.9;
  readonly flies = false;
  private stride = 0;
  private barrelSpeed = 0;
  private readonly stompDip = new Spring1D(0);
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
    const stepSin = Math.sin(this.stride * Math.PI);
    const dip = clamp(this.stompDip.step(0, dt, 15, 0.52), -0.18, 0.08);
    j.hips!.position.y = 1.75 - 0.1 - slump - Math.abs(stepSin) * 0.08 * moving - e.flinch * 0.06 + dip;
    j.hips!.rotation.z = stepSin * 0.062 * moving + clamp(-side * 0.015, -0.06, 0.06);
    for (const [n, ph] of [["L", 0], ["R", 1]] as const) {
      const c = (this.stride + ph) * Math.PI;
      const z = -Math.sin(c) * 0.62 * moving * dir;
      const lift = Math.max(0, Math.cos(c)) * 0.42 * moving;
      poseLeg(j[`hip${n}`]!, j[`knee${n}`]!, 0.86, 0.92, -(j.hips!.position.y - 0.05) + lift, z, -1);
      const step = Math.floor(this.stride + ph);
      const key = `step${n}`;
      if (e.rig.root.userData[key] !== step && step % 2 === 0 && moving > 0.5) {
        e.ev.sound("stomp", e, 0.8);
        this.stompDip.impulse(-1.4);
      }
      e.rig.root.userData[key] = step;
    }
    // Torso leans into movement, counter-twists with heavy stride, and recoils on hit flinch.
    const wantTorsoX = slump * 0.8 - aimPitch * 0.42 + moving * 0.08 * dir - e.flinch * 0.88;
    const wantTorsoY = -stepSin * 0.08 * moving + e.flinch * e.flinchDir * 0.62;
    const flinchRate = e.flinch > 0.18 ? 20 : 8;
    j.torso!.rotation.x = damp(j.torso!.rotation.x, wantTorsoX, flinchRate, dt);
    j.torso!.rotation.y = damp(j.torso!.rotation.y, wantTorsoY, flinchRate, dt);
    // Head & rangefinder sweep on patrol or track active target yaw.
    let headWant = 0;
    if (e.state === "patrol") headWant = Math.sin(e.stateTime * 0.7 + e.seed) * 0.62;
    else if (e.target) headWant = clamp(wrapAngle(Math.atan2(-(e.target.x - e.x), -(e.target.z - e.z)) - e.yaw), -0.55, 0.55);
    j.head!.rotation.y = damp(j.head!.rotation.y, headWant, 7, dt);
    j.head!.rotation.x = damp(j.head!.rotation.x, clamp(aimPitch * 0.45, -0.35, 0.35), 7, dt);
    // Rotary cannon right arm + spinning 4-barrel cluster during windup/strike.
    const raise = e.state === "stunned" ? 0.52 : 0;
    const fireKick = e.state === "strike" ? (Math.sin(e.stateTime * 65) * 0.035 + 0.03) : 0;
    j.armR!.rotation.x = damp(j.armR!.rotation.x, aimPitch * 0.72 - raise + fireKick - e.flinch * 0.12, 10, dt);
    const spinWant = e.state === "strike" ? 30 : e.state === "windup" ? 20 : e.state === "combat" ? 3.5 : 0;
    this.barrelSpeed = damp(this.barrelSpeed, spinWant, 5, dt);
    if (j.barrel) j.barrel.rotation.z += this.barrelSpeed * dt;
    // Articulated siege claw left arm & elbow.
    j.armL!.rotation.x = damp(j.armL!.rotation.x, stepSin * 0.28 * moving - (e.state === "combat" || e.state === "chase" ? 0.22 : 0) + e.flinch * 0.18, 7, dt);
    if (j.foreL) j.foreL.rotation.x = damp(j.foreL.rotation.x, e.state === "stunned" ? 0.15 : e.state === "windup" || e.state === "strike" ? -0.55 : -0.28 - moving * 0.14, 7, dt);
  }
}

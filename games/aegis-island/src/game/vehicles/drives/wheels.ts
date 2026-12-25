import { clamp, clamp01, damp, lerp } from "@demos/core";
import { SEA_LEVEL } from "../../../world/types.ts";
import type { Drive } from "./types.ts";

const WHEEL_RADIUS = 0.48;

export const wheels: Drive = {
  floats: false,
  parks: true,
  sag: 0,
  reach: 0.2,

  support: (v, x, z, y) => v.stage.collision.groundAt(x, z, y, 1.15),
  grip: (v) => v.combat.grip,
  bite: (fwd, top) => clamp(fwd / 6, -1, 1) * lerp(1, 0.55, clamp01(Math.abs(fwd) / top)),

  settle(v, floor, dt) {
    const y0 = v.y;
    v.y += v.vy * dt;
    if (v.y > floor + 0.02) {
      v.grounded = v.y - floor < 0.16;
      return;
    }
    const hard = -v.vy;
    v.y = damp(v.y, floor, 26, dt);
    if (v.y < floor - 0.35) v.y = floor - 0.35;
    const climb = (v.y - y0) / dt;
    if (!v.grounded && hard > 5) {
      v.squat = Math.min(1, hard / 14);
      v.ev.sound("suspension", v, clamp01(hard / 14));
    }
    v.vy = clamp(climb, -14, 12);
    v.grounded = true;
  },

  wade(v, dt) {
    const depth = SEA_LEVEL - v.y;
    if (depth <= 0.7 || v.stage.collision.inCave(v.x, v.y + 0.5, v.z)) return;
    const k = clamp01((depth - 0.7) / 1);
    v.vx = damp(v.vx, 0, 3.4 * k, dt);
    v.vz = damp(v.vz, 0, 3.4 * k, dt);
    if (depth > 2) v.hp -= 24 * dt;
    if (v.hp <= 0) v.wreck(null);
  },

  pose(v, dt) {
    const j = v.rig.joints;
    const fwd = v.forwardSpeed;
    v.spin -= (fwd / WHEEL_RADIUS) * dt;
    const k = 1 - Math.exp(-dt * 8);
    const wantRoll = clamp(v.yawRate * fwd * 0.0052, -0.11, 0.11);
    const wantPitch = clamp(v.throttle * 0.036 + (v.boosting ? 0.03 : 0) - (v.braking ? 0.045 : 0), -0.075, 0.075);
    j.body!.rotation.z += (wantRoll - j.body!.rotation.z) * k;
    j.body!.rotation.x += (wantPitch - j.body!.rotation.x) * k;
    j.body!.position.y = -v.squat * 0.15;
    const bumpAmp = clamp01(Math.abs(fwd) / 14) * (v.grounded ? 0.032 : 0);
    for (let w = 0; w < 4; w++) {
      const side = w % 2 === 0 ? -1 : 1;
      const front = w < 2 ? 1 : -1;
      const compress = clamp(v.squat * 0.14 - side * j.body!.rotation.z * 0.55 - front * j.body!.rotation.x * 0.55 + Math.sin(v.spin * 0.65 + w * 1.7) * bumpAmp, -0.08, 0.16);
      j[`spin${w}`]!.rotation.x = v.spin;
      const hub = j[`wheel${w}`]!;
      hub.position.y = 0.48 + compress;
      if (w < 2) hub.rotation.y = -v.steer * 0.52;
      const arm = j[`susp${w}`];
      if (arm) arm.rotation.z = side * (compress * 1.35);
    }
    j.steer!.rotation.y = -v.steer * 1.45;
    if (j.boostFx) {
      j.boostFx.visible = v.boosting;
      if (v.boosting) {
        const flick = 0.85 + Math.sin(performance.now() * 0.055) * 0.25;
        j.boostFx.scale.set(1, 1, flick);
      }
    }
  },
};

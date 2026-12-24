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
    for (let w = 0; w < 4; w++) {
      j[`spin${w}`]!.rotation.x = v.spin;
      if (w < 2) j[`wheel${w}`]!.rotation.y = -v.steer * 0.5;
    }
    j.steer!.rotation.y = -v.steer * 1.4;
    const k = 1 - Math.exp(-dt * 8);
    j.body!.rotation.z += (clamp(v.yawRate * fwd * 0.0045, -0.09, 0.09) - j.body!.rotation.z) * k;
    j.body!.rotation.x += (clamp(v.throttle * 0.03, -0.05, 0.05) - j.body!.rotation.x) * k;
    j.body!.position.y = -v.squat * 0.14;
  },
};

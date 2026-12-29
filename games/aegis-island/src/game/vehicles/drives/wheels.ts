import { clamp, clamp01, damp, lerp } from "@demos/core";
import { stepWheelSuspension, type WheelSuspensionParams } from "../../../world/physics.ts";
import { SEA_LEVEL } from "../../../world/types.ts";
import { GRAVITY, type Drive } from "./types.ts";

const WHEEL_RADIUS = 0.48;
const SUSP_PARAMS: WheelSuspensionParams = {
  restLength: 0.44,
  maxCompression: 0.36,
  // Equilibrium compression = restLength * 0.5 = 0.22 m => stiffness ≈ GRAVITY / 0.22 sits flush on ground.
  stiffness: GRAVITY / 0.22,
  dampCompress: 14,
  dampRebound: 22,
  antiRoll: 28,
  gravity: GRAVITY,
};

export const wheels: Drive = {
  floats: false,
  parks: true,
  sag: 0,
  reach: 0.25,

  support: (v, x, z, y) => v.stage.collision.groundAt(x, z, y, 1.15),
  grip: (v) => v.combat.grip,
  bite: (fwd, top) => clamp(fwd / 5.5, -1, 1) * lerp(1, 0.58, clamp01(Math.abs(fwd) / top)),

  settle(v, wheelGroundY, dt) {
    const centerGroundY = v.stage.collision.groundAt(v.x, v.z, v.y + this.reach, 1.15);
    const out = stepWheelSuspension(
      SUSP_PARAMS,
      v.wheelSusp,
      v.y,
      v.vy,
      wheelGroundY,
      v.def.half,
      0.98,
      dt,
      v.pitch,
      v.roll,
      centerGroundY,
      v.speed,
    );
    v.y = out.nextY;
    v.vy = out.nextVy;
    v.grounded = out.grounded;
    v.pitchTarget = out.pitchTarget;
    v.rollTarget = out.rollTarget;
    if (v.wheelSusp.landImpact > 2.2 || v.wheelSusp.bottomOutImpact > 4) {
      const hard = Math.max(v.wheelSusp.bottomOutImpact, v.wheelSusp.landImpact);
      v.squat = Math.min(1, Math.max(v.squat, hard / 8));
      v.landDip = Math.min(1, Math.max(v.landDip, hard / 9));
      if (hard > 4) v.ev.sound(hard > 11 ? "suspension-bottom" : "suspension", v, clamp01(hard / 14));
    }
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

  pose(v, _dt) {
    const j = v.rig.joints;
    // All spring/wheel/timer math runs inside the fixed 120 Hz step; pose only applies state.
    j.body!.rotation.z = v.bodyRoll;
    j.body!.rotation.x = v.bodyPitch;
    // Full squat drops the body ~12 cm so a hard landing reads at chase distance.
    j.body!.position.y = v.bodyHeave - v.squat * 0.12;
    const fwd = v.forwardSpeed;
    const bumpAmp = clamp01(Math.abs(fwd) / 14) * (v.grounded ? 0.025 : 0);
    for (let w = 0; w < 4; w++) {
      const side = w % 2 === 0 ? -1 : 1;
      const front = w < 2 ? 1 : -1;
      const physComp = (v.wheelSusp.compression[w] ?? 0) * 0.45;
      const compress = clamp(
        physComp + v.squat * 0.12 - side * j.body!.rotation.z * 0.5 - front * j.body!.rotation.x * 0.5 + Math.sin(v.spin * 0.65 + w * 1.7) * bumpAmp,
        -0.1,
        0.22,
      );
      j[`spin${w}`]!.rotation.x = v.spin;
      const hub = j[`wheel${w}`]!;
      hub.position.y = WHEEL_RADIUS + compress;
      if (w < 2) hub.rotation.y = -v.steer * 0.52;
      const arm = j[`susp${w}`];
      if (arm) arm.rotation.z = side * (compress * 1.35);
    }
    j.steer!.rotation.y = -v.steer * 1.45;
    if (j.boostFx) {
      j.boostFx.visible = v.boosting;
      if (v.boosting) {
        const flick = 0.85 + Math.sin(v.simTime * 55) * 0.25;
        j.boostFx.scale.set(1, 1, flick);
      }
    }
  },
};

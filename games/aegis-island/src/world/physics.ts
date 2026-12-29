import { clamp, clamp01 } from "@demos/core";
import type { CollisionWorld, MoveBody } from "./collision.ts";
import { terrainNormal } from "./sample.ts";

/** Fixed physics timestep: 120 Hz substeps decoupled from render refresh rate. */
export const PHYSICS_HZ = 120;
export const PHYSICS_DT = 1 / PHYSICS_HZ;
export const PHYSICS_MAX_FRAME = 0.1;

/**
 * Deterministic fixed-timestep accumulator.
 * Rendering at 30, 60, or 144 Hz executes the exact same 120 Hz simulation steps.
 */
export class PhysicsLoop {
  readonly fixedDt: number;
  readonly maxFrame: number;
  private acc = 0;
  stepsRun = 0;

  constructor(fixedDt = PHYSICS_DT, maxFrame = PHYSICS_MAX_FRAME) {
    this.fixedDt = fixedDt;
    this.maxFrame = maxFrame;
  }

  /** Advances physics in fixed substeps and returns interpolation alpha in [0, 1). */
  advance(frameDt: number, step: (dt: number) => void): number {
    this.acc += Math.min(Math.max(frameDt, 0), this.maxFrame);
    let ran = 0;
    while (this.acc >= this.fixedDt - 1e-9) {
      step(this.fixedDt);
      this.acc = Math.max(0, this.acc - this.fixedDt);
      ran++;
      if (ran >= 24) {
        this.acc = 0;
        break;
      }
    }
    this.stepsRun += ran;
    return clamp01(this.acc / this.fixedDt);
  }

  reset(): void {
    this.acc = 0;
  }
}

export interface SweepResult {
  x: number;
  z: number;
  hit: boolean;
  /** Outward surface normal (XZ) of the first/strongest contact, normalised when hit=true. */
  nx: number;
  nz: number;
  /** Total penetration resolved across substeps. */
  push: number;
  /** Fraction of movement travelled before first hit (0..1). */
  toi: number;
}

/**
 * Continuous / swept horizontal movement against static world colliders.
 * Sub-steps any displacement larger than `min(radius * 0.4, 0.18)` so even max-speed
 * impacts into razor-thin walls cannot tunnel.
 */
export function sweepBody(
  col: CollisionWorld,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dz: number,
  radius: number,
  height: number,
  step = 0.5,
): SweepResult {
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-7) {
    const p: MoveBody = { x: ox, y: oy, z: oz };
    const push = col.resolve(p, radius, height, step);
    const rx = p.x - ox;
    const rz = p.z - oz;
    const rl = Math.hypot(rx, rz);
    return {
      x: p.x,
      z: p.z,
      hit: push > 1e-5,
      nx: rl > 1e-6 ? rx / rl : 0,
      nz: rl > 1e-6 ? rz / rl : 0,
      push,
      toi: push > 1e-5 ? 0 : 1,
    };
  }

  const maxStep = Math.max(0.05, Math.min(radius * 0.4, 0.18));
  const steps = Math.max(1, Math.ceil(dist / maxStep));
  let sx = dx / steps;
  let sz = dz / steps;

  const p: MoveBody = { x: ox, y: oy, z: oz };
  const separation = 0.005;
  let totalPush = 0;
  let hit = false;
  let nx = 0;
  let nz = 0;
  let toi = 1;

  for (let i = 1; i <= steps; i++) {
    p.x += sx;
    p.z += sz;
    const ax = p.x;
    const az = p.z;
    const push = col.resolve(p, radius, height, step);
    if (push > 1e-5) {
      const rx = p.x - ax;
      const rz = p.z - az;
      const rl = Math.hypot(rx, rz);
      if (!hit) {
        hit = true;
        toi = (i - 1) / steps;
      }
      if (rl > 1e-6) {
        nx = rx / rl;
        nz = rz / rl;
        // Small outward separation prevents re-embedding into the collider on the next tick.
        p.x += nx * separation;
        p.z += nz * separation;
        // Slide the remaining displacement along the contact tangent instead of stopping dead.
        const sn = sx * nx + sz * nz;
        if (sn < 0) {
          sx -= nx * sn;
          sz -= nz * sn;
        }
      }
      totalPush = Math.max(totalPush, push);
    }
  }

  return { x: p.x, z: p.z, hit, nx, nz, push: totalPush, toi };
}

/** Smooth Pacejka-inspired lateral/longitudinal tyre slip curve (returns normalized force in [0, 1]). */
export function tyreSlipCurve(slip: number, peakSlip = 0.22): number {
  const a = Math.abs(slip);
  if (a < 1e-6) return 0;
  const u = a / Math.max(0.05, peakSlip);
  // Rapid linear ramp to peak at u=1, then gentle falloff preserving drift feel.
  const norm = u <= 1 ? Math.sin(u * Math.PI * 0.5) : 1 / (1 + 0.14 * (u - 1));
  return Math.sign(slip) * clamp(norm, -1, 1);
}

/** Dynamic per-wheel normal load fractions with longitudinal & lateral weight transfer. */
export function computeWheelLoads(
  accelFwd: number,
  accelLat: number,
  cgHeight: number,
  wheelbase: number,
  trackWidth: number,
  gravity: number,
): [number, number, number, number] {
  // Normalized transfer relative to 1.0 total mass (0.25 per wheel at rest).
  const longT = clamp((accelFwd * cgHeight) / Math.max(0.5, wheelbase * gravity), -0.18, 0.18);
  const latT = clamp((accelLat * cgHeight) / Math.max(0.5, trackWidth * gravity), -0.18, 0.18);
  // Order: FL (0), FR (1), RL (2), RR (3)
  const fl = clamp(0.25 - longT * 0.5 - latT * 0.5, 0.04, 0.55);
  const fr = clamp(0.25 - longT * 0.5 + latT * 0.5, 0.04, 0.55);
  const rl = clamp(0.25 + longT * 0.5 - latT * 0.5, 0.04, 0.55);
  const rr = clamp(0.25 + longT * 0.5 + latT * 0.5, 0.04, 0.55);
  const sum = fl + fr + rl + rr;
  return [fl / sum, fr / sum, rl / sum, rr / sum];
}

export interface WheelSuspensionParams {
  readonly restLength: number;
  readonly maxCompression: number;
  /** Spring stiffness (s^-2 effective per mass). */
  readonly stiffness: number;
  /** Compression damper (s^-1). */
  readonly dampCompress: number;
  /** Rebound damper (s^-1), slightly higher for planted landings. */
  readonly dampRebound: number;
  /** Anti-roll stiffness coupling left/right wheel compression. */
  readonly antiRoll: number;
  readonly gravity: number;
}

export interface WheelSuspensionState {
  /** Per-wheel compression in metres (0 = fully extended, maxCompression = bump stop). */
  compression: [number, number, number, number];
  /** Per-wheel compression velocity (m/s). */
  compVel: [number, number, number, number];
  /** Per-wheel ground contact flags. */
  grounded: [boolean, boolean, boolean, boolean];
  /** Last ground height under each wheel. */
  contactY: [number, number, number, number];
  /** Total heave offset (m), pitch (rad), roll (rad) from spring dynamics. */
  heave: number;
  pitch: number;
  roll: number;
  /** Impact speed (m/s) if a wheel bottomed out this step, else 0. */
  bottomOutImpact: number;
  /** Landing impact speed (m/s) when transitioning from airborne to grounded. */
  landImpact: number;
  /** Seconds spent with no wheel contact; used to ramp airborne gravity. */
  airTime: number;
}

export function createWheelSuspensionState(): WheelSuspensionState {
  return {
    compression: [0, 0, 0, 0],
    compVel: [0, 0, 0, 0],
    grounded: [true, true, true, true],
    contactY: [0, 0, 0, 0],
    heave: 0,
    pitch: 0,
    roll: 0,
    bottomOutImpact: 0,
    landImpact: 0,
    airTime: 0,
  };
}

/**
 * 4-wheel raycast spring-damper + anti-roll bar solver.
 * Corners order: 0=FL, 1=FR, 2=RL, 3=RR.
 */
export function stepWheelSuspension(
  params: WheelSuspensionParams,
  st: WheelSuspensionState,
  y: number,
  vy: number,
  wheelGroundY: readonly [number, number, number, number],
  halfWheelbase: number,
  halfTrack: number,
  dt: number,
  pitch = st.pitch,
  roll = st.roll,
  centerGroundY?: number,
  /** Horizontal speed (m/s); used only for airborne aerodynamic downforce. */
  speed = 0,
): { nextY: number; nextVy: number; grounded: boolean; pitchTarget: number; rollTarget: number } {
  const wasGrounded = st.grounded[0] || st.grounded[1] || st.grounded[2] || st.grounded[3];
  st.bottomOutImpact = 0;
  st.landImpact = 0;

  let accelY = -params.gravity;
  let contactCount = 0;
  const sinPitch = Math.sin(pitch);
  const sinRoll = Math.sin(roll);

  // Compute wheel compressions against each tilted wheel mount height on the chassis plane.
  const prevComp: [number, number, number, number] = [...st.compression];
  const rawForces: [number, number, number, number] = [0, 0, 0, 0];

  for (let w = 0; w < 4; w++) {
    const gy = wheelGroundY[w]!;
    st.contactY[w] = gy;
    const frontSign = w < 2 ? 1 : -1;
    const rightSign = w % 2 === 0 ? -1 : 1;
    const mountY = y + frontSign * halfWheelbase * sinPitch + rightSign * halfTrack * sinRoll;
    const rawComp = gy - mountY;
    const hit = rawComp > -params.restLength;
    st.grounded[w] = hit;
    if (!hit) {
      st.compression[w] = 0;
      st.compVel[w] = dt > 1e-6 ? (0 - prevComp[w]!) / dt : 0;
      continue;
    }
    contactCount++;
    const clampedComp = clamp(rawComp + params.restLength * 0.5, 0, params.maxCompression);
    const vel = dt > 1e-6 ? (clampedComp - prevComp[w]!) / dt : 0;
    st.compression[w] = clampedComp;
    st.compVel[w] = clamp(vel, -18, 18);

    const springF = clampedComp * params.stiffness;
    const damper = vel >= 0 ? params.dampCompress : params.dampRebound;
    // Clamp damping contribution so extreme velocities stay stable and never explode.
    const dampF = clamp(vel * damper, -params.gravity * 1.4, params.gravity * 2.2);
    rawForces[w] = Math.max(0, springF + dampF);

    if (clampedComp >= params.maxCompression - 0.005 && -vy > 3.5) {
      st.bottomOutImpact = Math.max(st.bottomOutImpact, -vy);
    }
  }

  // Anti-roll bar force transfers load between left and right wheels on each axle.
  const arbF = (st.compression[0] - st.compression[1]) * params.antiRoll;
  const arbR = (st.compression[2] - st.compression[3]) * params.antiRoll;
  rawForces[0] = Math.max(0, rawForces[0] + arbF);
  rawForces[1] = Math.max(0, rawForces[1] - arbF);
  rawForces[2] = Math.max(0, rawForces[2] + arbR);
  rawForces[3] = Math.max(0, rawForces[3] - arbR);

  const avgSupport = (rawForces[0] + rawForces[1] + rawForces[2] + rawForces[3]) * 0.25;
  accelY += avgSupport;

  // Airborne: speed downforce plus a short gravity ramp. Small hops stay light;
  // a long cliff drop keeps accelerating so ~30 m of air does not read as a float.
  if (contactCount === 0) {
    st.airTime += dt;
    const ramp = clamp01((st.airTime - 0.14) / 0.62);
    const extraG = params.gravity * (0.30 + 0.42 * ramp);
    const downforce = params.gravity * (0.28 + 0.62 * clamp01(speed / 20));
    accelY -= extraG + downforce;
  } else {
    st.airTime = 0;
  }

  let nextVy = clamp(vy + accelY * dt, -56, 14);
  let nextY = y + nextVy * dt;

  // Soft suspension travel below the wheel plane; hard floor still blocks belly penetration.
  const avgGround = (wheelGroundY[0] + wheelGroundY[1] + wheelGroundY[2] + wheelGroundY[3]) * 0.25;
  const softFloor = avgGround - params.maxCompression * 0.55;
  const hardFloor =
    centerGroundY !== undefined ? Math.max(softFloor, centerGroundY - 0.02) : softFloor;
  let hitBumpStop = false;
  if (nextY <= hardFloor) {
    hitBumpStop = true;
    if (!wasGrounded && -vy > 2.2) {
      st.landImpact = -vy;
    }
    nextY = hardFloor;
    // Short springy rebound after a hard plant — never invent upward climb KE.
    if (nextVy < 0) {
      const restitution = clamp(0.14 - 0.0022 * -nextVy, 0.05, 0.14);
      nextVy = Math.min(-nextVy * restitution, 1.8);
    } else {
      nextVy = 0;
    }
    // Snap wheel compressions toward bump-stop so touchdown reads as planted squash.
    if (st.landImpact > 0) {
      const squash = clamp(st.landImpact / 18, 0.35, 1);
      for (let w = 0; w < 4; w++) {
        st.compression[w] = Math.max(st.compression[w]!, params.maxCompression * squash);
        st.grounded[w] = true;
      }
    }
    contactCount = Math.max(contactCount, 2);
  } else if (contactCount > 0 && !wasGrounded && -vy > 2.5) {
    st.landImpact = -vy;
  }

  const grounded = hitBumpStop || contactCount > 0;

  // When resting calmly near equilibrium ride height, snap tiny residual spring velocity cleanly to 0.
  if (grounded && Math.abs(nextVy) < 0.08 && Math.abs(nextY - avgGround) < 0.06) {
    nextY = avgGround;
    nextVy = 0;
  }

  // Geometric pitch/roll targets from wheel contact heights + suspension differential.
  const frontY = (wheelGroundY[0] + wheelGroundY[1]) * 0.5;
  const rearY = (wheelGroundY[2] + wheelGroundY[3]) * 0.5;
  const leftY = (wheelGroundY[0] + wheelGroundY[2]) * 0.5;
  const rightY = (wheelGroundY[1] + wheelGroundY[3]) * 0.5;
  const pitchTarget = Math.atan2(frontY - rearY, Math.max(0.5, halfWheelbase * 2));
  const rollTarget = Math.atan2(rightY - leftY, Math.max(0.5, halfTrack * 2));

  st.pitch = pitchTarget;
  st.roll = rollTarget;
  st.heave = clamp(nextY - avgGround, -params.maxCompression * 0.55, 0.22);
  return { nextY, nextVy, grounded, pitchTarget, rollTarget };
}

/**
 * Resolves a character capsule being pushed by a moving oriented vehicle hull.
 * Returns true if pushed.
 */
export function resolveCapsuleVsVehicle(
  body: MoveBody & { vx: number; vz: number },
  bodyRadius: number,
  bodyHeight: number,
  veh: { x: number; y: number; z: number; yaw: number; vx: number; vz: number; halfW: number; halfL: number; height: number },
): boolean {
  if (body.y > veh.y + veh.height || body.y + bodyHeight < veh.y) return false;
  const dx = body.x - veh.x;
  const dz = body.z - veh.z;
  const cos = Math.cos(veh.yaw);
  const sin = Math.sin(veh.yaw);
  // Local vehicle frame: +X right, +Z back
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const cx = clamp(lx, -veh.halfW, veh.halfW);
  const cz = clamp(lz, -veh.halfL, veh.halfL);
  let ox = lx - cx;
  let oz = lz - cz;
  const d2 = ox * ox + oz * oz;
  if (d2 >= bodyRadius * bodyRadius) return false;
  let amount: number;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    ox /= d;
    oz /= d;
    amount = bodyRadius - d;
  } else {
    const px = veh.halfW - Math.abs(lx);
    const pz = veh.halfL - Math.abs(lz);
    if (px < pz) {
      ox = lx < 0 ? -1 : 1;
      oz = 0;
      amount = px + bodyRadius;
    } else {
      ox = 0;
      oz = lz < 0 ? -1 : 1;
      amount = pz + bodyRadius;
    }
  }
  const wx = ox * cos + oz * sin;
  const wz = -ox * sin + oz * cos;
  body.x += wx * amount;
  body.z += wz * amount;
  // Transfer outward normal push velocity from vehicle to capsule.
  const vDotN = (veh.vx - body.vx) * wx + (veh.vz - body.vz) * wz;
  if (vDotN > 0) {
    body.vx += wx * vDotN * 1.15;
    body.vz += wz * vDotN * 1.15;
  }
  return true;
}

export interface CapsuleMoveParams {
  readonly radius: number;
  readonly height: number;
  readonly maxStepHeight: number;
  /** Minimum normal.y considered walkable (cos(48°) ≈ 0.669). */
  readonly maxSlopeCos: number;
  readonly groundSnap: number;
  readonly onStructure: boolean;
}

export interface CapsuleMoveResult {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly grounded: boolean;
  readonly stepDelta: number;
  readonly hitWall: boolean;
  readonly onSteepSlope: boolean;
}

/**
 * Pure kinematic capsule character step:
 * - swept horizontal collision (no tunnelling at any speed)
 * - clean step-up up to `maxStepHeight`
 * - slope limit with smooth tangent sliding on steep slopes (no jitter bounce)
 * - zero sliding on gentle slopes when idle
 * - jitter-free ground snapping with `vy = 0` at rest
 */
export function stepCapsuleHorizontalAndGround(
  col: CollisionWorld,
  ox: number,
  oy: number,
  oz: number,
  vx: number,
  vy: number,
  vz: number,
  wasGrounded: boolean,
  swimming: boolean,
  dt: number,
  params: CapsuleMoveParams,
): CapsuleMoveResult {
  const dx = vx * dt;
  const dz = vz * dt;
  const swept = sweepBody(col, ox, oy, oz, dx, dz, params.radius, params.height, params.maxStepHeight);

  let nx = swept.x;
  let nz = swept.z;
  let nvx = vx;
  let nvz = vz;
  if (swept.hit) {
    // Project velocity onto contact tangent so player slides smoothly along walls without sticking.
    const vn = nvx * swept.nx + nvz * swept.nz;
    if (vn < 0) {
      nvx -= swept.nx * vn;
      nvz -= swept.nz * vn;
    }
  }

  let g = col.groundAt(nx, nz, oy, params.maxStepHeight);
  let onSteepSlope = false;

  // Slope check on terrain (structures/stairs bypass terrain normal check).
  const inCave = col.inCave(nx, oy + 0.5, nz);
  if (!swimming && !inCave && !params.onStructure) {
    const n = terrainNormal(col.world.height, nx, nz);
    const climbs = (nx - ox) * n.x + (nz - oz) * n.z < -1e-6;
    if (n.y < params.maxSlopeCos && g > oy - 0.15) {
      onSteepSlope = true;
      if (climbs) {
        // Project horizontal movement onto the contour tangent (cancel uphill component smoothly).
        const hLen = Math.hypot(n.x, n.z);
        if (hLen > 1e-5) {
          const ux = n.x / hLen;
          const uz = n.z / hLen;
          const moveInto = (nx - ox) * ux + (nz - oz) * uz;
          if (moveInto < 0) {
            nx -= ux * moveInto;
            nz -= uz * moveInto;
          }
          const vInto = nvx * ux + nvz * uz;
          if (vInto < 0) {
            nvx -= ux * vInto;
            nvz -= uz * vInto;
          }
          // Subtle downhill slide when standing on a steep cliff.
          if (wasGrounded) {
            const slide = (params.maxSlopeCos - n.y) * 9.5;
            nvx += ux * slide * dt;
            nvz += uz * slide * dt;
          }
        }
        g = col.groundAt(nx, nz, oy, params.maxStepHeight);
      }
    }
  }

  let ny = oy + vy * dt;
  let nvy = vy;
  let grounded = false;
  let stepDelta = 0;

  const snap = wasGrounded && vy <= 0.1 && !swimming && !onSteepSlope ? params.groundSnap : 0;
  if (ny <= g + snap) {
    stepDelta = clamp(oy - g, -params.maxStepHeight - 0.2, params.maxStepHeight + 0.2);
    ny = g;
    // Grounded characters carry ZERO vertical velocity at rest (fixes baseline vy = -1 bug).
    nvy = Math.max(0, nvy > 0.01 && !wasGrounded ? nvy : 0);
    if (!wasGrounded && vy <= 0) nvy = 0;
    grounded = true;
  }

  return {
    x: nx,
    y: ny,
    z: nz,
    vx: nvx,
    vy: nvy,
    vz: nvz,
    grounded,
    stepDelta,
    hitWall: swept.hit,
    onSteepSlope,
  };
}

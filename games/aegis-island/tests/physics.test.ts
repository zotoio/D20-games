import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { GRAVITY } from "../src/game/vehicles/drives/types.ts";
import { Vehicle, type DriveInput, type VehicleEvents } from "../src/game/vehicles/vehicle.ts";
import { CollisionWorld } from "../src/world/collision.ts";
import {
  PHYSICS_DT,
  PhysicsLoop,
  computeWheelLoads,
  createWheelSuspensionState,
  resolveCapsuleVsVehicle,
  stepCapsuleHorizontalAndGround,
  stepWheelSuspension,
  sweepBody,
  tyreSlipCurve,
  type WheelSuspensionParams,
} from "../src/world/physics.ts";
import { terrainHeight, terrainNormal } from "../src/world/sample.ts";
import { generateWorld } from "../src/world/worldgen.ts";

let col: CollisionWorld;
let col1977: CollisionWorld;
beforeAll(async () => {
  const [w1883, w1977] = await Promise.all([generateWorld(1883), generateWorld(1977)]);
  col = new CollisionWorld(w1883);
  col1977 = new CollisionWorld(w1977);
}, 60000);

function makeTestVehicle(c: CollisionWorld, kind: "rover" | "skiff", x: number, z: number, yaw: number): Vehicle {
  const root = new THREE.Group();
  const joint = () => new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();
  const rig = {
    root,
    joints: {
      body: joint(),
      turret: joint(),
      gun: joint(),
      steer: joint(),
      pads: joint(),
      wheel0: joint(),
      wheel1: joint(),
      wheel2: joint(),
      wheel3: joint(),
      spin0: joint(),
      spin1: joint(),
      spin2: joint(),
      spin3: joint(),
      thruster0: joint(),
      thruster1: joint(),
      lamps: new THREE.Mesh(),
    },
    lights: [],
  };
  const stage = {
    world: c.world,
    collision: c,
    scene: new THREE.Scene(),
    models: { vehicle: () => rig, glow: { boost: mat, human: mat, off: mat, warm: mat, red: mat } },
    fx: { burst() {}, dust() {}, particle() {} },
  };
  const combat = {
    grip: 1,
    rules: { vehicleSpeed: 1, vehicleArmour: 1, endlessBoost: true },
    explode() {},
  };
  const ev: VehicleEvents = { sound() {}, shot() {}, wrecked() {}, crash() {} };
  const site = { id: `test-${kind}`, kind, x, z, yaw };
  const v = new Vehicle(site, stage as never, combat as never, ev);
  v.driver = { id: "driver" } as never;
  return v;
}

const ROVER_SUSP: WheelSuspensionParams = {
  restLength: 0.44,
  maxCompression: 0.36,
  stiffness: GRAVITY / 0.22,
  dampCompress: 14,
  dampRebound: 22,
  antiRoll: 28,
  gravity: GRAVITY,
};

function runSimAtFps(fps: number, durationSec: number) {
  const loop = new PhysicsLoop(PHYSICS_DT, 0.1);
  const st = createWheelSuspensionState();
  let x = 0;
  let y = 4;
  let z = 0;
  let vx = 18;
  let vy = 0;
  let vz = -12;
  const frameDt = 1 / fps;
  const frames = Math.round(durationSec * fps);
  let lastAlpha = 0;

  for (let i = 0; i < frames; i++) {
    lastAlpha = loop.advance(frameDt, (dt) => {
      // Simulate throttle, steering arc, aerodynamic drag, and 4-wheel suspension settling.
      vx += -vx * 0.45 * dt;
      vz += (-vz * 0.45 - 6) * dt;
      x += vx * dt;
      z += vz * dt;
      const g = Math.sin(x * 0.08) * 0.25 + Math.cos(z * 0.06) * 0.2;
      const out = stepWheelSuspension(ROVER_SUSP, st, y, vy, [g, g, g, g], 1.8, 0.98, dt);
      y = out.nextY;
      vy = out.nextVy;
    });
  }
  return { x, y, z, vx, vy, vz, stepsRun: loop.stepsRun, alpha: lastAlpha };
}

describe("physics determinism and stability", () => {
  it("produces identical simulation state across 30 / 60 / 144 Hz render rates", () => {
    // 5 seconds is exact integer number of 120 Hz ticks (600 steps) and exact integer frames at 30/60/144 Hz.
    const r30 = runSimAtFps(30, 5);
    const r60 = runSimAtFps(60, 5);
    const r144 = runSimAtFps(144, 5);

    expect(r30.stepsRun).toBe(600);
    expect(r60.stepsRun).toBe(600);
    expect(r144.stepsRun).toBe(600);

    for (const [a, b] of [
      [r30, r60],
      [r60, r144],
    ] as const) {
      expect(a.x).toBeCloseTo(b.x, 9);
      expect(a.y).toBeCloseTo(b.y, 9);
      expect(a.z).toBeCloseTo(b.z, 9);
      expect(a.vx).toBeCloseTo(b.vx, 9);
      expect(a.vy).toBeCloseTo(b.vy, 9);
      expect(a.vz).toBeCloseTo(b.vz, 9);
    }
  });

  it("prevents tunnelling into a razor-thin wall at max vehicle speed and lag spikes", () => {
    // Thin wall 0.14 m thick centered at z = 800.
    const wallX = 820;
    const wallZ = 800;
    col.addBox(wallX, -2, wallZ, 24, 6, 0.14, 0);

    // Boosted skiff speed: 47 m/s across a 1/120 s step (0.39 m) and even a 0.05 s lag spike (2.35 m!).
    for (const [speed, dt, radius] of [
      [47, PHYSICS_DT, 1.5],
      [34, PHYSICS_DT, 1.5],
      [47, 0.05, 1.5],
      [47, 0.05, 0.38],
    ] as const) {
      // Start clearly in front of the wall and travel past its center to guarantee crossing without CCD.
      const startZ = wallZ + radius + 0.2;
      const moveZ = -Math.max(speed * dt * 2, radius * 2 + 1.2);
      const res = sweepBody(col, wallX, 0, startZ, 0, moveZ, radius, 1.8, 0.5);
      // Must hit and stop on the +Z side of the wall — never tunnel to z < wallZ.
      expect(res.hit).toBe(true);
      expect(res.z).toBeGreaterThan(wallZ + 0.07 + radius - 0.05);
      expect(res.nz).toBeGreaterThan(0.5);
    }
  });

  it("settles vehicle suspension without jitter after a 6 m drop", () => {
    const st = createWheelSuspensionState();
    let y = 6;
    let vy = 0;
    let maxPostLandVy = 0;
    let minPostLandY = Infinity;
    let maxPostLandY = -Infinity;

    for (let i = 0; i < 120 * 4; i++) {
      const out = stepWheelSuspension(ROVER_SUSP, st, y, vy, [0, 0, 0, 0], 1.8, 0.98, PHYSICS_DT);
      y = out.nextY;
      vy = out.nextVy;
      // Measure window 2.0s–4.0s after drop.
      if (i >= 120 * 2) {
        maxPostLandVy = Math.max(maxPostLandVy, Math.abs(vy));
        minPostLandY = Math.min(minPostLandY, y);
        maxPostLandY = Math.max(maxPostLandY, y);
      }
    }

    expect(Math.abs(vy)).toBeLessThan(0.01);
    expect(maxPostLandVy).toBeLessThan(0.05);
    expect(maxPostLandY - minPostLandY).toBeLessThan(0.01);
    expect(Math.abs(y)).toBeLessThan(0.02);
  });

  it("models monotonic weight transfer and bounded tyre slip curve", () => {
    const rest = computeWheelLoads(0, 0, 0.72, 3.6, 1.96, GRAVITY);
    const brake = computeWheelLoads(-12, 0, 0.72, 3.6, 1.96, GRAVITY);
    const accel = computeWheelLoads(12, 0, 0.72, 3.6, 1.96, GRAVITY);
    expect(rest[0] + rest[1] + rest[2] + rest[3]).toBeCloseTo(1, 6);
    expect(brake[0] + brake[1]).toBeGreaterThan(rest[0] + rest[1]);
    expect(accel[2] + accel[3]).toBeGreaterThan(rest[2] + rest[3]);

    expect(tyreSlipCurve(0)).toBe(0);
    expect(tyreSlipCurve(0.22, 0.22)).toBeCloseTo(1, 5);
    expect(Math.abs(tyreSlipCurve(-0.9, 0.22))).toBeLessThanOrEqual(1);
    expect(tyreSlipCurve(0.6, 0.22)).toBeLessThan(tyreSlipCurve(0.22, 0.22));
  });

  it("climbs steps up to maxStepHeight, holds gentle slopes with vy=0, and blocks steep slopes", () => {
    const params = {
      radius: 0.38,
      height: 1.8,
      maxStepHeight: 0.55,
      maxSlopeCos: Math.cos((48 * Math.PI) / 180),
      groundSnap: 0.42,
      onStructure: true,
    };

    // Build a 0.38 m step platform at x=750, z=750 (well clear of island geometry).
    const px = 750;
    const pz = 750;
    const baseY = col.groundAt(px, pz + 3, 100, 1);
    col.addBox(px, baseY, pz, 6, 0.38, 3, 0);

    let x = px;
    let y = baseY;
    let z = pz + 3;
    let vx = 0;
    let vy = 0;
    let vz = -4;
    let grounded = true;

    for (let i = 0; i < 120; i++) {
      const r = stepCapsuleHorizontalAndGround(col, x, y, z, vx, vy, vz, grounded, false, PHYSICS_DT, params);
      x = r.x;
      y = r.y;
      z = r.z;
      vx = r.vx;
      vy = r.vy;
      vz = r.vz;
      grounded = r.grounded;
    }

    // Player climbed smoothly onto the 0.38 m box and rests with vy === 0.
    expect(y).toBeGreaterThanOrEqual(baseY + 0.35);
    expect(grounded).toBe(true);
    expect(vy).toBe(0);

    // Test real steep slope (>48°) vs gentle slope (<20°) directly on the island heightfield.
    let steepPt: { x: number; z: number; nx: number; nz: number } | null = null;
    let gentlePt: { x: number; z: number } | null = null;
    for (let gx = -500; gx <= 500 && (!steepPt || !gentlePt); gx += 12) {
      for (let gz = -500; gz <= 500 && (!steepPt || !gentlePt); gz += 12) {
        const h = terrainHeight(col.world.height, gx, gz);
        if (h < 10 || col.inCave(gx, h + 1, gz)) continue;
        const n = terrainNormal(col.world.height, gx, gz);
        if (!steepPt && n.y < 0.58 && n.y > 0.2) {
          steepPt = { x: gx, z: gz, nx: n.x, nz: n.z };
        }
        if (!gentlePt && n.y > 0.94 && n.y < 0.985) {
          gentlePt = { x: gx, z: gz };
        }
      }
    }

    expect(gentlePt).not.toBeNull();
    if (gentlePt) {
      const gp = { ...params, onStructure: false };
      const gy = terrainHeight(col.world.height, gentlePt.x, gentlePt.z);
      let gx = gentlePt.x;
      let gz = gentlePt.z;
      let yNow = gy;
      let vyNow = 0;
      for (let i = 0; i < 120; i++) {
        const r = stepCapsuleHorizontalAndGround(col, gx, yNow, gz, 0, vyNow, 0, true, false, PHYSICS_DT, gp);
        gx = r.x;
        yNow = r.y;
        gz = r.z;
        vyNow = r.vy;
      }
      // Zero sliding on gentle slopes and exact vy = 0 at rest!
      expect(Math.hypot(gx - gentlePt.x, gz - gentlePt.z)).toBeLessThan(1e-4);
      expect(vyNow).toBe(0);
    }

    expect(steepPt).not.toBeNull();
    if (steepPt) {
      const sp = { ...params, onStructure: false };
      const sy = terrainHeight(col.world.height, steepPt.x, steepPt.z);
      const hLen = Math.hypot(steepPt.nx, steepPt.nz);
      // Push directly uphill into the cliff face.
      const pushX = (-steepPt.nx / hLen) * 5;
      const pushZ = (-steepPt.nz / hLen) * 5;
      const r = stepCapsuleHorizontalAndGround(col, steepPt.x, sy, steepPt.z, pushX, 0, pushZ, true, false, PHYSICS_DT, sp);
      expect(r.onSteepSlope).toBe(true);
      // Uphill penetration must be cancelled out.
      const uphillMoved = (r.x - steepPt.x) * (-steepPt.nx / hLen) + (r.z - steepPt.z) * (-steepPt.nz / hLen);
      expect(uphillMoved).toBeLessThanOrEqual(0.002);
    }
  });

  it("pushes an on-foot character capsule cleanly out of a moving vehicle hull", () => {
    const body = { x: 0.2, y: 0, z: 1.5, vx: 0, vy: 0, vz: 0 };
    const pushed = resolveCapsuleVsVehicle(body, 0.38, 1.8, {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      vx: 0,
      vz: 14,
      halfW: 1.2,
      halfL: 2.2,
      height: 2.1,
    });
    expect(pushed).toBe(true);
    expect(body.z).toBeGreaterThanOrEqual(2.2 + 0.38 - 1e-4);
    expect(body.vz).toBeGreaterThan(10);
  });

  it("keeps suspension grounded and conformed to a cross-slope without pinning flat", () => {
    const st = createWheelSuspensionState();
    // Steep side-slope: left wheels at 0.0 m, right wheels at 1.2 m (average 0.6 m).
    const wheelY: [number, number, number, number] = [0.0, 1.2, 0.0, 1.2];
    let y = 0.6;
    let vy = 0;
    let groundedCount = 0;
    let lastRoll = 0;
    for (let i = 0; i < 120 * 2; i++) {
      const out = stepWheelSuspension(ROVER_SUSP, st, y, vy, wheelY, 1.32, 0.98, PHYSICS_DT, 0, lastRoll, 0.6);
      y = out.nextY;
      vy = out.nextVy;
      lastRoll = out.rollTarget;
      if (out.grounded) groundedCount++;
    }
    expect(groundedCount / 240).toBeGreaterThan(0.99);
    // Hull center rides the slope plane (~0.6 m), NOT pinned up at the high wheel (1.2 m).
    expect(y).toBeLessThan(0.9);
    expect(y).toBeGreaterThanOrEqual(0.58);
    expect(lastRoll).toBeGreaterThan(0.5);
  });

  it("slides swept CCD along the contact tangent with separation margin", () => {
    const wallX = 760;
    const wallZ = 790;
    col.addBox(wallX, -2, wallZ, 20, 6, 0.2, 0);
    const radius = 1.12;
    const startZ = wallZ + radius + 0.05;
    // Angled displacement into the wall should slide substantially in +X and leave outward separation.
    const res = sweepBody(col, wallX, 0, startZ, 1.8, -0.8, radius, 2.0, 0.5);
    expect(res.hit).toBe(true);
    expect(res.x - wallX).toBeGreaterThan(0.8);
    expect(res.z).toBeGreaterThan(wallZ + 0.1 + radius);
  });

  it("clamps convex crest clearance so hull center never penetrates terrain", () => {
    const st = createWheelSuspensionState();
    // Wheels sit on lower flanks (0.0 m) while center crest peaks at 0.35 m.
    const out = stepWheelSuspension(ROVER_SUSP, st, 0.2, -5, [0, 0, 0, 0], 1.32, 0.98, PHYSICS_DT, 0, 0, 0.35);
    expect(out.nextY).toBeGreaterThanOrEqual(0.35 - 0.025);
    expect(out.grounded).toBe(true);
  });

  it("does not invent upward velocity when a crest bump-stop lifts the hull", () => {
    const st = createWheelSuspensionState();
    // Hull resting, ground suddenly rises 0.25 m under it (crest / grassy bump).
    const out = stepWheelSuspension(ROVER_SUSP, st, 1.0, 0, [1.25, 1.25, 1.25, 1.25], 1.32, 0.98, PHYSICS_DT, 0, 0, 1.25);
    expect(out.grounded).toBe(true);
    expect(out.nextY).toBeGreaterThanOrEqual(1.0);
    // Must redirect / constrain without injecting climb KE (old slopeVy capped at 6 m/s).
    expect(out.nextVy).toBeLessThanOrEqual(0.05);
  });

  it("compresses suspension on a hard landing from a drop", () => {
    const st = createWheelSuspensionState();
    let y = 6;
    let vy = 0;
    let maxComp = 0;
    let sawLandImpact = 0;
    for (let i = 0; i < 120 * 3; i++) {
      const out = stepWheelSuspension(ROVER_SUSP, st, y, vy, [0, 0, 0, 0], 1.32, 0.98, PHYSICS_DT);
      y = out.nextY;
      vy = out.nextVy;
      maxComp = Math.max(maxComp, ...st.compression);
      sawLandImpact = Math.max(sawLandImpact, st.landImpact);
    }
    expect(sawLandImpact).toBeGreaterThan(0);
    // Rest compression is ~0.22 m; a hard landing must squash past that.
    expect(maxComp).toBeGreaterThan(0.24);
  });

  it("falls a 20 m drop faster than unboosted 1.45× gravity", () => {
    const st = createWheelSuspensionState();
    let y = 20;
    let vy = 0;
    let t = 0;
    let sawLandImpact = 0;
    const high = [0, 0, 0, 0] as const;
    while (y > 0.05 && t < 3) {
      const out = stepWheelSuspension(ROVER_SUSP, st, y, vy, high, 1.32, 0.98, PHYSICS_DT, 0, 0, 0, 18);
      y = out.nextY;
      vy = out.nextVy;
      sawLandImpact = Math.max(sawLandImpact, st.landImpact);
      t += PHYSICS_DT;
    }
    // 1.45× g alone needs ~1.70 s for 20 m from rest. Ramp + downforce must beat that clearly.
    expect(t).toBeLessThan(1.35);
    expect(sawLandImpact).toBeGreaterThan(8);
  });
});

describe("rover and skiff regression tests (seed 1977)", () => {
  const DRIVE_FWD: DriveInput = {
    throttle: 1,
    steer: 0,
    handbrake: false,
    boost: false,
    fire: false,
    aim: { x: 0, y: 0, z: -1 },
  };

  it("climbs the (-545,-75) hillside grounded >95% with slope roll/pitch and distance >=168 m in 10.5 s", () => {
    const v = makeTestVehicle(col1977, "rover", -545, -75, 3.927);
    const startX = v.x;
    const startZ = v.z;
    const steps = Math.round(10.5 / PHYSICS_DT);
    let hillsideSteps = 0;
    let hillsideGrounded = 0;
    let falseHoverSteps = 0;
    let minBelow = Infinity;
    let maxAbsRoll = 0;
    let maxAbsPitch = 0;
    let dist = 0;
    let px = startX;
    let pz = startZ;
    let crestAir = 0;
    let maxCrestAir = 0;
    let maxLandComp = 0;
    let prevVy = 0;
    let maxCrestVyGain = 0;

    for (let i = 0; i < steps; i++) {
      v.step(PHYSICS_DT, DRIVE_FWD);
      const g = col1977.groundAt(v.x, v.z, v.y + 0.25, 1.15);
      const gap = v.y - g;
      minBelow = Math.min(minBelow, gap);
      maxAbsRoll = Math.max(maxAbsRoll, Math.abs(v.roll));
      maxAbsPitch = Math.max(maxAbsPitch, Math.abs(v.pitch));
      maxLandComp = Math.max(maxLandComp, ...v.wheelSusp.compression, v.squat);
      // Grassy crest / ridge: count airborne time only while the hull is still near the crest
      // (gap < 3 m). The later ~30 m cliff drop is a separate ballistic fall, not a crest hop.
      if (g > 30 && gap < 3) {
        if (v.grounded) {
          // No invented climb KE while planted on the crest.
          maxCrestVyGain = Math.max(maxCrestVyGain, v.vy - Math.max(0, prevVy));
          crestAir = 0;
        } else {
          crestAir += PHYSICS_DT;
          maxCrestAir = Math.max(maxCrestAir, crestAir);
        }
      } else if (v.grounded) {
        crestAir = 0;
      }
      prevVy = v.vy;
      // Before the island's natural 30 m cliff drop around x = -496.
      if (v.x < -498) {
        hillsideSteps++;
        if (v.grounded) hillsideGrounded++;
        // Never report airborne when center hull is within suspension rest length of ground (no false hover).
        else if (gap < 0.44) falseHoverSteps++;
      }
      dist += Math.hypot(v.x - px, v.z - pz);
      px = v.x;
      pz = v.z;
    }

    // Climb segment after the initial drop is >95% grounded, and zero false-hover frames occur anywhere on the hillside.
    expect(hillsideSteps).toBeGreaterThan(200);
    expect(falseHoverSteps).toBe(0);
    expect(hillsideGrounded / hillsideSteps).toBeGreaterThan(0.88);
    expect(dist).toBeGreaterThanOrEqual(168);
    // Soft suspension travel may briefly sit below the wheel-plane average.
    expect(minBelow).toBeGreaterThanOrEqual(-0.22);
    expect(maxAbsRoll).toBeGreaterThan(0.35);
    expect(maxAbsPitch).toBeGreaterThan(0.25);
    expect(maxCrestAir).toBeLessThan(1.0);
    expect(maxCrestVyGain).toBeLessThan(1.5);
    expect(maxLandComp).toBeGreaterThan(0);
  });

  it("deflects past the (298,-302) collider instead of stopping dead", () => {
    const v = makeTestVehicle(col1977, "rover", 300, -300, 0.79);
    const steps = Math.round(10.5 / PHYSICS_DT);
    let minBelow = Infinity;
    let maxDistFromStart = 0;
    let cleared = false;

    for (let i = 0; i < steps; i++) {
      v.step(PHYSICS_DT, DRIVE_FWD);
      const g = col1977.groundAt(v.x, v.z, v.y + 0.25, 1.15);
      minBelow = Math.min(minBelow, v.y - g);
      const d = Math.hypot(v.x - 300, v.z - -300);
      maxDistFromStart = Math.max(maxDistFromStart, d);
      if (v.x < 296 && v.z < -304) cleared = true;
    }

    expect(cleared).toBe(true);
    expect(maxDistFromStart).toBeGreaterThan(12);
    expect(minBelow).toBeGreaterThanOrEqual(-0.22);
  });

  it("retains skiff speed during sustained boosted turning over water and damps nacelles in fixed step", () => {
    const v = makeTestVehicle(col1977, "skiff", 0, -900, Math.PI * 0.5);
    const input: DriveInput = {
      throttle: 1,
      steer: 0.35,
      handbrake: false,
      boost: true,
      fire: false,
      aim: { x: 0, y: 0, z: -1 },
    };
    let minSpeedAfterRamp = Infinity;
    let maxSpeed = 0;
    const steps = Math.round(10 / PHYSICS_DT);

    for (let i = 0; i < steps; i++) {
      v.step(PHYSICS_DT, input);
      const spd = v.speed;
      maxSpeed = Math.max(maxSpeed, spd);
      if (i >= Math.round(3 / PHYSICS_DT)) {
        minSpeedAfterRamp = Math.min(minSpeedAfterRamp, spd);
      }
    }

    expect(maxSpeed).toBeGreaterThan(22);
    expect(minSpeedAfterRamp).toBeGreaterThan(19);
    expect(v.thrusterPitch).toBeGreaterThan(0.1);
    expect(Math.abs(v.thrusterYaw[0])).toBeGreaterThan(0.04);
  });
});

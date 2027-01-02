import * as THREE from "three";
import { clamp, clamp01, damp, dampAngle, lerp } from "@demos/core";
import { ChassisSpring } from "@demos/render";
import type { Team } from "../../content/units.ts";
import { VEHICLES, type VehicleDef, type VehicleKind } from "../../content/vehicles.ts";
import type { DamageKind } from "../../content/weapons.ts";
import type { Rig } from "../../render/models/index.ts";
import type { DashUpdateFn } from "../../render/models/vehicles/dashboard.ts";
import type { Stage } from "../../render/stage.ts";
import {
  PHYSICS_DT,
  computeWheelLoads,
  createWheelSuspensionState,
  sweepBody,
  tyreSlipCurve,
  type WheelSuspensionState,
} from "../../world/physics.ts";
import type { VehicleSite } from "../../world/types.ts";
import type { Combat, P3, Target } from "../combat.ts";
import { DRIVES, GRAVITY, type Drive } from "./drives/index.ts";

export interface DriveInput {
  throttle: number;
  steer: number;
  handbrake: boolean;
  boost: boolean;
  fire: boolean;
  /** World direction the driver is looking, for the gun. */
  aim: P3;
}

export interface VehicleEvents {
  sound(name: string, p: P3, gain?: number): void;
  shot(o: P3, e: P3): void;
  wrecked(v: Vehicle, by: Target | null): void;
  crash(v: Vehicle, k: number): void;
}

const IDLE: DriveInput = { throttle: 0, steer: 0, handbrake: false, boost: false, fire: false, aim: { x: 0, y: 0, z: -1 } };
const TURRET_RATE = 12;
const WHEEL_RADIUS = 0.48;
const HALF_TRACK = 0.98;
const CG_HEIGHT = 0.72;

/** One drivable vehicle: 4-wheel raycast suspension, tyre friction, swept CCD hull, gun & damage. */
export class Vehicle implements Target {
  readonly id: string;
  readonly kind = "vehicle";
  readonly type: VehicleKind;
  readonly def: VehicleDef;
  readonly site: VehicleSite;
  readonly rig: Rig;
  private readonly drive: Drive;
  team: Team | "neutral" = "neutral";
  readonly metal = true;
  readonly headY = null;
  readonly r = 1.55;
  readonly h: number;
  alive = true;
  x: number;
  y = 0;
  z: number;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw: number;
  pitch = 0;
  roll = 0;
  yawRate = 0;
  pitchTarget = 0;
  rollTarget = 0;
  hp: number;
  boost = 1;
  boosting = false;
  braking = false;
  lights = false;
  /** Who is at the wheel. Remote drivers stream their own pose. */
  driver: Target | null = null;
  remote = false;
  grounded = true;
  overWater = false;
  slip = 0;
  throttle = 0;
  respawnIn = 0;
  sleeping = true;
  readonly quat = new THREE.Quaternion();
  steer = 0;
  spin = 0;
  simTime = 0;
  /** Fixed-step suspension visual state (never driven by variable render dt). */
  bodyHeave = 0;
  bodyPitch = 0;
  bodyRoll = 0;
  /** Fixed-step hover nacelle angles (updated in hover.settle, read in hover.pose). */
  thrusterPitch = 0;
  thrusterYaw: [number, number] = [0, 0];
  /** Per-wheel raycast spring-damper state (FL, FR, RL, RR). */
  readonly wheelSusp: WheelSuspensionState = createWheelSuspensionState();
  /** Normalized wheel load fractions reflecting longitudinal + lateral weight transfer. */
  wheelLoads: [number, number, number, number] = [0.25, 0.25, 0.25, 0.25];
  private gunCool = 0;
  private gunSide = 1;
  squat = 0;
  /** Chase-cam land dip (0..1), driven by suspension landImpact and decayed each step. */
  landDip = 0;
  private dustClock = 0;
  private smokeClock = 0;
  private stun = 0;
  private readonly chassis = new ChassisSpring();
  private prevFwd = 0;
  private prevSide = 0;
  readonly stage: Stage;
  readonly combat: Combat;
  readonly ev: VehicleEvents;

  constructor(site: VehicleSite, stage: Stage, combat: Combat, ev: VehicleEvents) {
    this.site = site;
    this.id = site.id;
    this.type = site.kind;
    this.def = VEHICLES[site.kind];
    this.drive = DRIVES[this.def.drive];
    this.h = this.def.height;
    this.hp = this.def.hp;
    this.stage = stage;
    this.combat = combat;
    this.ev = ev;
    this.x = site.x;
    this.z = site.z;
    this.yaw = site.yaw;
    this.rig = stage.models.vehicle(site.kind);
    stage.scene.add(this.rig.root);
    this.reset();
  }

  reset(): void {
    this.x = this.site.x;
    this.z = this.site.z;
    this.yaw = this.site.yaw;
    this.y = this.support(this.x, this.z, 1e4);
    this.vx = this.vy = this.vz = this.yawRate = 0;
    this.prevFwd = this.prevSide = 0;
    this.throttle = this.steer = this.slip = this.squat = this.landDip = 0;
    this.bodyHeave = this.bodyPitch = this.bodyRoll = 0;
    this.thrusterPitch = 0;
    this.thrusterYaw[0] = this.thrusterYaw[1] = 0;
    this.pitch = this.roll = this.pitchTarget = this.rollTarget = 0;
    this.wheelSusp.compression = [0, 0, 0, 0];
    this.wheelSusp.compVel = [0, 0, 0, 0];
    this.wheelSusp.grounded = [true, true, true, true];
    this.hp = this.def.hp;
    this.alive = true;
    this.team = "neutral";
    this.rig.root.visible = true;
    this.settle();
  }

  /** Puts the vehicle somewhere specific, for saves and network state. */
  place(x: number, y: number, z: number, yaw: number, hp: number): void {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.y = Math.max(y, this.support(x, z, y + 1.5));
    this.vx = this.vy = this.vz = this.yawRate = 0;
    this.prevFwd = this.prevSide = 0;
    this.hp = hp;
    this.settle();
  }

  private settle(): void {
    for (let i = 0; i < 90; i++) this.step(PHYSICS_DT, IDLE);
    // Guarantee parked spawn velocity is cleanly zeroed.
    this.vx = this.vy = this.vz = this.yawRate = 0;
    this.grounded = true;
    this.pose(0);
  }

  get forwardSpeed(): number {
    return -(this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw));
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  seat(out: THREE.Vector3): THREE.Vector3 {
    return out.set(...this.def.seat).applyQuaternion(this.quat).add(this.rig.root.position);
  }

  hit(dmg: number, by: Target | null, kind: DamageKind): void {
    if (!this.alive) return;
    if (kind === "emp") {
      this.stun = 3;
      return;
    }
    this.hp -= (dmg / this.combat.rules.vehicleArmour) * (kind === "blast" || kind === "arc" ? 1.3 : 0.7);
    if (this.hp > 0) return;
    this.wreck(by);
  }

  wreck(by: Target | null): void {
    this.alive = false;
    this.respawnIn = 40;
    this.rig.root.visible = false;
    const p = { x: this.x, y: this.y + 0.9, z: this.z };
    this.stage.fx.burst(p, 26, [0x7a7f63, 0x23272a, 0xd9d4c6, 0x4a5256], 9);
    this.stage.fx.breakMachine(p, this.combat.shotDir, true);
    this.stage.fx.shatter(p, this.combat.shotDir, "glass");
    this.ev.wrecked(this, by);
    this.combat.explode(p, 7, 90, by, "wreck");
    this.vx = this.vy = this.vz = 0;
  }

  private support(x: number, z: number, y: number): number {
    return this.drive.support(this, x, z, y);
  }

  step(dt: number, input: DriveInput | null): void {
    if (!this.alive) {
      this.respawnIn -= dt;
      if (this.respawnIn <= 0 && !this.remote) this.reset();
      return;
    }
    if (this.remote) return;
    this.simTime += dt;
    const i = this.stun > 0 ? IDLE : (input ?? IDLE);
    this.stun = Math.max(0, this.stun - dt);
    if (!input && this.speed < 0.05 && this.grounded && Math.abs(this.vy) < 0.05 && this.drive.parks) {
      this.vx = this.vy = this.vz = this.yawRate = 0;
      return;
    }

    const t = this.def;
    const c = this.stage.collision;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let fwd = this.forwardSpeed;
    let side = this.vx * cos - this.vz * sin;

    this.boosting = i.boost && i.throttle > 0 && this.boost > 0.02;
    this.braking = (i.throttle < -0.05 && fwd > 0.7) || (i.handbrake && Math.abs(fwd) > 0.5);
    if (this.combat.rules.endlessBoost) this.boost = 1;
    else this.boost = clamp01(this.boost + (this.boosting ? -dt / 3.2 : dt / 7));

    const pace = this.combat.rules.vehicleSpeed;
    const top = (this.boosting ? t.boostTop : t.top) * pace;
    this.throttle = damp(this.throttle, i.throttle, 9, dt);
    const push = this.grounded || this.drive.floats ? 1 : 0.1;

    // Weight transfer from previous step longitudinal & lateral acceleration.
    const accelFwd = dt > 1e-5 ? clamp((fwd - this.prevFwd) / dt, -26, 26) : 0;
    const accelLat = dt > 1e-5 ? clamp((side - this.prevSide) / dt, -26, 26) : 0;
    this.prevFwd = fwd;
    this.prevSide = side;
    this.wheelLoads = computeWheelLoads(accelFwd, accelLat, CG_HEIGHT, t.half * 2, HALF_TRACK * 2, GRAVITY);

    // Longitudinal drive & braking force scaled by grip and traction circle.
    const weatherGrip = this.drive.grip(this);
    const accel = t.accel * (this.boosting ? 1.72 : 1) * pace;
    if (i.throttle > 0) {
      const powerFactor = Math.max(0, 1 - Math.max(0, fwd) / top);
      fwd += accel * push * powerFactor * dt * (fwd < 0 ? 2.4 : 1.38);
    } else if (i.throttle < 0) {
      const decel = fwd > 0.5 ? t.accel * 2.2 : t.accel * Math.max(0, 1 + fwd / t.reverse);
      fwd -= decel * push * dt;
    } else {
      fwd = damp(fwd, 0, t.coast, dt);
    }
    if (i.handbrake && this.grounded) fwd = damp(fwd, 0, 1.35, dt);
    if (!input && !this.driver) fwd = damp(fwd, 0, 3.0, dt);

    const slopePull = Math.sin(this.pitch) * GRAVITY * t.slope;
    if (this.grounded && (input || Math.abs(this.pitch) > 0.42)) {
      fwd -= slopePull * dt;
    }

    // Tyre friction model: Pacejka-inspired lateral slip curve modulated by weather & handbrake.
    const gripBase = (i.handbrake ? t.slideGrip : t.grip) * weatherGrip;
    const beforeSide = side;
    if (this.grounded) {
      const slipRatio = side / Math.max(2.5, Math.abs(fwd) + 2.5);
      const latCurve = tyreSlipCurve(slipRatio, i.handbrake ? 0.45 : 0.24);
      const loadFactor = 0.72 + (this.wheelLoads[0] + this.wheelLoads[1]) * 0.56;
      const latBleed = Math.abs(latCurve) * gripBase * loadFactor * Math.max(4, Math.abs(fwd) * 0.75 + 4);
      const maxDelta = Math.abs(side);
      const delta = Math.min(maxDelta, latBleed * dt + Math.abs(side) * (1 - Math.exp(-gripBase * 0.65 * dt)));
      side -= Math.sign(side) * delta;
    } else {
      side = damp(side, 0, 0.12, dt);
    }
    this.slip = damp(this.slip, Math.abs(beforeSide), 10, dt);

    this.steer = damp(this.steer, i.steer, 7.5, dt);
    const bite = this.drive.bite(fwd, t.boostTop);
    const frontLoadBoost = lerp(0.85, 1.12, clamp01(this.wheelLoads[0] + this.wheelLoads[1]));
    const wantYaw = -this.steer * t.turn * bite * frontLoadBoost * (i.handbrake ? 1.48 : 1);
    this.yawRate = damp(this.yawRate, this.grounded || this.drive.floats ? wantYaw : this.yawRate, 8, dt);
    this.yaw += this.yawRate * dt;

    const s2 = Math.sin(this.yaw);
    const c2 = Math.cos(this.yaw);
    this.vx = -fwd * sin + side * cos;
    this.vz = -fwd * cos - side * sin;

    // Swept / CCD horizontal collision check for both front and rear hull axles.
    const dx = this.vx * dt;
    const dz = this.vz * dt;
    const ox = this.x;
    const oz = this.z;
    const targetX = clamp(this.x + dx, -1000, 1000);
    const targetZ = clamp(this.z + dz, -1000, 1000);
    const moveDx = targetX - ox;
    const moveDz = targetZ - oz;

    let hitAny = false;
    let bestNx = 0;
    let bestNz = 0;
    let bestPush = 0;
    let bestTorque = 0;
    let curX = ox;
    let curZ = oz;
    for (const s of [-1, 1]) {
      const ax = curX - sin * t.half * s;
      const az = curZ - cos * t.half * s;
      const res = sweepBody(c, ax, this.y - this.drive.sag, az, moveDx, moveDz, t.radius, t.height, 0.75);
      if (res.hit) {
        hitAny = true;
        const shiftX = res.x - (ax + moveDx);
        const shiftZ = res.z - (az + moveDz);
        const torque = (shiftX * c2 - shiftZ * s2) * -s;
        curX += shiftX;
        curZ += shiftZ;
        if (res.push > bestPush) {
          bestPush = res.push;
          bestNx = res.nx;
          bestNz = res.nz;
          bestTorque = torque;
        }
        // Off-centre hit kicks nose away from wall.
        this.yaw += clamp(torque * 0.14, -0.06, 0.06);
      }
    }
    this.x = clamp(curX + moveDx, -1000, 1000);
    this.z = clamp(curZ + moveDz, -1000, 1000);

    if (hitAny && (Math.abs(bestNx) > 1e-4 || Math.abs(bestNz) > 1e-4)) {
      const v0 = Math.hypot(this.vx, this.vz);
      const vn = this.vx * bestNx + this.vz * bestNz;
      if (vn < 0) {
        const hardImpact = -vn > 3.2;
        if (hardImpact) {
          // Hard bounce: low restitution + preserved tangential slide.
          const tx = -bestNz;
          const tz = bestNx;
          const vt = this.vx * tx + this.vz * tz;
          const newVn = -vn * 0.1;
          let newVt = vt * 0.97;
          if (Math.abs(vt) < Math.abs(vn) * 0.25) {
            const sign = i.steer !== 0 ? Math.sign(i.steer) : Math.abs(bestTorque) > 1e-5 ? Math.sign(bestTorque) : 1;
            newVt += sign * Math.min(2.8, -vn * 0.4);
            this.yaw += sign * 0.045;
          }
          this.vx = bestNx * newVn + tx * newVt;
          this.vz = bestNz * newVn + tz * newVt;
        } else {
          // Soft / sliding contact: derive velocity from the resolved displacement (old-main style)
          // so the hull keeps gliding along the wall instead of wedging to a stop.
          this.vx = (this.x - ox) / Math.max(dt, 1e-4);
          this.vz = (this.z - oz) / Math.max(dt, 1e-4);
          const v1 = Math.hypot(this.vx, this.vz);
          if (v1 > v0 && v0 > 1e-4) {
            this.vx *= v0 / v1;
            this.vz *= v0 / v1;
          }
          // Extra yaw kick + tangential nudge breaks dead-normal equilibrium.
          if (Math.abs(bestTorque) > 1e-5 || i.steer !== 0) {
            const sign = i.steer !== 0 ? Math.sign(i.steer) : Math.sign(bestTorque);
            this.yaw += sign * 0.04;
            const tx = -bestNz;
            const tz = bestNx;
            this.vx += tx * sign * 1.2 * dt * 60;
            this.vz += tz * sign * 1.2 * dt * 60;
          }
        }
        const lost = Math.max(0, v0 - Math.hypot(this.vx, this.vz));
        const impact = Math.max(-vn, lost);
        if (impact > 4.5) {
          this.ev.crash(this, clamp01(impact / 22));
          this.hp -= (Math.max(0, impact - 8.5) * 3.4) / this.combat.rules.vehicleArmour;
          if (this.hp <= 0) this.wreck(null);
          if (!this.alive) return;
        }
      }
    }

    // 4-wheel raycast ground heights: FL(0), FR(1), RL(2), RR(3)
    const reach = this.y + this.drive.reach;
    const hfl = this.support(this.x - s2 * t.half - c2 * HALF_TRACK, this.z - c2 * t.half + s2 * HALF_TRACK, reach);
    const hfr = this.support(this.x - s2 * t.half + c2 * HALF_TRACK, this.z - c2 * t.half - s2 * HALF_TRACK, reach);
    const hrl = this.support(this.x + s2 * t.half - c2 * HALF_TRACK, this.z + c2 * t.half + s2 * HALF_TRACK, reach);
    const hrr = this.support(this.x + s2 * t.half + c2 * HALF_TRACK, this.z + c2 * t.half - s2 * HALF_TRACK, reach);

    const steep = ((hfl + hfr) * 0.5 - (hrl + hrr) * 0.5) / (t.half * 2);
    if (steep > 1.15 && fwd > 0) {
      this.vx *= 0.85;
      this.vz *= 0.85;
    }

    this.drive.settle(this, [hfl, hfr, hrl, hrr], dt);
    if (this.grounded) {
      this.pitch = dampAngle(this.pitch, this.pitchTarget, 12, dt);
      this.roll = dampAngle(this.roll, this.rollTarget, 12, dt);
    } else {
      this.pitch = damp(this.pitch, clamp(this.vy * 0.03, -0.45, 0.35), 1.6, dt);
      this.roll = damp(this.roll, 0, 1.2, dt);
    }

    // Fixed-step visual suspension spring + wheel spin (decoupled from render framerate!).
    this.spin -= (this.forwardSpeed / WHEEL_RADIUS) * dt;
    const landBump = this.wheelSusp.landImpact > 2.2 ? -Math.min(2.4, this.wheelSusp.landImpact * 0.12) : 0;
    const susp = this.chassis.step({
      dt,
      speed: this.forwardSpeed,
      steer: this.steer,
      accel: accelFwd,
      grounded: this.grounded,
      bump: landBump,
    });
    const wantRoll =
      this.def.drive === "wheels"
        ? clamp(this.yawRate * this.forwardSpeed * 0.0052, -0.11, 0.11) + susp.roll * 0.42
        : clamp(this.yawRate * this.forwardSpeed * 0.013, -0.48, 0.48) + susp.roll * 0.25;
    const wantPitch =
      this.def.drive === "wheels"
        ? clamp(this.throttle * 0.036 + (this.boosting ? 0.03 : 0) - (this.braking ? 0.045 : 0), -0.075, 0.075) +
          susp.pitch * 0.38 -
          this.squat * 0.16
        : clamp(-this.throttle * 0.075 - (this.boosting ? 0.045 : 0), -0.14, 0.12) + susp.pitch * 0.22;
    this.bodyHeave = damp(this.bodyHeave, susp.heave * 0.42 - this.squat * 0.12, 12, dt);
    this.bodyPitch = damp(this.bodyPitch, wantPitch, 9, dt);
    this.bodyRoll = damp(this.bodyRoll, wantRoll, 11, dt);
    this.landDip = damp(this.landDip, 0, 3.6, dt);

    this.drive.wade(this, dt);
    if (!this.alive) return;
    this.lava(dt);
    this.effects(dt);
    this.gun(dt, i);
  }

  private lava(dt: number): void {
    const v = this.stage.world.volcano;
    if (this.y < 154.2 && Math.hypot(this.x - v.x, this.z - v.z) < v.rim) {
      this.hp -= 160 * dt;
      if (this.hp <= 0) this.wreck(null);
    }
  }

  private effects(dt: number): void {
    this.dustClock -= dt;
    this.squat = damp(this.squat, 0, 3.2, dt);
    const v = this.speed;
    if (this.dustClock <= 0 && this.grounded && (v > 7 || (this.drive.floats && this.driver))) {
      this.dustClock = lerp(0.12, 0.028, clamp01(v / 30));
      const { back, below } = this.def.dust;
      for (const s of [-0.95, 0.95]) {
        const x = this.x + Math.sin(this.yaw) * back + Math.cos(this.yaw) * s;
        const z = this.z + Math.cos(this.yaw) * back - Math.sin(this.yaw) * s;
        const k = clamp01(v / 24) * (this.slip > 4 ? 1.4 : 0.9) + 0.15;
        this.stage.fx.dust(x, this.y - below, z, this.overWater, k);
      }
    }
    this.smokeClock -= dt;
    if (this.smokeClock <= 0 && this.hp < this.def.hp * 0.4) {
      this.smokeClock = 0.08;
      this.stage.fx.particle({ x: this.x, y: this.y + 1.1, z: this.z, vx: this.vx * 0.2, vy: 2.2, vz: this.vz * 0.2, life: 1.6, s0: 0.4, s1: 1.8, color: new THREE.Color(0.06, 0.055, 0.05), add: 0, alpha: 0.55, cell: 1, drag: 0.6 });
    }
  }

  private gun(dt: number, i: DriveInput): void {
    const { turret, gun } = this.rig.joints;
    const local = new THREE.Vector3(i.aim.x, i.aim.y, i.aim.z).applyQuaternion(this.quat.clone().invert());
    if (this.driver) {
      turret!.rotation.y = dampAngle(turret!.rotation.y, Math.atan2(-local.x, -local.z), 14, dt);
      gun!.rotation.x = damp(gun!.rotation.x, clamp(Math.asin(clamp(local.y, -1, 1)), -0.3, 0.7), 14, dt);
    }
    this.gunCool = Math.max(0, this.gunCool - dt);
    if (!i.fire || this.gunCool > 0 || !this.driver) return;
    this.gunCool = 1 / TURRET_RATE;
    this.gunSide = -this.gunSide;
    const m = new THREE.Vector3(this.gunSide * 0.055, 0, this.def.muzzle);
    this.rig.root.updateMatrixWorld();
    gun!.localToWorld(m);
    const far = this.combat.trace({ x: this.x + i.aim.x * 3, y: this.y + this.def.height + 0.5, z: this.z + i.aim.z * 3 }, i.aim, 400, (t) => t === this || t === this.driver);
    const d = new THREE.Vector3(far.x - m.x, far.y - m.y, far.z - m.z).normalize();
    d.x += (Math.random() - 0.5) * 0.012;
    d.y += (Math.random() - 0.5) * 0.012;
    d.z += (Math.random() - 0.5) * 0.012;
    d.normalize();
    const h = this.combat.trace(m, d, 400, (t) => t === this || t === this.driver || (t.team !== "neutral" && t.team === this.driver?.team && !t.betrayed));
    this.combat.impactFx(h);
    this.combat.strike({ ...h, head: false }, 17 * (this.driver.kind === "player" ? this.combat.rules.playerDamage : 1), this.driver, "turret");
    this.stage.fx.tracer(m, h, "human");
    this.stage.fx.muzzle(m, d, 0.9);
    this.ev.sound("fire-turret", m);
    this.ev.shot(m, h);
    this.combat.noise(this, 100, this.driver.team as Team);
  }

  /** Damages whatever the hull drives into. */
  ram(targets: readonly Target[], onHit: (t: Target, dmg: number) => void): void {
    const v = this.speed;
    if (!this.alive || v < 7 || !this.driver) return;
    for (const t of targets) {
      if (!t.alive || t === this || t === this.driver || (t.team === this.driver.team && !t.betrayed) || t.kind === "canister") continue;
      if (t.y > this.y + this.h || t.y + t.h < this.y) continue;
      const dx = t.x - this.x;
      const dz = t.z - this.z;
      const u = Math.abs(dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw));
      const w = Math.abs(dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw));
      if (u > 1.15 + t.r || w > 2.2 + t.r) continue;
      if (dx * this.vx + dz * this.vz < 0) continue;
      const dmg = (v - 4) * 7.5;
      onHit(t, dmg);
      const slow = t.kind === "enemy" && t.h > 3 ? 0.45 : 0.9;
      this.vx *= slow;
      this.vz *= slow;
      this.hp -= t.h > 3 ? 22 : 3;
    }
  }

  /** Pure render write from fixed-step physics state (zero simulation stepping inside pose!). */
  pose(dt: number, angles?: { yaw: number; pitch: number; roll: number }): void {
    const root = this.rig.root;
    root.position.set(this.x, this.y, this.z);
    const a = angles ?? this;
    this.quat.setFromEuler(new THREE.Euler(a.pitch, a.yaw, a.roll, "YXZ"));
    root.quaternion.copy(this.quat);
    this.drive.pose(this, dt);
    const j = this.rig.joints;
    if (j.hands) j.hands.visible = this.driver?.kind === "player";
    const glow = this.stage.models.glow;
    (j.lamps as THREE.Mesh).material = this.lights ? glow.warm : glow.off;
    if (j.beam) j.beam.visible = this.lights;
    if (j.tail) (j.tail as THREE.Mesh).material = this.braking ? glow.brake : this.lights || this.driver ? glow.aegis : glow.off;
    const dashUpdate = j.dash?.userData.update as DashUpdateFn | undefined;
    if (dashUpdate && this.driver?.kind === "player") {
      dashUpdate({
        speed: this.forwardSpeed,
        top: this.def.boostTop,
        throttle: this.throttle,
        boost: this.boost,
        hp: clamp01(this.hp / this.def.hp),
        yaw: a.yaw,
        pitch: a.pitch,
        roll: a.roll,
        alt: Math.max(0, this.def.ride + this.bodyHoverOffset()),
        lights: this.lights,
        braking: this.braking,
        boosting: this.boosting,
        overWater: this.overWater,
        active: true,
      });
    }
  }

  private bodyHoverOffset(): number {
    return this.rig.joints.body ? this.rig.joints.body.position.y : 0;
  }

  dispose(): void {
    this.rig.root.removeFromParent();
  }
}

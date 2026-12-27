import * as THREE from "three";
import { clamp, clamp01, damp, dampAngle, lerp } from "@demos/core";
import { ChassisSpring } from "@demos/render";
import type { Team } from "../../content/units.ts";
import { VEHICLES, type VehicleDef, type VehicleKind } from "../../content/vehicles.ts";
import type { DamageKind } from "../../content/weapons.ts";
import type { Rig } from "../../render/models/index.ts";
import type { DashUpdateFn } from "../../render/models/vehicles/dashboard.ts";
import type { Stage } from "../../render/stage.ts";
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

/** One drivable vehicle: terrain-fitted body, gun, damage and wreck. */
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
  private gunCool = 0;
  private gunSide = 1;
  squat = 0;
  private dustClock = 0;
  private smokeClock = 0;
  private stun = 0;
  private readonly chassis = new ChassisSpring();
  private prevFwd = 0;
  private suspHeave = 0;
  private suspPitch = 0;
  private suspRoll = 0;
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
    this.hp = hp;
    this.settle();
  }

  private settle(): void {
    for (let i = 0; i < 30; i++) this.step(1 / 60, IDLE);
    this.pose(1);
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
    const i = this.stun > 0 ? IDLE : (input ?? IDLE);
    this.stun = Math.max(0, this.stun - dt);
    if (!input && this.speed < 0.05 && this.grounded && this.drive.parks) return;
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
    this.throttle = damp(this.throttle, i.throttle, 8, dt);
    const push = this.grounded || this.drive.floats ? 1 : 0.1;
    const accel = t.accel * (this.boosting ? 1.7 : 1) * pace;
    if (i.throttle > 0) fwd += accel * push * Math.max(0, 1 - Math.max(0, fwd) / top) * dt * (fwd < 0 ? 2.4 : 1.35);
    else if (i.throttle < 0) fwd -= (fwd > 0.5 ? t.accel * 2.1 : t.accel * Math.max(0, 1 + fwd / t.reverse)) * push * dt;
    else fwd = damp(fwd, 0, t.coast, dt);
    if (i.handbrake && this.grounded) fwd = damp(fwd, 0, 0.9, dt);
    if (!input && !this.driver) fwd = damp(fwd, 0, 2.5, dt);
    const slope = Math.sin(this.pitch) * GRAVITY * t.slope;
    if (this.grounded && (input || Math.abs(this.pitch) > 0.42)) fwd -= slope * dt;

    const grip = (i.handbrake ? t.slideGrip : t.grip) * this.drive.grip(this);
    const before = side;
    side = damp(side, 0, this.grounded ? grip : 0.1, dt);
    this.slip = damp(this.slip, Math.abs(before), 10, dt);
    this.steer = damp(this.steer, i.steer, 7, dt);
    const bite = this.drive.bite(fwd, t.boostTop);
    const want = -this.steer * t.turn * bite * (i.handbrake ? 1.45 : 1);
    this.yawRate = damp(this.yawRate, this.grounded || this.drive.floats ? want : this.yawRate, 7, dt);
    this.yaw += this.yawRate * dt;

    const s2 = Math.sin(this.yaw);
    const c2 = Math.cos(this.yaw);
    // Momentum keeps its old heading; grip above bleeds the sideways part away.
    this.vx = -fwd * sin + side * cos;
    this.vz = -fwd * cos - side * sin;
    const ox = this.x;
    const oz = this.z;
    this.x = clamp(this.x + this.vx * dt, -1000, 1000);
    this.z = clamp(this.z + this.vz * dt, -1000, 1000);

    let shove = 0;
    for (const s of [-1, 1]) {
      const p = { x: this.x - s2 * t.half * s, y: this.y - this.drive.sag, z: this.z - c2 * t.half * s };
      const a = { x: p.x, z: p.z };
      shove = Math.max(shove, c.resolve(p, t.radius, t.height, 0.75));
      this.x += p.x - a.x;
      this.z += p.z - a.z;
      // An off-centre hit turns the nose away from the wall.
      this.yaw += clamp(((p.x - a.x) * c2 - (p.z - a.z) * s2) * -s * 0.12, -0.05, 0.05);
    }
    if (shove > 0) {
      const v0 = Math.hypot(this.vx, this.vz);
      this.vx = (this.x - ox) / dt;
      this.vz = (this.z - oz) / dt;
      const v1 = Math.hypot(this.vx, this.vz);
      if (v1 > v0) {
        this.vx *= v0 / v1;
        this.vz *= v0 / v1;
      }
      const lost = v0 - Math.min(v0, v1);
      if (lost > 5) {
        this.ev.crash(this, clamp01(lost / 22));
        this.hp -= (Math.max(0, lost - 9) * 3.4) / this.combat.rules.vehicleArmour;
        if (this.hp <= 0) this.wreck(null);
        if (!this.alive) return;
      }
    }

    const reach = this.y + this.drive.reach;
    const hf = this.support(this.x - s2 * t.half, this.z - c2 * t.half, reach);
    const hb = this.support(this.x + s2 * t.half, this.z + c2 * t.half, reach);
    const hl = this.support(this.x - c2 * 0.98, this.z + s2 * 0.98, reach);
    const hr = this.support(this.x + c2 * 0.98, this.z - s2 * 0.98, reach);
    const floor = Math.max((hf + hb) / 2, (hl + hr) / 2 - 0.05, this.support(this.x, this.z, reach) - 0.1);
    const steep = (hf - hb) / (t.half * 2);
    if (steep > 1.15 && fwd > 0) {
      this.vx *= 0.8;
      this.vz *= 0.8;
    }
    this.vy -= GRAVITY * dt;
    this.drive.settle(this, floor, dt);
    if (this.grounded) {
      this.pitch = dampAngle(this.pitch, Math.atan2(hf - hb, t.half * 2), 11, dt);
      this.roll = dampAngle(this.roll, Math.atan2(hr - hl, 1.96), 11, dt);
    } else {
      this.pitch = damp(this.pitch, clamp(this.vy * 0.03, -0.5, 0.4), 1.4, dt);
      this.roll = damp(this.roll, 0, 1, dt);
    }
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
    this.squat = damp(this.squat, 0, 6, dt);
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
    // Aim from the camera's line, then correct from the barrel, so shots land under the crosshair.
    const far = this.combat.trace({ x: this.x + i.aim.x * 3, y: this.y + this.def.height + 0.5, z: this.z + i.aim.z * 3 }, i.aim, 400, (t) => t === this || t === this.driver);
    const d = new THREE.Vector3(far.x - m.x, far.y - m.y, far.z - m.z).normalize();
    d.x += (Math.random() - 0.5) * 0.012;
    d.y += (Math.random() - 0.5) * 0.012;
    d.z += (Math.random() - 0.5) * 0.012;
    d.normalize();
    const h = this.combat.trace(m, d, 400, (t) => t === this || t === this.driver || (t.team !== "neutral" && t.team === this.driver?.team));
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
      if (!t.alive || t === this || t === this.driver || t.team === this.driver.team || t.kind === "canister") continue;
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

  /** Writes the body transform. `dt` of 1 snaps. */
  pose(dt: number): void {
    const root = this.rig.root;
    root.position.set(this.x, this.y, this.z);
    this.quat.setFromEuler(new THREE.Euler(this.pitch, this.yaw, this.roll, "YXZ"));
    root.quaternion.copy(this.quat);
    const j = this.rig.joints;
    if (j.body) {
      j.body.position.y -= this.suspHeave;
      j.body.rotation.x -= this.suspPitch;
      j.body.rotation.z -= this.suspRoll;
    }
    this.drive.pose(this, dt);
    const fwd = this.forwardSpeed;
    const accel = dt > 1e-4 ? clamp((fwd - this.prevFwd) / Math.min(dt, 0.1), -24, 24) : 0;
    this.prevFwd = fwd;
    const susp = this.chassis.step({
      dt: Math.min(dt, 0.1),
      speed: fwd,
      steer: this.steer,
      accel,
      grounded: this.grounded,
    });
    this.suspHeave = susp.heave * 0.28;
    this.suspPitch = susp.pitch * 0.28;
    this.suspRoll = susp.roll * 0.35;
    if (j.body) {
      j.body.position.y += this.suspHeave;
      j.body.rotation.x += this.suspPitch;
      j.body.rotation.z += this.suspRoll;
    }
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
        yaw: this.yaw,
        pitch: this.pitch,
        roll: this.roll,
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

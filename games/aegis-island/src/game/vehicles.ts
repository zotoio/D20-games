import * as THREE from "three";
import { clamp, clamp01, damp, dampAngle, lerp } from "@demos/core";
import type { Rig } from "../render/models.ts";
import type { Stage } from "../render/stage.ts";
import { SEA_LEVEL, type VehicleKind, type VehicleSite } from "../world/types.ts";
import type { Combat, P3, Target } from "./combat.ts";
import type { DamageKind, Team } from "./defs.ts";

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

interface Tune {
  name: string;
  hp: number;
  accel: number;
  top: number;
  boostTop: number;
  reverse: number;
  grip: number;
  slideGrip: number;
  turn: number;
  half: number;
  radius: number;
  height: number;
  ride: number;
}

export const TUNE: Record<VehicleKind, Tune> = {
  rover: { name: "Mule Rover", hp: 420, accel: 11, top: 23, boostTop: 34, reverse: 9, grip: 7.5, slideGrip: 1.5, turn: 1.9, half: 1.32, radius: 1.12, height: 2.3, ride: 0 },
  skiff: { name: "Heron Skiff", hp: 260, accel: 15, top: 32, boostTop: 47, reverse: 11, grip: 1.7, slideGrip: 0.55, turn: 2.1, half: 1.2, radius: 1.15, height: 1.3, ride: 0.95 },
};

const GRAVITY = 17;
const IDLE: DriveInput = { throttle: 0, steer: 0, handbrake: false, boost: false, fire: false, aim: { x: 0, y: 0, z: -1 } };
const TURRET_RATE = 12;

/** One drivable vehicle: arcade tyre or hover model, terrain-fitted body, gun, damage and wreck. */
export class Vehicle implements Target {
  readonly id: string;
  readonly kind = "vehicle";
  readonly type: VehicleKind;
  readonly tune: Tune;
  readonly site: VehicleSite;
  readonly rig: Rig;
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
  private steer = 0;
  private spin = 0;
  private gunCool = 0;
  private gunSide = 1;
  private squat = 0;
  private dustClock = 0;
  private smokeClock = 0;
  private stun = 0;
  private readonly stage: Stage;
  private readonly combat: Combat;
  private readonly ev: VehicleEvents;

  constructor(site: VehicleSite, stage: Stage, combat: Combat, ev: VehicleEvents) {
    this.site = site;
    this.id = site.id;
    this.type = site.kind;
    this.tune = TUNE[site.kind];
    this.h = this.tune.height;
    this.hp = this.tune.hp;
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
    this.hp = this.tune.hp;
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
    const s = this.type === "rover" ? out.set(-0.34, 1.5, 0.16) : out.set(0, 1.12, 0.35);
    return s.applyQuaternion(this.quat).add(this.rig.root.position);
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
    const g = this.stage.collision.groundAt(x, z, y, 1.15);
    if (this.type === "skiff") {
      const inCave = this.stage.collision.inCave(x, g + 0.5, z);
      this.overWater = !inCave && g < SEA_LEVEL;
      return (inCave ? g : Math.max(g, SEA_LEVEL)) + this.tune.ride;
    }
    return g;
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
    if (!input && this.speed < 0.05 && this.grounded && this.type === "rover") return;
    const t = this.tune;
    const c = this.stage.collision;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let fwd = this.forwardSpeed;
    let side = this.vx * cos - this.vz * sin;

    this.boosting = i.boost && i.throttle > 0 && this.boost > 0.02;
    if (this.combat.rules.endlessBoost) this.boost = 1;
    else this.boost = clamp01(this.boost + (this.boosting ? -dt / 3.2 : dt / 7));
    const pace = this.combat.rules.vehicleSpeed;
    const top = (this.boosting ? t.boostTop : t.top) * pace;
    this.throttle = damp(this.throttle, i.throttle, 8, dt);
    const drive = this.grounded || this.type === "skiff" ? 1 : 0.1;
    const accel = t.accel * (this.boosting ? 1.7 : 1) * pace;
    if (i.throttle > 0) fwd += accel * drive * Math.max(0, 1 - Math.max(0, fwd) / top) * dt * (fwd < 0 ? 2.4 : 1.35);
    else if (i.throttle < 0) fwd -= (fwd > 0.5 ? t.accel * 2.1 : t.accel * Math.max(0, 1 + fwd / t.reverse)) * drive * dt;
    else fwd = damp(fwd, 0, this.type === "rover" ? 0.55 : 0.4, dt);
    if (i.handbrake && this.grounded) fwd = damp(fwd, 0, 0.9, dt);
    if (!input && !this.driver) fwd = damp(fwd, 0, 2.5, dt);
    const slope = Math.sin(this.pitch) * GRAVITY * (this.type === "rover" ? 0.72 : 0.5);
    if (this.grounded && (input || Math.abs(this.pitch) > 0.42)) fwd -= slope * dt;

    const grip = (i.handbrake ? t.slideGrip : t.grip) * (this.type === "rover" ? this.combat.grip : 1);
    const before = side;
    side = damp(side, 0, this.grounded ? grip : 0.1, dt);
    this.slip = damp(this.slip, Math.abs(before), 10, dt);
    this.steer = damp(this.steer, i.steer, 7, dt);
    const bite = this.type === "rover" ? clamp(fwd / 6, -1, 1) * lerp(1, 0.55, clamp01(Math.abs(fwd) / t.boostTop)) : lerp(1, 0.62, clamp01(Math.abs(fwd) / t.boostTop)) * (fwd < -1 ? -1 : 1);
    const want = -this.steer * t.turn * bite * (i.handbrake ? 1.45 : 1);
    this.yawRate = damp(this.yawRate, this.grounded || this.type === "skiff" ? want : this.yawRate, 7, dt);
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

    let push = 0;
    for (const s of [-1, 1]) {
      const p = { x: this.x - s2 * t.half * s, y: this.y - (this.type === "skiff" ? 0.5 : 0), z: this.z - c2 * t.half * s };
      const a = { x: p.x, z: p.z };
      push = Math.max(push, c.resolve(p, t.radius, t.height, 0.75));
      this.x += p.x - a.x;
      this.z += p.z - a.z;
      // An off-centre hit turns the nose away from the wall.
      this.yaw += clamp(((p.x - a.x) * c2 - (p.z - a.z) * s2) * -s * 0.12, -0.05, 0.05);
    }
    if (push > 0) {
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

    const reach = this.y + (this.type === "skiff" ? 0.4 : 0.2);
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
    const y0 = this.y;
    this.vy -= GRAVITY * dt;
    if (this.type === "skiff") {
      const gap = floor - this.y;
      if (gap > -0.7) this.vy = damp(this.vy, gap * 9, 9, dt) + GRAVITY * dt * clamp01(1 + gap);
      this.y = Math.max(floor - 0.45, this.y + this.vy * dt);
      this.grounded = gap > -1.1;
    } else {
      this.y += this.vy * dt;
      if (this.y <= floor + 0.02) {
        const hard = -this.vy;
        this.y = damp(this.y, floor, 26, dt);
        if (this.y < floor - 0.35) this.y = floor - 0.35;
        const climb = (this.y - y0) / dt;
        if (!this.grounded && hard > 5) {
          this.squat = Math.min(1, hard / 14);
          this.ev.sound("suspension", this, clamp01(hard / 14));
        }
        this.vy = clamp(climb, -14, 12);
        this.grounded = true;
      } else this.grounded = this.y - floor < 0.16;
    }
    if (this.grounded) {
      this.pitch = dampAngle(this.pitch, Math.atan2(hf - hb, t.half * 2), 11, dt);
      this.roll = dampAngle(this.roll, Math.atan2(hr - hl, 1.96), 11, dt);
    } else {
      this.pitch = damp(this.pitch, clamp(this.vy * 0.03, -0.5, 0.4), 1.4, dt);
      this.roll = damp(this.roll, 0, 1, dt);
    }
    if (this.type === "rover") {
      const depth = SEA_LEVEL - this.y;
      if (depth > 0.7 && !c.inCave(this.x, this.y + 0.5, this.z)) {
        const k = clamp01((depth - 0.7) / 1);
        this.vx = damp(this.vx, 0, 3.4 * k, dt);
        this.vz = damp(this.vz, 0, 3.4 * k, dt);
        if (depth > 2) this.hp -= 24 * dt;
        if (this.hp <= 0) this.wreck(null);
      }
    }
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
    if (this.dustClock <= 0 && this.grounded && (v > 7 || (this.type === "skiff" && this.driver))) {
      this.dustClock = lerp(0.12, 0.028, clamp01(v / 30));
      const back = this.type === "rover" ? 1.3 : 0.6;
      for (const s of [-0.95, 0.95]) {
        const x = this.x + Math.sin(this.yaw) * back + Math.cos(this.yaw) * s;
        const z = this.z + Math.cos(this.yaw) * back - Math.sin(this.yaw) * s;
        const k = clamp01(v / 24) * (this.slip > 4 ? 1.4 : 0.9) + 0.15;
        this.stage.fx.dust(x, this.type === "skiff" ? this.y - 0.9 : this.y, z, this.overWater, k);
      }
    }
    this.smokeClock -= dt;
    if (this.smokeClock <= 0 && this.hp < this.tune.hp * 0.4) {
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
    const m = new THREE.Vector3(this.gunSide * 0.055, 0, this.type === "rover" ? -1.3 : -0.6);
    this.rig.root.updateMatrixWorld();
    gun!.localToWorld(m);
    // Aim from the camera's line, then correct from the barrel, so shots land under the crosshair.
    const far = this.combat.trace({ x: this.x + i.aim.x * 3, y: this.y + this.tune.height + 0.5, z: this.z + i.aim.z * 3 }, i.aim, 400, (t) => t === this || t === this.driver);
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
    const j = this.rig.joints;
    const root = this.rig.root;
    root.position.set(this.x, this.y, this.z);
    this.quat.setFromEuler(new THREE.Euler(this.pitch, this.yaw, this.roll, "YXZ"));
    root.quaternion.copy(this.quat);
    const fwd = this.forwardSpeed;
    if (this.type === "rover") {
      this.spin -= (fwd / 0.48) * dt;
      for (let w = 0; w < 4; w++) {
        j[`spin${w}`]!.rotation.x = this.spin;
        if (w < 2) j[`wheel${w}`]!.rotation.y = -this.steer * 0.5;
      }
      j.steer!.rotation.y = -this.steer * 1.4;
      const k = 1 - Math.exp(-dt * 8);
      j.body!.rotation.z += (clamp(this.yawRate * fwd * 0.0045, -0.09, 0.09) - j.body!.rotation.z) * k;
      j.body!.rotation.x += (clamp(this.throttle * 0.03, -0.05, 0.05) - j.body!.rotation.x) * k;
      j.body!.position.y = -this.squat * 0.14;
    } else {
      const k = 1 - Math.exp(-dt * 6);
      const t = this.stage.fx ? performance.now() / 1000 : 0;
      j.body!.rotation.z += (clamp(this.yawRate * fwd * 0.012, -0.5, 0.5) - j.body!.rotation.z) * k;
      j.body!.rotation.x += (clamp(-this.throttle * 0.07, -0.1, 0.1) - j.body!.rotation.x) * k;
      j.body!.position.y = this.driver ? Math.sin(t * 2.2 + this.x) * 0.035 : -0.18;
      j.pads!.visible = !!this.driver;
    }
    const glow = this.stage.models.glow;
    (j.lamps as THREE.Mesh).material = this.lights ? glow.warm : glow.off;
  }

  dispose(): void {
    this.rig.root.removeFromParent();
  }
}

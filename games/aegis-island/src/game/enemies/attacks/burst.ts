import * as THREE from "three";
import { clamp01 } from "@demos/core";
import type { BurstAttack } from "../../../content/enemies.ts";
import type { Enemy } from "../enemy.ts";
import type { Attack } from "./types.ts";

export class Burst implements Attack {
  private left = 0;
  private clock = 0;
  private readonly e: Enemy;
  private readonly def: BurstAttack;

  constructor(e: Enemy, def: BurstAttack) {
    this.e = e;
    this.def = def;
  }

  rushes(): boolean {
    return false;
  }

  windup(dt: number): void {
    this.e.fight(dt);
    if (this.def.laser !== undefined) this.e.stage.fx.beam(this.muzzle(), this.e.lockPoint, this.def.laser, 0.025, 0.05);
  }

  begin(): void {
    this.left = this.def.shots;
    this.clock = 0;
  }

  strike(dt: number): void {
    const { e, def } = this;
    const t = e.target;
    if (t) e.face(t.x, t.z, dt);
    e.fight(dt);
    this.clock -= dt;
    if (this.clock > 0) return;
    if (this.left-- <= 0) {
      e.beginRecover();
      return;
    }
    this.clock = def.every;
    const aim = e.combat.rules.enemyAim;
    const lock = e.lockPoint;
    if (t) {
      const k = clamp01(0.24 * aim);
      lock.x += (t.x - lock.x) * k;
      lock.y += (t.y + t.h * 0.6 - lock.y) * k;
      lock.z += (t.z - lock.z) * k;
    }
    const m = this.muzzle();
    const err = def.error / aim;
    const d = new THREE.Vector3(lock.x - m.x, lock.y - m.y, lock.z - m.z).normalize();
    d.x += (Math.random() - 0.5) * err * 2;
    d.y += (Math.random() - 0.5) * err;
    d.z += (Math.random() - 0.5) * err * 2;
    d.normalize();
    e.combat.launch({ x: m.x, y: m.y, z: m.z, vx: d.x * def.speed, vy: d.y * def.speed, vz: d.z * def.speed, gravity: 0, size: def.size, color: 0xff4b2b, dmg: def.damage * e.combat.rules.enemyDamage, splash: 0, by: e, team: "aegis", kind: "plasma" });
    e.stage.fx.muzzle(m, d, def.flash, 0xff5a36);
    e.ev.sound(def.sound, m);
    e.ev.bolt(m, { x: m.x + d.x * 60, y: m.y + d.y * 60, z: m.z + d.z * 60 });
  }

  private muzzle(): THREE.Vector3 {
    const { root, joints } = this.e.rig;
    root.updateMatrixWorld();
    return joints[this.def.muzzle.joint]!.localToWorld(new THREE.Vector3(...this.def.muzzle.at));
  }
}

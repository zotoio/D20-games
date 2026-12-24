import { clamp, lerp } from "@demos/core";
import type { PounceAttack } from "../../../content/enemies.ts";
import type { Enemy } from "../enemy.ts";
import type { Attack } from "./types.ts";

export class Pounce implements Attack {
  private readonly e: Enemy;
  private readonly def: PounceAttack;

  constructor(e: Enemy, def: PounceAttack) {
    this.e = e;
    this.def = def;
  }

  rushes(distance: number): boolean {
    return distance > this.def.closeTo;
  }

  windup(dt: number): void {
    this.e.brake(dt);
  }

  begin(): void {
    const e = this.e;
    const t = e.target!;
    const d = Math.max(1, e.dist(t));
    const v = clamp(d * 1.9, 9, 17) * lerp(1, e.combat.rules.enemySpeed, 0.5);
    e.vx = ((t.x + t.vx * 0.3 - e.x) / d) * v;
    e.vz = ((t.z + t.vz * 0.3 - e.z) / d) * v;
    e.vy = this.def.lift;
    e.leap = this.def.airtime;
    e.ev.sound("pounce", e);
  }

  strike(dt: number): void {
    const e = this.e;
    const t = e.target;
    e.leap -= dt;
    if (t && e.leap > 0 && e.dist(t) < 1.9 + t.r * 0.5 && Math.abs(t.y - e.y) < 2.4) {
      t.hit(this.def.damage * e.combat.rules.enemyDamage, e, "melee", { x: t.x, y: t.y + 1, z: t.z });
      e.stage.fx.impact({ x: t.x, y: t.y + 1.1, z: t.z }, { x: 0, y: 1, z: 0 }, "metal", 1);
      e.ev.sound("slash", e);
      e.vx *= -0.35;
      e.vz *= -0.35;
      e.beginRecover();
    } else if (e.leap <= 0) e.beginRecover();
  }
}

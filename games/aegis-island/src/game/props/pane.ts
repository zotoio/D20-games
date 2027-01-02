import type { DamageKind } from "../../content/weapons.ts";
import type { Stage } from "../../render/stage.ts";
import type { Collider } from "../../world/collision.ts";
import type { Combat, P3, Target } from "../combat.ts";

/** A shop window or neon sign that shatters when shot. */
export class Pane implements Target {
  readonly id: string;
  readonly kind = "pane" as const;
  readonly team = "neutral" as const;
  readonly metal: boolean;
  readonly headY = null;
  readonly r: number;
  readonly h: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  vx = 0;
  vy = 0;
  vz = 0;
  alive = true;
  hp = 18;
  private readonly col: Collider;
  private readonly stage: Stage;
  private readonly combat: Combat;
  private readonly glass: boolean;

  constructor(id: string, x: number, y: number, z: number, yaw: number, w: number, h: number, glass: boolean, stage: Stage, combat: Combat) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.z = z;
    this.r = Math.max(0.35, w * 0.5);
    this.h = h;
    this.glass = glass;
    this.metal = !glass;
    this.stage = stage;
    this.combat = combat;
    this.col = stage.collision.addBox(x, y, z, w, h, 0.12, yaw, glass ? "canvas" : "metal");
  }

  hit(dmg: number, _by: Target | null, _kind: DamageKind, at: P3): void {
    if (!this.alive) return;
    this.hp -= dmg;
    const dir = this.combat.shotDir;
    this.stage.fx.shatter(at, dir, this.glass ? "glass" : "metal");
    if (this.hp > 0) return;
    this.alive = false;
    this.col.enabled = false;
    this.stage.fx.shatter({ x: this.x, y: this.y + this.h * 0.5, z: this.z }, dir, this.glass ? "glass" : "metal");
  }
}

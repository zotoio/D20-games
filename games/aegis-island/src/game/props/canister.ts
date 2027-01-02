import type * as THREE from "three";
import type { DamageKind } from "../../content/weapons.ts";
import type { Stage } from "../../render/stage.ts";
import type { Collider } from "../../world/collision.ts";
import type { CanisterSite } from "../../world/types.ts";
import type { Combat, Target } from "../combat.ts";

/** Coolant canister: shoot it and it takes the neighbourhood with it. */
export class Canister implements Target {
  readonly id: string;
  readonly kind = "canister";
  team = "neutral" as const;
  readonly metal = true;
  readonly headY = null;
  readonly r = 0.4;
  readonly h = 1.15;
  readonly vx = 0;
  readonly vy = 0;
  readonly vz = 0;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  alive = true;
  private hp = 24;
  private fuse = -1;
  private by: Target | null = null;
  private readonly model: THREE.Group;
  private readonly col: Collider;
  private readonly stage: Stage;
  private readonly combat: Combat;

  constructor(site: CanisterSite, stage: Stage, combat: Combat) {
    this.id = site.id;
    this.x = site.x;
    this.y = site.y;
    this.z = site.z;
    this.stage = stage;
    this.combat = combat;
    this.model = stage.models.canister();
    this.model.position.set(site.x, site.y, site.z);
    stage.scene.add(this.model);
    this.col = stage.collision.addCylinder(site.x, site.y, site.z, 0.34, 1.1, "metal");
  }

  hit(dmg: number, by: Target | null, kind: DamageKind): void {
    if (kind === "emp") return;
    this.hp -= dmg;
    this.by = by;
    // A short fuse lets chains ripple instead of all going off on one frame.
    if (this.hp <= 0 && this.fuse < 0) this.fuse = kind === "blast" ? 0.14 : 0.03;
  }

  clear(): void {
    this.alive = false;
    this.model.visible = false;
    this.col.enabled = false;
  }

  /** Returns true on the tick it explodes. */
  update(dt: number): boolean {
    if (this.fuse < 0) return false;
    this.fuse -= dt;
    if (this.fuse > 0) return false;
    this.fuse = -1;
    this.clear();
    const p = { x: this.x, y: this.y + 0.6, z: this.z };
    this.stage.fx.burst(p, 9, [0x8a5236, 0x23272a], 8);
    this.stage.fx.breakMachine(p, this.combat.shotDir, true);
    this.stage.fx.shatter(p, this.combat.shotDir, "metal");
    this.combat.explode(p, 6.5, 120, this.by, "wreck");
    return true;
  }
}

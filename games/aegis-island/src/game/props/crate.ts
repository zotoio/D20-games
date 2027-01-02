import { damp } from "@demos/core";
import type { DamageKind } from "../../content/weapons.ts";
import type { Rig } from "../../render/models/index.ts";
import type { Stage } from "../../render/stage.ts";
import type { Collider } from "../../world/collision.ts";
import type { CrateSite } from "../../world/types.ts";
import type { Combat, P3, Target } from "../combat.ts";

export class Crate implements Target {
  opened = false;
  shattered = false;
  readonly site: CrateSite;
  readonly id: string;
  readonly kind = "crate" as const;
  readonly team = "neutral" as const;
  readonly metal = false;
  readonly headY = null;
  readonly r = 0.62;
  readonly h = 0.72;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  vx = 0;
  vy = 0;
  vz = 0;
  alive = true;
  hp = 28;
  private readonly rig: Rig;
  private readonly col: Collider;
  private readonly stage: Stage;
  private readonly combat: Combat;
  private lid = 0;

  constructor(site: CrateSite, stage: Stage, combat: Combat) {
    this.site = site;
    this.id = site.id;
    this.x = site.x;
    this.y = site.y;
    this.z = site.z;
    this.stage = stage;
    this.combat = combat;
    this.rig = stage.models.crate(site.tier);
    this.rig.root.position.set(site.x, site.y - 0.03, site.z);
    this.rig.root.rotation.y = site.yaw;
    stage.scene.add(this.rig.root);
    this.col = stage.collision.addBox(site.x, site.y, site.z, 1.1, 0.7, 0.7, site.yaw, "wood");
  }

  hit(dmg: number, _by: Target | null, _kind: DamageKind, at: P3): void {
    if (!this.alive || this.shattered) return;
    this.hp -= dmg;
    if (this.hp > 0) {
      this.stage.fx.shatter(at, this.combat.shotDir, "wood");
      return;
    }
    this.shatter();
  }

  shatter(): void {
    if (this.shattered) return;
    this.shattered = true;
    this.alive = false;
    this.col.enabled = false;
    this.rig.root.visible = false;
    const p = { x: this.x, y: this.y + 0.35, z: this.z };
    this.stage.fx.shatter(p, this.combat.shotDir, "wood");
    this.stage.fx.burst(p, 10, [0x8a6238, 0x5a3c22, 0xc4a06a], 5.5);
  }

  open(stage: Stage, instant = false): void {
    this.opened = true;
    if (this.shattered) return;
    if (instant) this.lid = 1;
    for (const e of this.rig.eyes) e.material = stage.models.glow.off;
    this.rig.joints.lid!.rotation.x = this.lid * 1.9;
  }

  update(dt: number): void {
    if (!this.opened || this.shattered || this.lid > 0.999) return;
    this.lid = damp(this.lid, 1, 6, dt);
    this.rig.joints.lid!.rotation.x = this.lid * 1.9;
  }
}

import { damp } from "@demos/core";
import type { CacheDef } from "../../content/caches.ts";
import type { Rig } from "../../render/models/index.ts";
import type { Stage } from "../../render/stage.ts";
import type { CacheSite } from "../../world/types.ts";

/** A case holding one weapon. */
export class WeaponCache {
  taken = false;
  seen = false;
  readonly site: CacheSite;
  readonly def: CacheDef;
  private readonly rig: Rig;
  private readonly stage: Stage;
  private lid = 0;

  constructor(site: CacheSite, def: CacheDef, stage: Stage) {
    this.site = site;
    this.def = def;
    this.stage = stage;
    this.rig = stage.models.crate(def.look);
    this.rig.root.position.set(site.x, site.y - 0.03, site.z);
    this.rig.root.rotation.y = site.yaw + Math.PI / 2;
    this.rig.root.scale.setScalar(1.25);
    stage.scene.add(this.rig.root);
    stage.collision.addBox(site.x, site.y, site.z, 1.35, 0.85, 0.85, site.yaw + Math.PI / 2, "metal");
  }

  open(instant = false): void {
    this.taken = this.seen = true;
    for (const e of this.rig.eyes) e.material = this.stage.models.glow.off;
    if (instant) {
      this.lid = 1;
      this.rig.joints.lid!.rotation.x = 1.9;
    } else this.stage.fx.flash({ x: this.site.x, y: this.site.y + 1.4, z: this.site.z }, this.def.beacon, 30, 0.8, 10);
  }

  update(dt: number): void {
    if (!this.taken || this.lid > 0.999) return;
    this.lid = damp(this.lid, 1, 5, dt);
    this.rig.joints.lid!.rotation.x = this.lid * 1.9;
  }

  dispose(): void {
    this.rig.root.removeFromParent();
  }
}

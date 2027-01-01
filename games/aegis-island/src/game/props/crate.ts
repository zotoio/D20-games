import { damp } from "@demos/core";
import type { Rig } from "../../render/models/index.ts";
import type { Stage } from "../../render/stage.ts";
import type { CrateSite } from "../../world/types.ts";

export class Crate {
  opened = false;
  readonly site: CrateSite;
  private readonly rig: Rig;
  private lid = 0;

  constructor(site: CrateSite, stage: Stage) {
    this.site = site;
    this.rig = stage.models.crate(site.tier);
    this.rig.root.position.set(site.x, site.y - 0.03, site.z);
    this.rig.root.rotation.y = site.yaw;
    stage.scene.add(this.rig.root);
    stage.collision.addBox(site.x, site.y, site.z, 1.1, 0.7, 0.7, site.yaw, "wood");
  }

  open(stage: Stage, instant = false): void {
    this.opened = true;
    if (instant) this.lid = 1;
    for (const e of this.rig.eyes) e.material = stage.models.glow.off;
    this.rig.joints.lid!.rotation.x = this.lid * 1.9;
  }

  update(dt: number): void {
    if (!this.opened || this.lid > 0.999) return;
    this.lid = damp(this.lid, 1, 6, dt);
    this.rig.joints.lid!.rotation.x = this.lid * 1.9;
  }
}

import type * as THREE from "three";
import type { Rig } from "../../render/models/index.ts";
import type { Stage } from "../../render/stage.ts";
import type { TerminalSite } from "../../world/types.ts";

export class TerminalProp {
  readonly site: TerminalSite;
  read = false;
  private readonly rig: Rig;
  private readonly stage: Stage;

  constructor(site: TerminalSite, stage: Stage) {
    this.site = site;
    this.stage = stage;
    this.rig = stage.models.terminal();
    this.rig.root.position.set(site.x, site.y, site.z);
    this.rig.root.rotation.y = site.yaw;
    stage.scene.add(this.rig.root);
    stage.collision.addBox(site.x, site.y, site.z, 0.8, 1.5, 0.4, site.yaw);
  }

  markRead(): void {
    this.read = true;
    for (const e of this.rig.eyes) e.material = this.stage.models.glow.human;
    if (this.rig.joints.screen) (this.rig.joints.screen as THREE.Mesh).material = this.stage.models.holoHuman;
  }
}

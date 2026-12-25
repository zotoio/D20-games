import { damp } from "@demos/core";
import { RELAYS, type RelayDef, type RelayId } from "../../content/relays.ts";
import type { Rig } from "../../render/models/index.ts";
import type { Stage } from "../../render/stage.ts";
import type { RelaySite } from "../../world/types.ts";

export class RelayProp {
  readonly id: RelayId;
  readonly site: RelaySite;
  readonly def: RelayDef;
  severed = false;
  /** 0..1 while the shutdown of the final relay runs. */
  overload = 0;
  private readonly rig: Rig;
  private readonly stage: Stage;
  private spin = 1;

  constructor(site: RelaySite, stage: Stage) {
    this.id = site.id;
    this.site = site;
    this.def = RELAYS[site.id];
    this.stage = stage;
    this.rig = stage.models.relay();
    this.rig.root.position.set(site.x, site.y, site.z);
    this.rig.root.rotation.y = site.yaw;
    this.rig.root.scale.set(...this.def.scale);
    stage.scene.add(this.rig.root);
    stage.collision.addCylinder(site.x, site.y, site.z, this.def.core, 9);
    const p = this.panel;
    stage.collision.addBox(p.x, site.y, p.z, 0.9, 1.2, 0.5, site.yaw);
  }

  /** Ground position of the control panel. */
  get panel(): { x: number; y: number; z: number } {
    const d = 2.25 * this.rig.root.scale.x;
    return { x: this.site.x + Math.sin(this.site.yaw) * d, y: this.site.y, z: this.site.z + Math.cos(this.site.yaw) * d };
  }

  sever(): void {
    this.severed = true;
    for (const e of this.rig.eyes) e.material = this.stage.models.glow.off;
    if (this.rig.joints.beam) this.rig.joints.beam.visible = false;
  }

  update(dt: number, time: number): void {
    this.spin = damp(this.spin, this.severed ? 0 : 1 + this.overload * 7, 0.8, dt);
    for (let i = 0; i < 3; i++) {
      const r = this.rig.joints[`ring${i}`]!;
      r.rotation.y += dt * this.spin * (i % 2 ? -0.8 : 1) * (0.6 + i * 0.3);
      r.rotation.x = this.severed ? damp(r.rotation.x, 0.16 * (i - 1), 1.4, dt) : Math.sin(time * 0.7 + i) * 0.05 * this.spin;
    }
    const beam = this.rig.joints.beam;
    if (beam && !this.severed) {
      const pulse = 1 + Math.sin(time * 2.6 + this.site.x * 0.05) * 0.12 + this.overload * (1.2 + Math.sin(time * 22) * 0.35);
      beam.scale.set(pulse, 1 + this.overload * 0.4, pulse);
    }
  }
}

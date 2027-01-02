import * as THREE from "three";
import { dampAngle, wrapAngle } from "@demos/core";
import { NPCS, type NpcDef } from "../content/story/index.ts";
import type { Stage } from "../render/stage.ts";
import type { NpcSite } from "../world/types.ts";
import { HumanView, disposeTag, nameTag, placeNameTag } from "./human.ts";

/** Someone to talk to. They stand their ground, idle, and look at you when you come close. */
export class Npc {
  readonly id: string;
  readonly def: NpcDef;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  talking = false;
  private yaw: number;
  private readonly home: number;
  private readonly view: HumanView;
  private readonly tag: THREE.Sprite;
  private readonly fill: THREE.PointLight;
  private readonly stage: Stage;

  constructor(site: NpcSite, stage: Stage) {
    this.stage = stage;
    this.id = site.id;
    this.def = NPCS[site.id]!;
    this.x = site.x;
    this.z = site.z;
    this.y = stage.collision.groundAt(site.x, site.z, site.y + 1);
    this.yaw = this.home = site.yaw;
    const l = this.def.look;
    this.view = new HumanView(stage, stage.models.human(site.id, l.suit, l.armor, stage.models.glow.human, l), !!l.armed);
    this.tag = nameTag(this.def.name, "#7fe6da");
    this.view.rig.root.add(this.tag);
    this.fill = new THREE.PointLight(0xd5e4f2, 0, 9, 1.4);
    this.fill.position.set(0.2, 1.55, 0.7);
    this.view.rig.root.add(this.fill);
    stage.collision.addCylinder(this.x, this.y, this.z, 0.34, 1.8, "flesh");
  }

  update(dt: number, me: { x: number; y: number; z: number }): void {
    const dx = me.x - this.x;
    const dz = me.z - this.z;
    const d = Math.hypot(dx, dz);
    if (d > 140) {
      this.view.rig.root.visible = false;
      return;
    }
    this.view.rig.root.visible = true;
    this.tag.visible = d < 16;
    const near = d < 9;
    const to = Math.atan2(-dx, -dz);
    this.yaw = dampAngle(this.yaw, this.talking || (near && Math.abs(wrapAngle(to - this.yaw)) > 0.9) ? to : near ? this.yaw : this.home, this.talking ? 5 : 2, dt);
    this.view.headYaw = near ? wrapAngle(to - this.yaw) : 0;
    this.view.update(dt, { x: this.x, y: this.y, z: this.z, yaw: this.yaw, pitch: 0, vx: 0, vz: 0, crouch: false, air: false, seated: false, idle: !this.talking, talking: this.talking });
    this.fill.intensity = this.stage.sky.night * 14;
    placeNameTag(this.tag, this.view.rig.joints.head, this.view.rig.root, d);
  }

  dispose(): void {
    disposeTag(this.tag);
    this.fill.dispose();
    this.view.dispose();
  }
}

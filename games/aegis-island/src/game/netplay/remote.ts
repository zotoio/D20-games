import type * as THREE from "three";
import { damp, dampAngle } from "@demos/core";
import type { DamageKind } from "../../content/weapons.ts";
import type { Card } from "../../net/client.ts";
import type { Target } from "../combat.ts";
import type { Game } from "../game.ts";
import { HumanView, disposeTag, nameTag } from "../human.ts";
import type { Vehicle } from "../vehicles/vehicle.ts";

const SUITS = [0x4f5a45, 0x3c4a5a, 0x5a4a3c, 0x55454f];

/** Another human on the island. */
export class Remote implements Target {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly kind = "remote";
  team: "resistance" | "corsair";
  readonly metal = false;
  readonly headY = 1.45;
  readonly r = 0.42;
  h = 1.8;
  alive = false;
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  hp = 100;
  flags = 0;
  vehicle: Vehicle | null = null;
  seenAt = 0;
  private readonly to = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  private readonly view: HumanView;
  private readonly tag: THREE.Sprite;
  private readonly report: (r: Remote, dmg: number, by: Target | null, kind: DamageKind) => void;

  constructor(card: Card, i: number, pvp: boolean, game: Game, report: Remote["report"]) {
    this.id = card.id;
    this.name = this.label = card.name;
    this.team = pvp ? "corsair" : "resistance";
    this.report = report;
    const m = game.stage.models;
    this.view = new HumanView(game.stage, m.human(`remote-${i % 4}-${pvp}`, SUITS[i % 4]!, pvp ? 0x8a5236 : 0x2c6f6a, pvp ? m.glow.loot : m.glow.human, { armed: true, pack: i % 2 === 0 }), true);
    this.view.rig.root.visible = false;
    this.tag = nameTag(card.name, pvp ? "#f0c35a" : "#7fe6da");
    this.view.rig.root.add(this.tag);
  }

  hit(dmg: number, by: Target | null, kind: DamageKind): void {
    this.view.hit();
    this.report(this, dmg, by, kind);
  }

  follow(x: number, y: number, z: number, yaw: number, pitch: number, flags: number, hp: number): void {
    if (!this.alive || Math.hypot(x - this.x, z - this.z) > 25) Object.assign(this, { x, y, z, yaw });
    Object.assign(this.to, { x, y, z, yaw, pitch });
    this.flags = flags;
    this.hp = hp;
    this.h = flags & 1 ? 1.25 : 1.8;
    this.alive = hp > 0;
    this.seenAt = performance.now();
  }

  step(dt: number): void {
    const x = damp(this.x, this.to.x, 12, dt);
    const z = damp(this.z, this.to.z, 12, dt);
    this.vx = (x - this.x) / dt;
    this.vz = (z - this.z) / dt;
    this.x = x;
    this.z = z;
    this.y = damp(this.y, this.to.y, 14, dt);
    this.yaw = dampAngle(this.yaw, this.to.yaw, 14, dt);
    this.pitch = damp(this.pitch, this.to.pitch, 14, dt);
    this.view.rig.root.visible = this.alive;
    if (this.alive) this.view.update(dt, { x: this.x, y: this.vehicle ? this.y - 0.1 : this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, vx: this.vx, vz: this.vz, crouch: !!(this.flags & 1), air: !!(this.flags & 4), seated: !!this.vehicle, idle: false });
  }

  dispose(): void {
    if (this.vehicle) this.vehicle.remote = false;
    disposeTag(this.tag);
    this.view.dispose();
  }
}

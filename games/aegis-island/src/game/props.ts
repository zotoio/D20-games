import * as THREE from "three";
import { SeededRng, damp } from "@demos/core";
import type { Rig } from "../render/models.ts";
import type { Stage } from "../render/stage.ts";
import type { Collider } from "../world/collision.ts";
import type { CanisterSite, CrateSite, RelaySite, TerminalSite } from "../world/types.ts";
import type { Combat, Target } from "./combat.ts";
import type { DamageKind, ItemId, RelayId, WeaponId } from "./defs.ts";

export type Loot = { kind: "item"; id: ItemId; n: number } | { kind: "ammo"; id: WeaponId; n: number } | { kind: "weapon"; id: WeaponId };

/** Crate contents come from the island seed and crate id, so co-op players find the same things. */
export function rollCrate(seed: number, site: CrateSite): Loot[] {
  const rng = new SeededRng(seed).fork(site.id);
  const out: Loot[] = [];
  if (site.id === "crate-0") out.push({ kind: "weapon", id: "scatter" });
  if (site.tier === 3) out.push({ kind: "weapon", id: rng.chance(0.5) ? "rail" : "arc" });
  const ammo = rng.pick(["rifle", "rifle", "scatter", "arc", "rail"] as const);
  out.push({ kind: "ammo", id: "rifle", n: rng.int(30, 60) });
  if (ammo !== "rifle") out.push({ kind: "ammo", id: ammo, n: ammo === "scatter" ? rng.int(6, 12) : rng.int(2, 5) });
  out.push({ kind: "item", id: rng.pick(["med", "med", "cell", "emp"] as const), n: 1 });
  if (site.tier >= 2) out.push({ kind: "item", id: "shard", n: site.tier - 1 }, { kind: "item", id: rng.pick(["cell", "emp", "med"] as const), n: 1 });
  return out;
}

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
    stage.collision.addBox(site.x, site.y, site.z, 1.1, 0.7, 0.7, site.yaw);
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
    this.col = stage.collision.addCylinder(site.x, site.y, site.z, 0.34, 1.1);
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
    this.combat.explode(p, 6.5, 120, this.by, "wreck");
    return true;
  }
}

export class RelayProp {
  readonly id: RelayId;
  readonly site: RelaySite;
  severed = false;
  /** 0..1 while the nexus shutdown runs. */
  overload = 0;
  private readonly rig: Rig;
  private readonly stage: Stage;
  private spin = 1;

  constructor(site: RelaySite, stage: Stage) {
    this.id = site.id;
    this.site = site;
    this.stage = stage;
    this.rig = stage.models.relay();
    this.rig.root.position.set(site.x, site.y, site.z);
    this.rig.root.rotation.y = site.yaw;
    if (site.id === "caves") this.rig.root.scale.set(0.82, 0.72, 0.82);
    if (site.id === "nexus") this.rig.root.scale.setScalar(1.5);
    stage.scene.add(this.rig.root);
    stage.collision.addCylinder(site.x, site.y, site.z, site.id === "nexus" ? 2.5 : 1.6, 9);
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
  }

  update(dt: number, time: number): void {
    this.spin = damp(this.spin, this.severed ? 0 : 1 + this.overload * 7, 0.8, dt);
    for (let i = 0; i < 3; i++) {
      const r = this.rig.joints[`ring${i}`]!;
      r.rotation.y += dt * this.spin * (i % 2 ? -0.8 : 1) * (0.6 + i * 0.3);
      r.rotation.x = this.severed ? damp(r.rotation.x, 0.16 * (i - 1), 1.4, dt) : Math.sin(time * 0.7 + i) * 0.05 * this.spin;
    }
  }
}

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
  }
}

/** Dropped loot. Bobs, glows, and flies to you when you get close. */
export class Pickup {
  readonly loot: Loot;
  x: number;
  y: number;
  z: number;
  age = 0;
  private readonly model: THREE.Group;
  private vy = 4;

  constructor(loot: Loot, x: number, y: number, z: number, stage: Stage) {
    this.loot = loot;
    this.x = x;
    this.y = y;
    this.z = z;
    this.model = stage.models.pickup(loot.kind === "item" ? loot.id : loot.kind);
    stage.scene.add(this.model);
  }

  /** Returns true once collected. */
  update(dt: number, stage: Stage, me: { x: number; y: number; z: number; alive: boolean }): boolean {
    this.age += dt;
    const dx = me.x - this.x;
    const dy = me.y + 0.9 - this.y;
    const dz = me.z - this.z;
    const d = Math.hypot(dx, dy, dz);
    if (me.alive && this.age > 0.5 && d < 4.5) {
      const k = Math.min(1, dt * (3 + 14 * (1 - d / 4.5)));
      this.x += dx * k;
      this.y += dy * k;
      this.z += dz * k;
      if (d < 0.9) return true;
    } else {
      this.vy -= 14 * dt;
      this.y += this.vy * dt;
      const g = stage.collision.groundAt(this.x, this.z, this.y + 0.3) + 0.35;
      if (this.y < g) {
        this.y = g;
        this.vy = 0;
      }
    }
    this.model.position.set(this.x, this.y + Math.sin(this.age * 2.4) * 0.07, this.z);
    this.model.rotation.y = this.age * 1.4;
    return false;
  }

  dispose(): void {
    this.model.removeFromParent();
  }
}

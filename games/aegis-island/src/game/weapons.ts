import * as THREE from "three";
import { clamp, damp, lerp } from "@demos/core";
import type { Rig } from "../render/models.ts";
import type { Stage } from "../render/stage.ts";
import type { Combat, P3, Target } from "./combat.ts";
import { WEAPONS, WEAPON_ORDER, damageScale, type WeaponDef, type WeaponId } from "./defs.ts";
import type { Player } from "./player.ts";
import type { Inventory } from "./save.ts";

export interface WeaponEvents {
  sound(name: string, p: P3 | null, gain?: number): void;
  shot(w: WeaponId, o: P3, e: P3): void;
  empty(): void;
  shake(k: number): void;
}

const HIP: Record<WeaponId, readonly [number, number, number]> = {
  rifle: [0.135, -0.135, -0.36],
  scatter: [0.14, -0.14, -0.33],
  rail: [0.15, -0.15, -0.36],
  arc: [0.155, -0.15, -0.36],
};

/** First-person weapon: firing, recoil, reloads, and all of the viewmodel's movement. */
export class WeaponView {
  current: WeaponId;
  aim = 0;
  reloading = 0;
  /** Current cone half angle, drawn by the crosshair. */
  spread = 0;
  recoilPitch = 0;
  recoilYaw = 0;
  private readonly stage: Stage;
  private readonly combat: Combat;
  private readonly player: Player;
  private readonly inv: Inventory;
  private readonly ev: WeaponEvents;
  private readonly rigs = new Map<WeaponId, Rig>();
  private readonly holder = new THREE.Group();
  private cooldown = 0;
  private triggerHeld = false;
  private swap = 0;
  private pending: WeaponId | null = null;
  private kick = 0;
  private kickRot = 0;
  private bloom = 0;
  private swayX = 0;
  private swayY = 0;
  private bob = 0;
  private slide = 0;
  private time = 0;
  private sprint = 0;

  constructor(stage: Stage, combat: Combat, player: Player, inv: Inventory, ev: WeaponEvents) {
    this.stage = stage;
    this.combat = combat;
    this.player = player;
    this.inv = inv;
    this.ev = ev;
    this.current = inv.equipped;
    stage.viewCamera.add(this.holder);
    for (const id of WEAPON_ORDER) {
      const rig = stage.models.weapon(id);
      rig.root.visible = id === this.current;
      this.holder.add(rig.root);
      this.rigs.set(id, rig);
    }
  }

  get def(): WeaponDef {
    return WEAPONS[this.current];
  }

  equip(id: WeaponId): void {
    if (!this.inv.weapons.includes(id) || (id === this.current && !this.pending)) return;
    this.pending = id;
    this.reloading = 0;
    this.ev.sound("swap", null);
  }

  cycle(dir: number): void {
    const own = WEAPON_ORDER.filter((w) => this.inv.weapons.includes(w));
    const i = own.indexOf(this.pending ?? this.current);
    this.equip(own[(i + dir + own.length) % own.length]!);
  }

  reload(): void {
    const a = this.inv.ammo[this.current];
    if (this.reloading > 0 || this.pending || a.mag >= this.def.mag || (a.reserve <= 0 && !this.combat.rules.infiniteAmmo)) return;
    this.reloading = this.def.reload;
    this.ev.sound(`reload-${this.current}`, null);
  }

  /** Muzzle position in the world, approximated from the camera so tracers start at the barrel. */
  muzzle(): THREE.Vector3 {
    const cam = this.stage.camera;
    const v = new THREE.Vector3(lerp(0.17, 0, this.aim), lerp(-0.13, -0.07, this.aim), -0.85);
    return v.applyQuaternion(cam.quaternion).add(cam.position);
  }

  step(dt: number, fire: boolean, aim: boolean): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.bloom = damp(this.bloom, 0, 7, dt);
    const d = this.def;
    const p = this.player;
    this.aim = damp(this.aim, aim && !this.pending && this.reloading <= 0 && !p.sprinting ? 1 : 0, 14, dt);
    if (this.pending) {
      this.swap = Math.min(1, this.swap + dt * 5.5);
      if (this.swap >= 1) {
        this.rigs.get(this.current)!.root.visible = false;
        this.current = this.inv.equipped = this.pending;
        this.rigs.get(this.current)!.root.visible = true;
        this.pending = null;
        this.cooldown = Math.max(this.cooldown, 0.12);
      }
    } else this.swap = Math.max(0, this.swap - dt * 5);

    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        this.reloading = 0;
        const a = this.inv.ammo[this.current];
        const free = this.combat.rules.infiniteAmmo;
        const n = free ? d.mag - a.mag : Math.min(d.mag - a.mag, a.reserve);
        a.mag += n;
        if (!free) a.reserve -= n;
      }
    }
    const move = clamp(p.speed / 8, 0, 1) * 0.012 + (p.grounded ? 0 : 0.014) - (p.crouching ? 0.003 : 0);
    this.spread = Math.max(0.0002, lerp(d.spread[0] + move, d.spread[1], this.aim) + this.bloom);

    if (fire && !this.pending && this.reloading <= 0 && this.cooldown <= 0 && (d.auto || !this.triggerHeld)) {
      const a = this.inv.ammo[this.current];
      if (a.mag > 0) {
        a.mag--;
        this.fire(d);
      } else {
        this.cooldown = 0.25;
        if (!this.triggerHeld || this.combat.rules.autoReload) this.ev.sound("empty", null);
        if (a.reserve > 0 || this.combat.rules.infiniteAmmo) {
          if (this.combat.rules.autoReload) this.reload();
        }
        else this.ev.empty();
      }
    }
    this.triggerHeld = fire;
  }

  private fire(d: WeaponDef): void {
    this.cooldown = 1 / d.rate;
    const cam = this.stage.camera;
    const o = cam.position;
    const m = this.muzzle();
    const dir = new THREE.Vector3();
    const dmg = d.damage * damageScale(this.inv.upgrades[d.id]) * this.combat.rules.playerDamage;
    const own = (t: Target) => t === (this.player as Target);
    let end: P3 = o;
    for (let i = 0; i < d.pellets; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.sqrt(Math.random()) * this.spread;
      dir.set(Math.cos(a) * s, Math.sin(a) * s, -1).normalize().applyQuaternion(cam.quaternion);
      if (d.id === "arc") {
        this.combat.launch({ x: m.x, y: m.y, z: m.z, vx: dir.x * 46 + this.player.vx * 0.4, vy: dir.y * 46 + 2.6, vz: dir.z * 46 + this.player.vz * 0.4, gravity: 16, size: 0.16, color: 0xffb060, dmg, splash: 5.5, by: this.player, team: this.player.team, kind: "arc", trail: true });
        end = { x: m.x + dir.x * 46, y: m.y + dir.y * 46, z: m.z + dir.z * 46 };
        continue;
      }
      let from: P3 = o;
      let left = d.range;
      // The rail passes through the first target it kills time on; everything else stops at the first hit.
      const pierced = new Set<Target>();
      for (let pass = 0; pass < (d.id === "rail" ? 3 : 1); pass++) {
        const h = this.combat.trace(from, dir, left, (t) => own(t) || pierced.has(t));
        end = h;
        this.combat.impactFx(h, d.id === "rail" ? 2.4 : 1);
        if (!h.target) break;
        const fall = h.t > d.falloff ? Math.max(0.35, 1 - (h.t - d.falloff) / (d.range - d.falloff)) : 1;
        this.combat.strike(h, dmg * fall, this.player, d.id);
        pierced.add(h.target);
        left -= h.t;
        from = { x: h.x, y: h.y, z: h.z };
      }
      if (d.id === "rail") this.stage.fx.rail(m, end);
      else this.stage.fx.tracer(m, end, "human");
    }
    cam.getWorldDirection(dir);
    this.stage.fx.muzzle(m, dir, d.id === "rifle" ? 0.7 : 1.2, d.id === "rail" ? 0x8ff5ee : 0xffb060);
    this.stage.viewKick(d.id === "rifle" ? 2.2 : 5);
    const k = d.recoil * lerp(1, 0.62, this.aim) * (this.player.crouching ? 0.75 : 1) * this.combat.rules.recoil;
    this.recoilPitch += k;
    this.recoilYaw += (Math.random() - 0.5) * k * 0.8;
    this.bloom = Math.min(0.03, this.bloom + d.recoil * 0.35);
    this.kick = Math.min(1.4, this.kick + (d.id === "rifle" ? 0.34 : 1));
    this.kickRot = Math.min(1.4, this.kickRot + (d.id === "rifle" ? 0.22 : 1));
    this.slide = 1;
    this.ev.sound(`fire-${d.id}`, null);
    this.ev.shake(d.id === "rifle" ? 0.05 : 0.28);
    this.ev.shot(d.id, m, end);
    this.combat.noise(this.player, d.noise, this.player.team);
  }

  /** Visual motion only, once per rendered frame. */
  animate(dt: number, lookX: number, lookY: number): void {
    this.time += dt;
    const p = this.player;
    const rig = this.rigs.get(this.current)!;
    this.kick = damp(this.kick, 0, 13, dt);
    this.kickRot = damp(this.kickRot, 0, 10, dt);
    this.slide = damp(this.slide, 0, this.current === "scatter" ? 5 : 22, dt);
    this.swayX = damp(this.swayX, clamp(-lookX * 0.0011, -0.05, 0.05), 9, dt);
    this.swayY = damp(this.swayY, clamp(lookY * 0.0011, -0.045, 0.045), 9, dt);
    this.bob = damp(this.bob, p.grounded ? clamp(p.speed / 6, 0, 1.4) : 0, 8, dt);
    this.sprint = damp(this.sprint, p.sprinting && p.speed > 5 && this.reloading <= 0 ? 1 : 0, 9, dt);
    const a = this.aim;
    const free = (1 - a * 0.88) * this.combat.rules.weaponSway;
    const phase = p.stride * Math.PI;
    const hip = HIP[this.current];
    const ads = rig.joints.ads!.position;
    const x = lerp(hip[0], 0, a) + this.swayX * free + Math.cos(phase) * 0.012 * this.bob * free;
    const y = lerp(hip[1], -ads.y, a) + this.swayY * free - Math.abs(Math.sin(phase)) * 0.014 * this.bob * free + Math.sin(this.time * 1.4) * 0.0018 * free - p.land * 0.05 - (p.grounded ? 0 : clamp(-p.vy * 0.003, -0.02, 0.03));
    const z = lerp(hip[2], -ads.z - 0.14, a) + this.kick * lerp(0.055, 0.03, a);
    // Reload: tilt in, drop the magazine with the left hand, bring it back, settle.
    const total = this.def.reload;
    const r = this.reloading > 0 ? 1 - this.reloading / total : 0;
    const tilt = this.reloading > 0 ? Math.sin(Math.min(1, r * 3.2) * Math.PI * 0.5) * (r > 0.8 ? (1 - r) / 0.2 : 1) : 0;
    const drop = this.reloading > 0 ? Math.sin(clamp((r - 0.12) / 0.6, 0, 1) * Math.PI) : 0;
    this.holder.position.set(x + tilt * 0.02, y - this.swap * 0.34 - tilt * 0.035 - this.sprint * 0.03, z + this.sprint * 0.05);
    this.holder.rotation.set(
      this.kickRot * lerp(0.09, 0.022, a) - this.swap * 0.9 + tilt * 0.34 + this.swayY * 1.6 * free - this.sprint * 0.28,
      lerp(0.02, 0, a) + this.swayX * 1.8 * free + this.sprint * 0.62 + tilt * 0.12,
      tilt * 0.42 + this.swayX * 1.4 * free + Math.cos(phase) * 0.012 * this.bob * free + this.sprint * 0.12,
    );
    const { mag, left, slide } = rig.joints;
    mag!.position.set(-drop * 0.05, -drop * 0.26, drop * 0.08);
    const base = (left!.userData.base ??= left!.position.clone()) as THREE.Vector3;
    left!.position.set(base.x - drop * 0.06, base.y - drop * 0.3, base.z + drop * 0.2 + (this.current === "scatter" ? this.slide * 0.1 : 0));
    slide!.position.z = this.slide * (this.current === "scatter" ? 0.1 : 0.045);
    if (this.current === "arc") mag!.rotation.z = damp(mag!.rotation.z, (this.inv.ammo.arc.mag * Math.PI) / 3, 12, dt);
  }

  get zoom(): number {
    return lerp(1, 1 + (this.def.zoom - 1) * this.combat.rules.aimZoom, this.aim);
  }

  dispose(): void {
    this.holder.removeFromParent();
  }
}

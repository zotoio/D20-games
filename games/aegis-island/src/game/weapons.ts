import * as THREE from "three";
import { clamp, damp, lerp } from "@demos/core";
import { WEAPONS, WEAPON_IDS, damageScale, type LobShot, type StreamShot, type Weapon, type WeaponId } from "../content/weapons.ts";
import type { Rig } from "../render/models/index.ts";
import { LaserFx, viewToWorld } from "../render/models/weapons/blue-sight.ts";
import type { Stage } from "../render/stage.ts";
import type { Combat, P3, Target } from "./combat.ts";
import type { Player } from "./player.ts";
import type { Inventory } from "./save.ts";
import { motionGain } from "./settings.ts";

/** Day-1 hip placement from 9ac504a4. */
const HIP: Record<WeaponId, readonly [number, number, number]> = {
  pistol: [0.12, -0.125, -0.36],
  rifle: [0.135, -0.135, -0.36],
  hmg: [0.148, -0.148, -0.38],
  scatter: [0.14, -0.14, -0.33],
  rail: [0.15, -0.15, -0.36],
  flame: [0.142, -0.142, -0.35],
  arc: [0.155, -0.15, -0.36],
};

export interface WeaponEvents {
  sound(name: string, p: P3 | null, gain?: number): void;
  shot(w: WeaponId, o: P3, e: P3): void;
  empty(): void;
  shake(k: number): void;
  patchSettings(patch: { weaponLaser: boolean }): void;
  haptics(): boolean;
  spray?(shot: StreamShot, from: P3, dir: P3, dmg: number, kind: WeaponId, gap: number): P3;
}

/** The start of a lobbed round's flight. Other players' rounds use it too, so both screens agree. */
export const lob = (shot: LobShot, from: P3, dir: P3) => ({
  x: from.x, y: from.y, z: from.z, vx: dir.x * shot.speed, vy: dir.y * shot.speed + shot.lift, vz: dir.z * shot.speed, gravity: shot.gravity, size: shot.size, color: shot.color, trail: true,
});

const buzz = (ms: number, on: boolean) => {
  if (!on) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* haptics are optional */
  }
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
  fovPunch = 0;
  heat = 0;
  spin = 0;
  /** Soundtrack lift from recent heavy fire. */
  menace = 0;
  private bursts = 0;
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
  private readonly laserFx: LaserFx;
  private readonly laserFrom = new THREE.Vector3();
  private readonly laserTo = new THREE.Vector3();
  private readonly laserDir = new THREE.Vector3();
  private readonly viewMuzzle = new THREE.Vector3();
  private readonly viewQuat = new THREE.Quaternion();
  private readonly barrelDir = new THREE.Vector3();

  constructor(stage: Stage, combat: Combat, player: Player, inv: Inventory, ev: WeaponEvents) {
    this.stage = stage;
    this.combat = combat;
    this.player = player;
    this.inv = inv;
    this.ev = ev;
    this.current = inv.equipped;
    this.laserFx = new LaserFx(stage.scene);
    stage.viewCamera.add(this.holder);
    for (const id of WEAPON_IDS) {
      const rig = stage.models.weapon(id, stage.drawn);
      rig.root.visible = id === this.current;
      this.holder.add(rig.root);
      this.rigs.set(id, rig);
    }
  }

  get laserOn(): boolean {
    return this.combat.rules.weaponLaser;
  }

  toggleLaser(): void {
    const next = !this.combat.rules.weaponLaser;
    this.combat.rules.weaponLaser = next;
    this.ev.patchSettings({ weaponLaser: next });
  }

  get def(): Weapon {
    return WEAPONS[this.current];
  }

  equip(id: WeaponId): void {
    if (!this.inv.weapons.includes(id) || (id === this.current && !this.pending)) return;
    this.pending = id;
    this.reloading = 0;
    this.ev.sound("swap", null);
  }

  cycle(dir: number): void {
    const own = WEAPON_IDS.filter((w) => this.inv.weapons.includes(w));
    const i = own.indexOf(this.pending ?? this.current);
    this.equip(own[(i + dir + own.length) % own.length]!);
  }

  reload(): void {
    const a = this.inv.ammo[this.current];
    if (this.reloading > 0 || this.pending || a.mag >= this.def.mag || (a.reserve <= 0 && !this.combat.rules.infiniteAmmo)) return;
    this.reloading = this.def.reload;
    this.ev.sound(`reload-${this.current}`, null);
  }

  /** Muzzle position in the world, taken from the barrel-tip joint so tracers leave the gun. */
  muzzle(): THREE.Vector3 {
    const rig = this.rigs.get(this.current);
    const joint = rig?.joints.muzzle;
    if (joint) {
      this.holder.updateWorldMatrix(true, true);
      joint.getWorldPosition(this.viewMuzzle);
      return viewToWorld(this.stage, this.viewMuzzle, new THREE.Vector3());
    }
    const cam = this.stage.camera;
    const v = new THREE.Vector3(lerp(0.17, 0, this.aim), lerp(-0.13, -0.07, this.aim), -0.85);
    return v.applyQuaternion(cam.quaternion).add(cam.position);
  }

  step(dt: number, fire: boolean, aim: boolean): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.bloom = damp(this.bloom, 0, 7, dt);
    const d = this.def;
    this.menace = Math.max(0, this.menace - dt * 0.05);
    if (d.heat) this.heat = Math.max(0, this.heat - d.heat.cool * dt * (fire ? 0.15 : 1));
    if (d.spinup) this.spin = fire ? Math.min(1, this.spin + dt / d.spinup) : Math.max(0, this.spin - dt * 2.4);
    else this.spin = 1;
    const p = this.player;
    this.aim = damp(this.aim, aim && !this.pending && this.reloading <= 0 && !p.sprinting ? 1 : 0, 14, dt);
    if (this.pending) {
      this.swap = Math.min(1, this.swap + dt * 5.5);
      if (this.swap >= 1) {
        this.rigs.get(this.current)!.root.visible = false;
        this.current = this.inv.equipped = this.pending;
        this.rigs.get(this.current)!.root.visible = true;
        this.pending = null;
        this.heat = this.spin = 0;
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
    this.spread = Math.max(0.0002, lerp(d.spread[0] + move, d.spread[1], this.aim) + this.bloom + this.heat);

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

  private fire(d: Weapon): void {
    const rate = d.spinup ? lerp(d.rate * 0.35, d.rate, this.spin) : d.rate;
    this.cooldown = 1 / rate;
    if (d.heat) this.heat = Math.min(d.heat.max, this.heat + d.heat.rise);
    if (d.menace) this.menace = d.menace;
    const cam = this.stage.camera;
    const o = cam.position;
    this.stage.fx.lookFrom(o);
    const m = this.muzzle();
    const dir = new THREE.Vector3();
    const dmg = d.damage * damageScale(this.inv.upgrades[d.id]) * this.combat.rules.playerDamage;
    const { shot, feel } = d;
    const own = (t: Target) => t === (this.player as Target);
    let end: P3 = o;
    for (let i = 0; i < d.pellets; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.sqrt(Math.random()) * this.spread;
      dir.set(Math.cos(a) * s, Math.sin(a) * s, -1).normalize().applyQuaternion(cam.quaternion);
      if (shot.kind === "stream") {
        dir.set(0, 0, -1).applyQuaternion(cam.quaternion);
        end = this.ev.spray?.(shot, m, dir, dmg, d.id, 1 / d.rate) ?? o;
        continue;
      }
      if (shot.kind === "lob") {
        this.combat.launch({ ...lob(shot, m, dir), vx: dir.x * shot.speed + this.player.vx * 0.4, vz: dir.z * shot.speed + this.player.vz * 0.4, dmg, splash: shot.splash, by: this.player, team: this.player.team, kind: d.id });
        end = { x: m.x + dir.x * shot.speed, y: m.y + dir.y * shot.speed, z: m.z + dir.z * shot.speed };
        continue;
      }
      let from: P3 = o;
      let left = d.range;
      const pierced = new Set<Target>();
      for (let pass = 0; pass < shot.targets; pass++) {
        const h = this.combat.trace(from, dir, left, (t) => own(t) || pierced.has(t));
        end = h;
        this.combat.impactFx(h, shot.impact);
        if (!h.target) break;
        const fall = h.t > d.falloff ? Math.max(0.35, 1 - (h.t - d.falloff) / (d.range - d.falloff)) : 1;
        this.combat.strike(h, dmg * fall, this.player, d.id);
        pierced.add(h.target);
        left -= h.t;
        from = { x: h.x, y: h.y, z: h.z };
      }
      if (shot.trail === "rail") this.stage.fx.rail(m, end);
      else this.stage.fx.tracer(m, end, "human");
    }
    cam.getWorldDirection(dir);
    const rig = this.rigs.get(this.current)!;
    this.holder.updateWorldMatrix(true, true);
    rig.joints.muzzle!.getWorldPosition(this.viewMuzzle);
    rig.joints.muzzle!.getWorldQuaternion(this.viewQuat);
    this.barrelDir.set(0, 0, -1).applyQuaternion(this.viewQuat);
    this.barrelDir.applyQuaternion(this.stage.viewCamera.quaternion).applyQuaternion(this.stage.camera.quaternion);
    const stream = shot.kind === "stream";
    if (!stream) {
      this.stage.fx.muzzleView(rig.joints.muzzle!, d.flash.size, d.flash.color, d.id);
      this.stage.fx.muzzleLocal(m, this.barrelDir, d.flash.size, d.flash.color);
    }
    // Eject hot brass casing or plasma vent spark from the right-side port.
    const port = new THREE.Vector3(lerp(0.22, 0.06, this.aim), lerp(-0.11, -0.055, this.aim), -0.44).applyQuaternion(cam.quaternion).add(cam.position);
    const eject = new THREE.Vector3(2.4 + Math.random() * 1.4, 1.7 + Math.random() * 0.9, 0.45 + Math.random() * 0.5).applyQuaternion(cam.quaternion);
    eject.x += this.player.vx * 0.5;
    eject.z += this.player.vz * 0.5;
    const isEnergy = d.id === "rail" || d.id === "arc";
    if (!stream) this.stage.fx.shell(port, eject, isEnergy ? d.flash.color : 0xffcc62, isEnergy);
    this.stage.viewKick(feel.glare, this.viewMuzzle, d.flash.color);
    const ads = lerp(1, 0.48, this.aim);
    const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? 0.72 : 1;
    const k = d.recoil * ads * (this.player.crouching ? 0.75 : 1) * this.combat.rules.recoil * touch;
    this.recoilPitch += k;
    this.recoilYaw += (Math.random() - 0.5) * k * feel.yaw * (touch < 1 ? 0.55 : 1);
    this.bloom = Math.min(0.03, this.bloom + d.recoil * 0.35);
    this.kick = Math.min(1.8, this.kick + feel.kick);
    this.kickRot = Math.min(1.8, this.kickRot + feel.kickTurn);
    this.fovPunch = Math.min(7, this.fovPunch + feel.fovPunch * ads);
    this.slide = 1;
    if (shot.kind !== "stream" || this.bursts++ % shot.soundEvery === 0) this.ev.sound(`fire-${d.id}`, null);
    this.ev.shake(feel.shake * ads);
    this.ev.shot(d.id, m, end);
    this.combat.noise(this.player, d.noise, this.player.team);
    buzz(feel.haptic, this.ev.haptics());
  }

  /** Visual motion only, once per rendered frame. Day-1 hip placement and reload. */
  animate(dt: number, lookX: number, lookY: number): void {
    this.time += dt;
    const p = this.player;
    const rig = this.rigs.get(this.current)!;
    this.kick = damp(this.kick, 0, 7.2, dt);
    this.kickRot = damp(this.kickRot, 0, 6.2, dt);
    this.fovPunch = damp(this.fovPunch, 0, 9, dt);
    this.slide = damp(this.slide, 0, this.current === "scatter" ? 5 : 22, dt);
    this.swayX = damp(this.swayX, clamp(-lookX * 0.0011, -0.05, 0.05), 9, dt);
    this.swayY = damp(this.swayY, clamp(lookY * 0.0011, -0.045, 0.045), 9, dt);
    this.bob = damp(this.bob, p.grounded ? clamp(p.speed / 6, 0, 1.4) : 0, 8, dt);
    this.sprint = damp(this.sprint, p.sprinting && p.speed > 5 && this.reloading <= 0 ? 1 : 0, 9, dt);
    const a = this.aim;
    const free = (1 - a * 0.88) * motionGain(this.combat.rules.weaponSway);
    const phase = p.stride * Math.PI;
    const hip = HIP[this.current];
    const ads = rig.joints.ads!.position;
    const x = lerp(hip[0], 0, a) + this.swayX * free + Math.cos(phase) * 0.012 * this.bob * free;
    const y = lerp(hip[1], -ads.y, a) + this.swayY * free - Math.abs(Math.sin(phase)) * 0.014 * this.bob * free + Math.sin(this.time * 1.4) * 0.0018 * free - p.land * 0.05 - (p.grounded ? 0 : clamp(-p.vy * 0.003, -0.02, 0.03));
    const z = lerp(hip[2], -ads.z - 0.14, a) + this.kick * lerp(0.078, 0.042, a);
    // Reload: tilt in, drop the magazine with the left hand, bring it back, settle.
    const total = this.def.reload;
    const r = this.reloading > 0 ? 1 - this.reloading / total : 0;
    const tilt = this.reloading > 0 ? Math.sin(Math.min(1, r * 3.2) * Math.PI * 0.5) * (r > 0.8 ? (1 - r) / 0.2 : 1) : 0;
    const drop = this.reloading > 0 ? Math.sin(clamp((r - 0.12) / 0.6, 0, 1) * Math.PI) : 0;
    this.holder.position.set(x + tilt * 0.02, y - this.swap * 0.34 - tilt * 0.035 - this.sprint * 0.03, z + this.sprint * 0.05);
    this.holder.rotation.set(
      this.kickRot * lerp(0.13, 0.038, a) - this.swap * 0.9 + tilt * 0.34 + this.swayY * 1.6 * free - this.sprint * 0.28,
      lerp(0.02, 0, a) + this.swayX * 1.8 * free + this.sprint * 0.62 + tilt * 0.12,
      tilt * 0.42 + this.swayX * 1.4 * free + Math.cos(phase) * 0.012 * this.bob * free + this.sprint * 0.12,
    );
    const { mag, left, slide } = rig.joints;
    mag!.position.set(-drop * 0.05, -drop * 0.26, drop * 0.08);
    const base = (left!.userData.base ??= left!.position.clone()) as THREE.Vector3;
    left!.position.set(base.x - drop * 0.06, base.y - drop * 0.3, base.z + drop * 0.2 + (this.current === "scatter" ? this.slide * 0.1 : 0));
    slide!.position.z = this.slide * (this.current === "scatter" ? 0.1 : 0.045);
    if (this.current === "arc") mag!.rotation.z = damp(mag!.rotation.z, (this.inv.ammo.arc.mag * Math.PI) / 3, 12, dt);
    this.updateLaser();
  }

  private updateLaser(): void {
    const rig = this.rigs.get(this.current);
    const emitter = rig?.joints.laser;
    if (!this.laserOn || this.current !== "rifle" || !emitter || !this.stage.showView) {
      this.laserFx.hide();
      return;
    }
    this.holder.updateWorldMatrix(true, true);
    emitter.getWorldPosition(this.laserFrom);
    viewToWorld(this.stage, this.laserFrom, this.laserFrom);
    this.stage.camera.getWorldDirection(this.laserDir);
    const hit = this.combat.trace(this.stage.camera.position, this.laserDir, 180, (t) => t === (this.player as Target));
    this.laserTo.set(hit.x, hit.y, hit.z);
    const mobile = this.stage.drawn === "mobile";
    const viewHeight = typeof window !== "undefined" ? window.innerHeight : 1080;
    this.laserFx.show(this.laserFrom, this.laserTo, !mobile, this.stage.camera, viewHeight);
  }

  get zoom(): number {
    return lerp(1, 1 + (this.def.zoom - 1) * this.combat.rules.aimZoom, this.aim);
  }

  dispose(): void {
    this.holder.traverse((obj) => {
      const disposeSight = obj.userData.disposeSight as (() => void) | undefined;
      disposeSight?.();
    });
    this.holder.removeFromParent();
    this.laserFx.dispose();
  }
}

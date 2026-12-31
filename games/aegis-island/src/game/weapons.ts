import * as THREE from "three";
import { clamp, damp, lerp } from "@demos/core";
import { WeaponMotionSpring } from "@demos/render";
import { WEAPONS, WEAPON_IDS, damageScale, type LobShot, type Weapon, type WeaponId } from "../content/weapons.ts";
import type { Rig } from "../render/models/index.ts";
import { disposeSkinnedArms, poseSkinnedHands, reloadMotion } from "../render/models/weapons/fps-arms.ts";
import type { Stage } from "../render/stage.ts";
import type { Combat, P3, Target } from "./combat.ts";
import type { Player } from "./player.ts";
import type { Inventory } from "./save.ts";
import { motionGain } from "./settings.ts";

export interface WeaponEvents {
  sound(name: string, p: P3 | null, gain?: number): void;
  shot(w: WeaponId, o: P3, e: P3): void;
  empty(): void;
  shake(k: number): void;
}

/** The start of a lobbed round's flight. Other players' rounds use it too, so both screens agree. */
export const lob = (shot: LobShot, from: P3, dir: P3) => ({
  x: from.x, y: from.y, z: from.z, vx: dir.x * shot.speed, vy: dir.y * shot.speed + shot.lift, vz: dir.z * shot.speed, gravity: shot.gravity, size: shot.size, color: shot.color, trail: true,
});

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
  private readonly boreSight = new THREE.Vector3();
  private readonly boreMuzzle = new THREE.Vector3();
  private readonly boreDir = new THREE.Vector3();
  private readonly boreFwd = new THREE.Vector3(0, 0, -1);
  private readonly boreAxis = new THREE.Vector3();
  private readonly boreQ = new THREE.Quaternion();
  private readonly boreHolderQ = new THREE.Quaternion();
  private readonly boreRootQ = new THREE.Quaternion();
  private readonly boreIdent = new THREE.Quaternion();
  private cooldown = 0;
  private triggerHeld = false;
  private swap = 0;
  private pending: WeaponId | null = null;
  private bloom = 0;
  private readonly motion = new WeaponMotionSpring();
  private bob = 0;
  private slide = 0;
  private sprint = 0;

  constructor(stage: Stage, combat: Combat, player: Player, inv: Inventory, ev: WeaponEvents) {
    this.stage = stage;
    this.combat = combat;
    this.player = player;
    this.inv = inv;
    this.ev = ev;
    this.current = inv.equipped;
    stage.viewCamera.add(this.holder);
    for (const id of WEAPON_IDS) {
      const rig = stage.models.weapon(id);
      rig.root.visible = id === this.current;
      this.holder.add(rig.root);
      this.rigs.set(id, rig);
    }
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

  /** Muzzle position in the world, approximated from the camera so tracers start at the barrel. */
  muzzle(): THREE.Vector3 {
    const cam = this.stage.camera;
    const v = new THREE.Vector3(lerp(0.14, 0, this.aim), lerp(-0.22, -0.10, this.aim), -1.22);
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

  private fire(d: Weapon): void {
    this.cooldown = 1 / d.rate;
    const cam = this.stage.camera;
    const o = cam.position;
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
    this.stage.fx.muzzle(m, dir, d.flash.size, d.flash.color);
    // Eject hot brass casing or plasma vent spark from the right-side port.
    const port = new THREE.Vector3(lerp(0.22, 0.06, this.aim), lerp(-0.11, -0.055, this.aim), -0.44).applyQuaternion(cam.quaternion).add(cam.position);
    const eject = new THREE.Vector3(2.4 + Math.random() * 1.4, 1.7 + Math.random() * 0.9, 0.45 + Math.random() * 0.5).applyQuaternion(cam.quaternion);
    eject.x += this.player.vx * 0.5;
    eject.z += this.player.vz * 0.5;
    const isEnergy = d.id === "rail" || d.id === "arc";
    this.stage.fx.shell(port, eject, isEnergy ? d.flash.color : 0xffcc62, isEnergy);
    this.stage.viewKick(feel.glare);
    const k = d.recoil * lerp(1, 0.62, this.aim) * (this.player.crouching ? 0.75 : 1) * this.combat.rules.recoil;
    this.recoilPitch += k;
    this.recoilYaw += (Math.random() - 0.5) * k * 0.8;
    this.bloom = Math.min(0.03, this.bloom + d.recoil * 0.35);
    this.motion.impulse(feel.kick * 0.085, feel.kickTurn * 0.14, (Math.random() - 0.5) * feel.kick * 0.16);
    this.slide = 1;
    this.ev.sound(`fire-${d.id}`, null);
    this.ev.shake(feel.shake);
    this.ev.shot(d.id, m, end);
    this.combat.noise(this.player, d.noise, this.player.team);
  }

  /** Visual motion only, once per rendered frame. */
  animate(dt: number, lookX: number, lookY: number): void {
    const p = this.player;
    const rig = this.rigs.get(this.current)!;
    const { feel } = this.def;
    this.slide = damp(this.slide, 0, feel.slide.close, dt);
    this.bob = damp(this.bob, p.grounded ? clamp(p.speed / 6, 0, 1.4) : 0, 8, dt);
    this.sprint = damp(this.sprint, p.sprinting && p.speed > 5 && this.reloading <= 0 ? 1 : 0, 9, dt);
    const a = this.aim;
    const free = (1 - a * 0.88) * motionGain(this.combat.rules.weaponSway);
    const phase = p.stride * Math.PI;
    // Weapon dip lags the camera plant so the rifle follows the head instead of locking to it.
    const lag = phase - 1.15;
    const plant = 0.5 + 0.5 * Math.cos(lag * 2);
    const { hip } = feel;
    const spr = this.motion.step({
      dt,
      lookX,
      lookY,
      aim: a,
      speed: p.speed,
      grounded: p.grounded,
      vy: p.vy,
      sprinting: this.sprint > 0.5,
      swayScale: this.combat.rules.weaponSway,
    });
    // ADS seats the optic on the camera axis; hip stays lower-right and subtle.
    const adsBlend = a;
    // Aspect-aware placement: landscape stays lower-right; portrait FOV is too narrow for the same hip x.
    const aspect = this.stage.viewCamera.aspect || 1.77;
    const narrow = clamp(1 - aspect, 0, 0.58) * (1 - adsBlend);
    const portrait = clamp((1 - aspect) / 0.54, 0, 1) * (1 - adsBlend);
    const hipScale = this.current === "rail" ? 0.54 : this.current === "arc" ? 0.55 : this.current === "scatter" ? 0.60 : 0.605;
    const holdScale = lerp(hipScale, this.current === "rail" ? 0.50 : 0.56, portrait);
    const sight = rig.joints.ads;
    const adsX = sight ? -sight.position.x * holdScale : 0;
    const adsYTarget = sight ? -sight.position.y * holdScale : hip[1] + 0.046;
    const adsZTarget = sight ? hip[2] - 0.032 : hip[2] - 0.012;
    const xBase = lerp(hip[0], adsX, adsBlend);
    const breathT = performance.now() * 0.0014;
    const breathX = Math.sin(breathT * 0.85) * 0.0036 * free;
    const breathY = Math.sin(breathT * 1.7) * 0.0048 * free;
    const idleSwayX = Math.sin(breathT * 0.47) * 0.0032 * free;
    const idleSwayY = Math.cos(breathT * 0.39) * 0.0028 * free;
    const adsY = lerp(hip[1], adsYTarget, adsBlend);
    const adsZ = lerp(hip[2], adsZTarget, adsBlend);
    const strideBob = p.sprinting ? 1.7 : 1;
    const portraitDrop = this.current === "rail" ? 0.086 : this.current === "rifle" ? 0.052 : this.current === "scatter" ? 0.064 : 0.072;
    const portraitX = this.current === "rail" ? 0.168 : 0.154;
    const x = lerp(xBase, portraitX, portrait) + spr.posX + breathX + idleSwayX + Math.sin(lag) * 0.008 * this.bob * free * strideBob;
    const y = adsY - portrait * portraitDrop + spr.posY + breathY + idleSwayY - plant * 0.022 * this.bob * free * strideBob - p.land * 0.02;
    const z = adsZ + narrow * 0.036 + spr.posZ;
    // Reload: roll the weapon in so the support hand can leave the handguard and work the magazine.
    const total = this.def.reload;
    const r = this.reloading > 0 ? 1 - this.reloading / total : 0;
    const motion = reloadMotion(r);
    const tilt = this.reloading > 0 ? Math.sin(Math.min(1, r * 3.2) * Math.PI * 0.5) * (r > 0.88 ? (1 - r) / 0.12 : 1) : 0;
    const drop = this.reloading > 0 ? motion.drop : 0;
    const rack = this.reloading > 0 ? motion.rack : 0;
    this.holder.scale.setScalar(holdScale);
    this.holder.position.set(x - tilt * 0.016, y - this.swap * 0.34 + tilt * 0.034 - this.sprint * 0.032, z + this.sprint * 0.05 + tilt * 0.014 + rack * 0.010);
    this.holder.rotation.set(
      spr.rotX - this.swap * 0.9 + tilt * 0.14 - this.sprint * 0.28 + rack * 0.04 + narrow * 0.02 * (1 - a) + lerp(-0.185, 0, adsBlend),
      lerp(0.145, 0.04, adsBlend) - narrow * 0.02 + spr.rotY + this.sprint * 0.42 + tilt * 0.18,
      tilt * 0.30 + lerp(-0.022, 0.0, adsBlend) + spr.rotZ + Math.sin(lag) * 0.028 * this.bob * free * strideBob + this.sprint * 0.08,
    );
    for (const other of this.rigs.values()) {
      if (other !== rig) other.root.quaternion.identity();
    }
    this.alignHipBore(rig, adsBlend);
    const { mag, left, slide, display, magGrip, boltGrip } = rig.joints;
    mag!.position.set(-drop * 0.018, -drop * 0.142, drop * 0.040);
    const base = (left!.userData.base ??= left!.position.clone()) as THREE.Vector3;
    const magBase = magGrip ? ((magGrip.userData.base ??= magGrip.position.clone()) as THREE.Vector3) : null;
    if (magGrip && magBase) {
      magGrip.position.set(magBase.x + mag!.position.x, magBase.y + mag!.position.y, magBase.z + mag!.position.z);
    }
    const slidePull = Math.max(this.slide, rack);
    slide!.position.z = slidePull * feel.slide.travel;
    const plantedX = base.x;
    const plantedY = base.y + rack * 0.012;
    const plantedZ = base.z + slidePull * feel.slide.hand;
    left!.position.set(plantedX, plantedY, plantedZ);
    const skinned = Boolean(rig.root.getObjectByName("Armature_L"));
    // Static Hand_L rides GripSocket_L. Skinned IK walks the palm itself.
    if (!skinned && this.reloading > 0 && magGrip) {
      if (boltGrip && motion.bolt > 0.001) {
        const fromX = motion.mag > 0.2 ? magGrip.position.x : plantedX;
        const fromY = motion.mag > 0.2 ? magGrip.position.y : plantedY;
        const fromZ = motion.mag > 0.2 ? magGrip.position.z : plantedZ;
        const boltX = slide!.position.x + boltGrip.position.x;
        const boltY = slide!.position.y + boltGrip.position.y;
        const boltZ = slide!.position.z + boltGrip.position.z;
        left!.position.set(lerp(fromX, boltX, motion.bolt), lerp(fromY, boltY, motion.bolt), lerp(fromZ, boltZ, motion.bolt));
      } else if (motion.mag > 0.001) {
        left!.position.set(
          lerp(plantedX, magGrip.position.x, motion.mag),
          lerp(plantedY, magGrip.position.y, motion.mag),
          lerp(plantedZ, magGrip.position.z, motion.mag),
        );
      }
    }
    if (feel.drum) mag!.rotation.z = damp(mag!.rotation.z, (this.inv.ammo[this.current].mag * Math.PI * 2) / feel.drum, 12, dt);
    // Live diegetic ammo readout on the weapon receiver/optic.
    const updateDisplay = display?.userData.update as ((cur: number, max: number, rel: boolean) => void) | undefined;
    if (updateDisplay) {
      const ammo = this.inv.ammo[this.current];
      updateDisplay(ammo.mag, this.def.mag, this.reloading > 0);
    }
    if (skinned) {
      poseSkinnedHands(rig.root, this.current, this.aim, r);
    } else {
      const support = rig.root.getObjectByName("Hand_L");
      if (support) support.visible = true;
    }
  }

  /**
   * Holder keeps hip placement. The weapon root takes the pitch/yaw that puts
   * the sight-to-muzzle bore about 12.5° off the view at hip, and eases to the
   * optic line as ADS seats.
   */
  private alignHipBore(rig: Rig, adsBlend: number): void {
    const root = rig.root;
    root.quaternion.identity();
    const sight = root.getObjectByName("Asset_SightSocket") ?? rig.joints.ads;
    const muzzle = root.getObjectByName("Asset_MuzzleSocket") ?? rig.joints.muzzle;
    if (!sight || !muzzle) return;
    this.holder.updateWorldMatrix(true, true);
    sight.getWorldPosition(this.boreSight);
    muzzle.getWorldPosition(this.boreMuzzle);
    this.boreDir.copy(this.boreMuzzle).sub(this.boreSight);
    if (this.boreDir.lengthSq() < 1e-8) return;
    this.boreDir.normalize();
    const angle = this.boreDir.angleTo(this.boreFwd);
    const target = THREE.MathUtils.degToRad(12.5);
    if (angle <= target + 0.002) return;
    this.boreAxis.crossVectors(this.boreDir, this.boreFwd);
    if (this.boreAxis.lengthSq() < 1e-10) return;
    this.boreAxis.normalize();
    this.boreQ.setFromAxisAngle(this.boreAxis, angle - target);
    this.holder.getWorldQuaternion(this.boreHolderQ);
    this.boreRootQ.copy(this.boreHolderQ).invert().multiply(this.boreQ).multiply(this.boreHolderQ);
    root.quaternion.copy(this.boreRootQ);
    // ADS still seats the optic from the unrotated socket, so the hip correction eases out.
    if (adsBlend > 0) root.quaternion.slerp(this.boreIdent, adsBlend);
  }

  get zoom(): number {
    return lerp(1, 1 + (this.def.zoom - 1) * this.combat.rules.aimZoom, this.aim);
  }

  dispose(): void {
    for (const rig of this.rigs.values()) disposeSkinnedArms(rig.root);
    this.holder.removeFromParent();
  }
}

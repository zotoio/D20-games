import { clamp, clamp01, lerp } from "@demos/core";
import { computeAimAssist, type TouchAimTarget } from "@demos/touch-fps";
import * as THREE from "three";
import type { Action } from "../../content/keys.ts";
import { WEAPONS, WEAPON_IDS } from "../../content/weapons.ts";
import type { Game } from "../game.ts";
import type { MoveInput } from "../player.ts";
import { System } from "../system.ts";
import type { DriveInput } from "../vehicles/vehicle.ts";
import type { Creature } from "../wildlife/creature.ts";

interface Press {
  action: Action;
  /** Ignored while driving. */
  onFoot?: boolean;
  run(g: Game): void;
}

/** What each key press does, in the order they are looked at. Keys that open screens belong to the app. */
const PRESSES: readonly Press[] = [
  { action: "interact", run: (g) => g.sys.interaction.prompt?.use() },
  { action: "vehicle", run: (g) => (g.sys.garage.riding ? g.sys.garage.leave() : g.sys.garage.enterNearest()) },
  { action: "lights", run: (g) => g.sys.lamp.toggle() },
  { action: "laser", onFoot: true, run: (g) => g.sys.arsenal.weapons.toggleLaser() },
  { action: "camera", run: (g) => g.sys.garage.toggleCockpit() },
  { action: "med", run: (g) => (g.sys.garage.riding ? g.sys.garage.horn() : g.sys.pack.use("med")) },
  { action: "emp", run: (g) => g.sys.pack.use("emp") },
  { action: "reload", onFoot: true, run: (g) => g.sys.arsenal.weapons.reload() },
  ...WEAPON_IDS.map((id): Press => ({ action: WEAPONS[id].slot, onFoot: true, run: (g) => g.sys.arsenal.weapons.equip(id) })),
];

const still = (crouch: boolean): MoveInput => ({ x: 0, z: 0, sprint: false, crouch, jump: false, aim: false });

/** Turns the mouse and keyboard into looking, moving and doing. */
export class Controls extends System {
  private suppressed = 0;

  /** Stops the click that closed a menu from also firing the weapon. */
  suppressFire(): void {
    this.suppressed = 0.18;
  }

  get firing(): boolean {
    return this.game.input.fire && this.suppressed <= 0;
  }

  override tick(dt: number): void {
    this.suppressed = Math.max(0, this.suppressed - dt);
  }

  override input(look: { x: number; y: number }): void {
    const { player: p, settings: o, sys, input } = this.game;
    input.pollGamepad();
    const { riding } = sys.garage;
    const { weapons } = sys.arsenal;
    const tLook = input.takeTouchLook();
    const hasTouchLook = Math.abs(tLook.dYaw) + Math.abs(tLook.dPitch) > 1e-6;
    const hasMouseLook = Math.abs(look.x) + Math.abs(look.y) > 0.5;
    if (hasMouseLook || hasTouchLook) sys.garage.looked();
    if (!p.alive) return;

    const slow = o.aimHelp > 0 && !riding ? this.drag(o.aimHelp) : 1;
    const s = ((0.0021 * o.sensitivity) / (riding ? 1 : weapons.zoom)) * (riding ? o.driveSensitivity : lerp(1, o.aimSensitivity, weapons.aim)) * slow;
    p.yaw -= look.x * s;
    p.pitch = clamp(p.pitch - look.y * s * o.sensitivityY * (o.invertY ? -1 : 1), -1.5, 1.5);

    if (hasTouchLook) {
      const zoomScale = (riding ? o.driveSensitivity : lerp(1, o.aimSensitivity, weapons.aim)) / (riding ? 1 : weapons.zoom);
      let assistSlow = 1;
      let yawPull = 0;
      let pitchPull = 0;
      if (input.touchMode && !riding && o.touchAimAssist) {
        const assist = computeAimAssist(this.aimTargets(), {
          strength: 0.65,
          activeInput: true,
          dragRad: Math.hypot(tLook.dYaw, tLook.dPitch),
        });
        assistSlow = assist.slowdown;
        yawPull = assist.yawPull;
        pitchPull = assist.pitchPull;
      }
      p.yaw += tLook.dYaw * zoomScale * assistSlow + yawPull;
      p.pitch = clamp(p.pitch + tLook.dPitch * zoomScale * assistSlow + pitchPull, -1.5, 1.5);
    }
    this.presses();
  }

  private presses(): void {
    const { input, sys } = this.game;
    for (const k of PRESSES) if (!(k.onFoot && sys.garage.riding) && input.take(k.action)) k.run(this.game);
    if (sys.garage.riding) return;
    const wheel = input.takeWheel();
    if (wheel) sys.arsenal.weapons.cycle(wheel);
  }

  /** Movement on foot. */
  walk(control: boolean): MoveInput {
    const i = this.game.input;
    if (!control) return still(this.game.player.crouching);
    return {
      x: clamp(this.axis("right", "left") + i.moveX, -1, 1),
      z: clamp(this.axis("back", "forward") - i.moveY, -1, 1),
      sprint: i.held("sprint") || i.touchAutoSprint,
      crouch: i.held("crouch") || i.touchCrouch,
      jump: i.take("jump"),
      aim: i.aim,
    };
  }

  drive(control: boolean): DriveInput {
    const i = this.game.input;
    const aim = this.game.stage.camera.getWorldDirection(new THREE.Vector3());
    if (!control) return { throttle: 0, steer: 0, handbrake: false, boost: false, fire: false, aim };
    return {
      throttle: clamp(this.axis("forward", "back") + i.moveY, -1, 1),
      steer: clamp(this.axis("right", "left") + i.moveX, -1, 1),
      handbrake: i.held("jump"),
      boost: i.held("sprint"),
      fire: i.fire,
      aim,
    };
  }

  private axis(plus: Action, minus: Action): number {
    const i = this.game.input;
    return (i.held(plus) ? 1 : 0) - (i.held(minus) ? 1 : 0);
  }

  /** Collects hostile targets near the crosshair for touch-only gentle aim assist. */
  private aimTargets(): TouchAimTarget[] {
    const { stage, combat, player } = this.game;
    const cam = stage.camera;
    const d = cam.getWorldDirection(new THREE.Vector3());
    const out: TouchAimTarget[] = [];
    for (const t of combat.targets) {
      if (t.team === "neutral" ? !(t.kind === "creature" && (t as Creature).prey === player) : t.team === player.team && !t.betrayed) continue;
      const vx = t.x - cam.position.x;
      const vy = t.y + t.h * 0.55 - cam.position.y;
      const vz = t.z - cam.position.z;
      const dist = Math.hypot(vx, vy, vz);
      if (dist > 120 || dist < 1) continue;
      const nx = vx / dist;
      const ny = vy / dist;
      const nz = vz / dist;
      const dot = clamp(nx * d.x + ny * d.y + nz * d.z, -1, 1);
      const angleOff = Math.acos(dot);
      const angularRadius = Math.atan(Math.max(t.r, t.h * 0.4) / dist);
      if (angleOff - angularRadius > 0.14) continue;
      const targetYaw = Math.atan2(-vx, -vz);
      const targetPitch = Math.atan2(vy, Math.hypot(vx, vz));
      const yawDelta = Math.atan2(Math.sin(targetYaw - player.yaw), Math.cos(targetYaw - player.yaw));
      const pitchDelta = targetPitch - player.pitch;
      out.push({ angleOff, angularRadius, distance: dist, yawDelta, pitchDelta });
    }
    return out;
  }

  /** Slows the view as the crosshair passes over something dangerous. */
  private drag(k: number): number {
    const { stage, combat, player } = this.game;
    const cam = stage.camera;
    const d = cam.getWorldDirection(new THREE.Vector3());
    let best = 0;
    for (const t of combat.targets) {
      if (t.team === "neutral" ? !(t.kind === "creature" && (t as Creature).prey === player) : t.team === player.team && !t.betrayed) continue;
      const v = new THREE.Vector3(t.x - cam.position.x, t.y + t.h * 0.55 - cam.position.y, t.z - cam.position.z);
      const l = v.length();
      if (l > 120 || l < 1) continue;
      const off = Math.acos(clamp(v.dot(d) / l, -1, 1)) - Math.atan(Math.max(t.r, t.h * 0.4) / l);
      best = Math.max(best, 1 - clamp01(off / 0.06));
    }
    return 1 - best * k * 0.75;
  }
}

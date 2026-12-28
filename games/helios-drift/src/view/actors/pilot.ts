import { clamp, clamp01, damp, lerp } from "@demos/core";
import { BipedGait } from "@demos/render";
import * as THREE from "three";
import { RULES } from "../../content/rules.ts";
import { frame } from "../../game/crew.ts";
import type { Game } from "../../game/game.ts";
import { LIMB, rigPilot, type PilotRig } from "../../render/models/pilot.ts";
import type { Rig } from "../rig.ts";
import type { Stage } from "../stage.ts";

const q = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const local = new THREE.Vector3();
const TAU = Math.PI * 2;

/** The pilot, for whenever the picture is not taken from their own eyes. */
export class Pilot {
  readonly group: THREE.Group;
  private readonly game: Game;
  private readonly stage: Stage;
  private readonly rig: PilotRig;
  private readonly motion = new BipedGait();
  private phase = 0;
  private walked = 0;
  private lastYaw = 0;
  /** 0 standing, 1 walking, 2 running. */
  private gait = 0;
  /** 0 to 1, how far into the seat. */
  private seated = 0;
  private lean = 0;
  private biped = this.motion.update({ dt: 0, fwd: 0, side: 0, turnRate: 0, crouch: false, air: false, seated: false, idle: true });

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
    this.rig = rigPilot(stage.lib);
    this.group = this.rig.group;
  }

  update(dt: number, rig: Rig): void {
    const { crew, ship } = this.game;
    const { group } = this;
    group.visible = rig.outsideView && crew.mode !== "rover" && !this.game.sys.transit.sleeping;
    const moved = crew.stride - this.walked;
    this.walked = crew.stride;
    if (!group.visible) return;
    this.rig.setMaterial(crew.aboard ? this.stage.lib.suit : this.stage.lib.prop);
    const seat = crew.mode === "seat";
    this.rig.pack.visible = !seat;
    this.rig.shadow.visible = !seat && crew.mode !== "eva" && crew.grounded;
    if (crew.mode === "eva") {
      group.quaternion.copy(rig.eye.quat);
      group.position.copy(rig.eye.pos).add(local.set(0, -1.1, 0).applyQuaternion(group.quaternion));
    } else if (crew.mode === "foot") {
      frame(crew.facing, this.game.up, group.quaternion);
      group.position.copy(rig.eye.pos).addScaledVector(this.game.up, -(RULES.walk.eye - crew.crouch * 0.6));
    } else {
      if (seat) {
        const helm = ship.hull.spots.find((s) => s.def.use === "helm")!;
        local.set(helm.x, helm.y, helm.z + 0.1);
      } else local.copy(crew.pos);
      group.position.copy(local.applyQuaternion(rig.ship.quat)).add(rig.ship.pos);
      group.quaternion.copy(rig.ship.quat);
      if (!seat) group.quaternion.multiply(q.setFromAxisAngle(Y, crew.yaw));
    }
    const speed = dt > 0 ? Math.max(0, moved) / dt : 0;
    const { speed: walk, sprint } = RULES.walk;
    const dyaw = Math.atan2(Math.sin(crew.yaw - this.lastYaw), Math.cos(crew.yaw - this.lastYaw));
    this.lastYaw = crew.yaw;
    this.gait = damp(this.gait, crew.grounded && !seat ? (speed <= walk ? speed / walk : 1 + (speed - walk) / (sprint - walk)) : 0, 7, dt);
    this.seated = seat ? 1 : damp(this.seated, 0, 9, dt);
    this.phase = (this.phase + (Math.max(0, moved) * TAU) / lerp(1.9, 3.3, clamp01(this.gait - 1))) % TAU;
    this.biped = this.motion.update({
      dt,
      fwd: speed,
      side: 0,
      turnRate: dt > 1e-4 ? dyaw / dt : 0,
      crouch: crew.crouch > 0.25,
      air: crew.mode === "eva" || !crew.grounded,
      seated: seat,
      idle: speed < 0.2,
    });
    this.pose(dt);
  }

  private pose(dt: number): void {
    const { crew, state } = this.game;
    const { hips, torso, head, legs, arms, skinned } = this.rig;
    const go = clamp01(this.gait);
    const run = clamp01(this.gait - 1);
    const afloat = crew.mode === "eva" || (crew.mode === "foot" && !crew.grounded) ? 1 : 0;
    const t = state.played;
    const sit = this.seated;
    const m = this.biped;

    // Drive smooth Blender AnimationMixer crossfades + additive head/torso look when SkinnedMesh is mounted!
    if (skinned) {
      const clip = sit > 0.5 ? "Seat" : afloat > 0.5 ? "Float" : run > 0.3 ? "Run" : go > 0.16 ? "Walk" : "Idle";
      const rate = clip === "Run" ? lerp(0.88, 1.32, run) : clip === "Walk" ? lerp(0.72, 1.25, go) : 1;
      skinned.play(clip, 0.22, rate);
      skinned.update(dt);
      const headBone = skinned.bones.get("Head");
      if (headBone) {
        headBone.rotation.x += clamp(lerp(crew.mode === "eva" ? 0 : crew.pitch * 0.55, 0, sit) + m.idleLookPitch, -0.55, 0.55);
        headBone.rotation.y += clamp(m.idleLookYaw * (1 - sit) + (sit ? clamp(crew.yaw, -0.8, 0.8) : 0), -0.85, 0.85);
      }
      const chestBone = skinned.bones.get("Chest");
      if (chestBone && !sit) {
        chestBone.rotation.x -= crew.crouch * 0.38;
        chestBone.rotation.z += m.torsoRoll * 0.45 * (1 - afloat);
      }
      return;
    }

    let reach = 0;
    legs.forEach((l, i) => {
      const a = this.phase + i * Math.PI;
      const swing = Math.sin(a) * lerp(0.46, 0.86, run) * go + run * 0.16;
      const fold = (Math.max(0, Math.cos(a)) ** 1.5 * lerp(0.95, 1.75, run) + 0.12 + run * 0.18) * go + 0.05;
      const drift = 0.35 + 0.12 * Math.sin(t * 0.9 + i * 2);
      const h = lerp(lerp(swing, drift, afloat), 1.5, sit);
      const k = lerp(lerp(fold, 0.7 + 0.1 * Math.sin(t * 0.7 + i), afloat), 1.4, sit);
      l.hip.rotation.set(h, 0, (i ? 1 : -1) * (0.03 + sit * 0.09));
      l.knee.rotation.x = -k;
      reach = Math.max(reach, LIMB.thigh * Math.cos(h) + LIMB.shin * Math.cos(h - k));
    });
    const crouch = crew.crouch * 0.4;
    const bounce = run * Math.max(0, Math.sin(this.phase * 2 + 0.6)) * 0.07;
    hips.position.y = lerp(afloat ? LIMB.thigh + LIMB.shin : reach + bounce + m.landDip + m.breath * 0.004 - crouch, 0.52, sit);
    hips.position.x = (Math.cos(this.phase) * 0.022 * go + m.hipShiftX * 0.45) * (1 - sit);
    hips.rotation.set(m.hipPitch * 0.35 * (1 - sit), Math.sin(this.phase) * 0.12 * go, (Math.cos(this.phase) * 0.035 * go + m.hipRoll * 0.4) * (1 - sit));
    this.lean = damp(this.lean, -(go * 0.05 + run * 0.24 + crew.crouch * 0.5) - afloat * 0.12, 6, dt);
    torso.rotation.set(
      lerp(this.lean + m.breath * 0.014 + m.torsoPitch * 0.25, 0.1, sit),
      (-Math.sin(this.phase) * 0.22 * go + m.torsoYaw * 0.22) * (1 - sit),
      m.torsoRoll * 0.55 * (1 - sit) * (1 - afloat),
    );
    head.rotation.set(
      clamp(lerp(crew.mode === "eva" ? 0 : crew.pitch * 0.7, 0, sit) - this.lean * 0.85 + m.idleLookPitch, -0.7, 0.7),
      Math.sin(this.phase) * 0.09 * go + m.idleLookYaw * (1 - sit) + (sit ? clamp(crew.yaw, -1, 1) : 0),
      -m.torsoRoll * 0.35 * (1 - sit),
    );
    arms.forEach((l, i) => {
      const a = this.phase + i * Math.PI;
      const side = i ? 1 : -1;
      const swing = -Math.sin(a) * lerp(0.4, 0.95, run) * go;
      l.shoulder.rotation.set(lerp(swing + run * 0.05 + afloat * 0.5 + m.breath * 0.012, 0.62, sit), 0, side * lerp(0.13 + run * 0.07 + afloat * 0.35, 0.1, sit));
      l.elbow.rotation.x = lerp(0.18 + go * 0.2 + run * 1.15 + Math.max(0, -Math.sin(a)) * 0.3 * go + afloat * 0.5, 0.75, sit);
    });
  }

  /** Where the right hand is, for what it holds. */
  hand(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld();
    return this.rig.handR.getWorldPosition(out);
  }

  dispose(): void {
    this.rig.dispose();
  }
}

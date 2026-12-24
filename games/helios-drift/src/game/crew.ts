import { Matrix4, Quaternion, Vector3 } from "three";
import { RULES } from "../content/rules.ts";
import type { Ship } from "./ship.ts";
import type { CrewMode } from "./state.ts";

const m = new Matrix4();
const side = new Vector3();
const back = new Vector3();
const over = new Vector3();
const turn = new Quaternion();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

/** The rotation that looks along `facing`, with `up` as near overhead as that allows. */
export function frame(facing: Vector3, up: Vector3, out: Quaternion): Quaternion {
  back.copy(facing).normalize().negate();
  side.crossVectors(up, back);
  if (side.lengthSq() < 1e-6) side.crossVectors(Math.abs(back.x) > 0.7 ? Y : X, back);
  side.normalize();
  over.crossVectors(back, side);
  return out.setFromRotationMatrix(m.makeBasis(side, over, back));
}

/** The pilot as a body. */
export class Crew {
  mode: CrewMode = "seat";
  /** Ship space in the seat and on the decks. The space of the place outside. Feet, except in zero-g where it is the chest. */
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  yaw = 0;
  pitch = 0;
  /** Along the ground, outside. */
  readonly facing = new Vector3(0, 0, -1);
  /** Which way up, in zero-g. */
  readonly quat = new Quaternion();
  grounded = true;
  crouch = 0;
  /** Metres walked, for the sway of the camera and the sound of boots. */
  stride = 0;
  jet: number = RULES.suit.jet;
  tool: "cutter" | "pulse" = "cutter";

  get outside(): boolean {
    return this.mode === "foot" || this.mode === "eva" || this.mode === "rover";
  }
  get aboard(): boolean {
    return !this.outside;
  }

  /** Where the eyes are and which way they look, in the space of the place. */
  eye(ship: Ship, up: Vector3, pos: Vector3, quat: Quaternion): void {
    const h = RULES.walk.eye - this.crouch * 0.6;
    if (this.mode === "eva") {
      pos.copy(this.pos);
      quat.copy(this.quat);
      return;
    }
    if (this.mode === "foot" || this.mode === "rover") {
      pos.copy(this.pos).addScaledVector(up, this.mode === "rover" ? 2.15 : h);
      frame(this.facing, up, quat);
      if (this.mode === "rover") quat.multiply(turn.setFromAxisAngle(Y, this.yaw));
      quat.multiply(turn.setFromAxisAngle(X, this.pitch));
      return;
    }
    if (this.mode === "seat") {
      const helm = ship.hull.spots.find((s) => s.def.use === "helm")!;
      ship.toWorld({ x: helm.x, y: helm.y + 1.2, z: helm.z - 0.02 }, pos);
    } else ship.toWorld({ x: this.pos.x, y: this.pos.y + h, z: this.pos.z }, pos);
    quat.copy(ship.quat).multiply(turn.setFromAxisAngle(Y, this.yaw)).multiply(turn.setFromAxisAngle(X, this.pitch));
  }
}

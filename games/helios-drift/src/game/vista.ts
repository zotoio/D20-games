import { Matrix4, Quaternion, Vector3 } from "three";
import { VISTA } from "../content/title.ts";
import type { Game } from "./game.ts";
import { newState, type State } from "./state.ts";

const RAD = Math.PI / 180;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const sun = new Vector3();
const from = new Vector3();
const side = new Vector3();
const up = new Vector3();
const right = new Vector3();
const m = new Matrix4();
const q = new Quaternion();

/** A career nobody plays: the ship in orbit, for the title page to look out of. */
export const vistaState = (seed: number): State => ({ ...newState(seed), body: VISTA.body, played: 1 });

/**
 * Carries the ship round its world, always the same way from the sun, so the ground slides by and the light on it
 * keeps. `glance` turns the head, in radians. `tall` goes from 0 on a wide screen to 1 on an upright one.
 */
export function drift(game: Game, dt: number, glance: { x: number; y: number }, tall = 0): void {
  const { state, ship, crew, place } = game;
  state.played += dt;
  const s = place.sun(state.time);
  sun.set(s.x, s.y, s.z);
  side.crossVectors(sun, Math.abs(sun.y) > 0.9 ? X : Y).normalize();
  from.copy(sun).applyAxisAngle(side, VISTA.phase * RAD).applyAxisAngle(sun, state.played * VISTA.drift * RAD);
  // The part of the sunlight that runs across the view decides which way is up.
  up.copy(sun).addScaledVector(from, -sun.dot(from)).normalize();
  up.applyAxisAngle(from, (90 - VISTA.light) * RAD);
  right.crossVectors(up, from);
  ship.quat.setFromRotationMatrix(m.makeBasis(right, up, from));
  ship.quat.multiply(q.setFromAxisAngle(Y, VISTA.across * RAD)).multiply(q.setFromAxisAngle(X, -VISTA.lift * RAD));
  ship.pos.copy(from).multiplyScalar(place.planet!.radius * (1 + VISTA.height));
  game.up.copy(from);
  const t = state.played;
  crew.mode = "seat";
  crew.yaw = glance.x - tall * VISTA.tall.across * RAD + Math.sin(t * 0.21) * 0.012;
  crew.pitch = glance.y + tall * VISTA.tall.lift * RAD + Math.sin(t * 0.33) * 0.008;
}

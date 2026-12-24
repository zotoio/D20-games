import { SeededRng } from "@demos/core";
import { Vector3 } from "three";
import { shipName } from "../../world/names.ts";
import type { EncounterFactory } from "./types.ts";

/** A dead hauler to cut up by hand, sometimes with its guard drone still awake. */
export const derelict: EncounterFactory = (game) => {
  const { ship, sys, place, state } = game;
  const rng = new SeededRng(state.seed).fork(`derelict-${state.log.crossings}-${Math.round(state.time)}`);
  const pos = ship.pos.clone().addScaledVector(ship.forward, 340).addScaledVector(ship.right, 90);
  const hulk = { id: `lane${state.log.crossings}-${Math.round(state.time)}`, pos, up: new Vector3(0, 1, 0), yaw: rng.range(0, 6), length: 46, name: shipName(rng) };
  place.hulks.push(hulk);
  sys.veins.addHulk(hulk);
  if (rng.chance(0.35)) sys.enemies.spawn("drone", pos.clone().addScaledVector(ship.up, 120), null, false);
  return {
    task: `The ${hulk.name}. Fly close, stop, cycle the airlock and cut what you want. Press J to leave.`,
    hold: () => null,
  };
};

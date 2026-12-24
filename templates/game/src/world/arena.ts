import { SeededRng } from "@demos/core";
import { BEACONS, BEACON_KINDS, type BeaconKind } from "../content/beacons.ts";
import { RULES } from "../content/rules.ts";

export interface BeaconSite {
  kind: BeaconKind;
  x: number;
  z: number;
}
export interface Arena {
  seed: number;
  beacons: BeaconSite[];
}

const POOL = BEACON_KINDS.flatMap((k) => Array<BeaconKind>(BEACONS[k].common).fill(k));

/** The same seed always lays out the same arena. */
export function buildArena(seed: number): Arena {
  const rng = new SeededRng(seed).fork("beacons");
  const reach = RULES.arena - 1;
  return { seed, beacons: Array.from({ length: RULES.beacons }, () => ({ kind: rng.pick(POOL), x: rng.range(-reach, reach), z: rng.range(-reach, reach) })) };
}

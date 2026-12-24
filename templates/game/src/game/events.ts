import type { BeaconKind } from "../content/beacons.ts";

/** What systems tell each other, so none of them has to know who is listening. */
export interface GameEvents {
  collected: { kind: BeaconKind; index: number };
  finished: { score: number };
}

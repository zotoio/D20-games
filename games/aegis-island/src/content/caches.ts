import type { CrateTier } from "./crates.ts";
import type { RadioLine } from "./story/types.ts";
import type { WeaponId } from "./weapons.ts";

export interface CacheDef {
  id: string;
  weapon: WeaponId;
  prompt: string;
  /** Short line shown when the player first comes close. */
  reveal: string;
  /** Which crate model holds it. */
  look: CrateTier;
  /** Colour of the beacon beside it. */
  beacon: number;
  /** Broken barricades around it. */
  wreck?: boolean;
  /** A word over the radio that points the way, once `after` is set. */
  call?: { after: string; range: number; line: RadioLine };
}

/** Discoverable weapon caches. Optional, but placed on or beside the critical path. */
export const CACHES: readonly CacheDef[] = [
  {
    id: "cache-hmg", weapon: "hmg", prompt: "Take the heavy gun", reveal: "A supply case from the wrecked checkpoint. Something heavy is strapped inside.", look: 3, beacon: 0xffb347, wreck: true,
    call: { after: "briefed", range: 260, line: { from: "Okafor", text: "We lost a heavy gun at Checkpoint Alder on the ring road. If you pass that way, look for the amber lamp." } },
  },
  { id: "cache-scatter", weapon: "scatter", prompt: "Take the shotgun", reveal: "A gate guard's locker. The Breaker inside is still oiled.", look: 2, beacon: 0xffb347 },
  { id: "cache-flame", weapon: "flame", prompt: "Take the flamethrower", reveal: "A firebreak crew's case. The tank still smells of fuel.", look: 3, beacon: 0xff7a3a },
];

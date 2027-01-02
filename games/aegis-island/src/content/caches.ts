import type { WeaponId } from "./weapons.ts";

export interface CacheDef {
  id: string;
  weapon: WeaponId;
  prompt: string;
  /** Short line shown when the player first comes close. */
  reveal: string;
  hint: string;
}

/** Discoverable weapon caches. Optional, but placed on or beside the critical path. */
export const CACHES: readonly CacheDef[] = [
  { id: "cache-hmg", weapon: "hmg", prompt: "Take the heavy gun", reveal: "A wrecked checkpoint crate. Something heavy is still strapped inside.", hint: "Follow the gold lamp at the first ring-road gate." },
  { id: "cache-scatter", weapon: "scatter", prompt: "Take the shotgun", reveal: "A gate locker. The Breaker is still oiled.", hint: "City gate road, past the first streets." },
  { id: "cache-flame", weapon: "flame", prompt: "Take the flamethrower", reveal: "A lookout locker. The tank still smells of fuel.", hint: "Rainforest lookout, off the terrace trail." },
];

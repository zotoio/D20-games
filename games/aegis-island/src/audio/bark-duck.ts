/** Barks duck music and ambience by 4 dB. Weapon SFX stay at full gain. */
export const BARK_DUCK_DB = 4;
export const BARK_DUCK_GAIN = 10 ** (-BARK_DUCK_DB / 20);

export type BarkDuckBus = "weapon" | "music" | "ambience";

/** Gain applied while a bark is speaking. Weapons are never attenuated. */
export function barkDuckGain(bus: BarkDuckBus, barkActive: boolean): number {
  if (!barkActive || bus === "weapon") return 1;
  return BARK_DUCK_GAIN;
}

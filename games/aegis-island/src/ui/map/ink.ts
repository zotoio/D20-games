import type { Settings } from "../../content/settings/index.ts";

export interface Ink {
  ally: string;
  foe: string;
  rival: string;
}

/** Marker colours. Every pair stays apart for the kind of colour vision it is named after. */
const PALETTES: Record<Settings["colours"], Ink> = {
  standard: { ally: "#3fd0c0", foe: "#ff5a3c", rival: "#f0c35a" },
  redgreen: { ally: "#5ab4ff", foe: "#ff8a1f", rival: "#f7ec6e" },
  blueyellow: { ally: "#4fd98a", foe: "#ff4060", rival: "#f3b6dc" },
  contrast: { ally: "#00ffff", foe: "#ff3b30", rival: "#ffff00" },
};

/** The colours in use, shared by the HUD and both maps. */
export const ink: Ink = { ...PALETTES.standard };
export const useInk = (id: Settings["colours"]): void => void Object.assign(ink, PALETTES[id]);
export const BONE = "#ece7da";

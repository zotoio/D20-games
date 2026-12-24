import type { RelayId } from "../content/relays.ts";

/** Progress through a run. Shared by every system and written to the save. */
export interface Story {
  relays: Set<RelayId>;
  logs: Set<string>;
  flags: Set<string>;
  landmarks: Set<string>;
  /** 0 to 5. How hard AEGIS is looking for you. */
  alert: number;
  kills: number;
  waypoint: { x: number; z: number } | null;
}

export const newStory = (): Story => ({ relays: new Set(), logs: new Set(), flags: new Set(), landmarks: new Set(), alert: 0, kills: 0, waypoint: null });

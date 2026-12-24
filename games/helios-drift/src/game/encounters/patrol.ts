import { ambush, fight } from "./ambush.ts";
import type { EncounterFactory } from "./types.ts";

export const patrol: EncounterFactory = (game) => {
  ambush(game, ["drone", "drone", "drone"], 1100);
  return fight(game, "Old drones.");
};

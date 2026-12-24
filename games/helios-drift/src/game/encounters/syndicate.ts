import { ambush, fight } from "./ambush.ts";
import type { EncounterFactory } from "./types.ts";

export const syndicate: EncounterFactory = (game) => {
  ambush(game, ["corvette", "raider"], 2400);
  return fight(game, "Syndicate.");
};

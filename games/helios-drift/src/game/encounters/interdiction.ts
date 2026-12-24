import { BODIES } from "../../content/bodies.ts";
import { ambush, fight } from "./ambush.ts";
import type { EncounterFactory } from "./types.ts";

/** Pirates. More of them on worse lanes, and fewer against a ship that has not been in a fight before. */
export const interdiction: EncounterFactory = (game) => {
  const v = game.state.voyage;
  const risk = v ? Math.max(BODIES[v.from].risk, BODIES[v.to].risk) : 0.3;
  const n = Math.min(4, 1 + Math.round(risk * 3) + (game.state.log.kills > 12 ? 1 : 0) - (game.state.log.kills < 2 ? 1 : 0));
  ambush(game, Array.from({ length: Math.max(1, n) }, () => "raider" as const), 1900);
  return fight(game, "Raiders.");
};

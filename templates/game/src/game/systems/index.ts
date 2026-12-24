import type { Game } from "../game.ts";
import { Collecting } from "./collecting.ts";
import { Movement } from "./movement.ts";
import { Scoring } from "./scoring.ts";

/** Every system, in the order it runs. Add one by giving it a line here; it is then `game.sys.<name>`. */
const REGISTRY = {
  movement: (g: Game) => new Movement(g),
  collecting: (g: Game) => new Collecting(g),
  scoring: (g: Game) => new Scoring(g),
};

export type Systems = { readonly [K in keyof typeof REGISTRY]: ReturnType<(typeof REGISTRY)[K]> };

export const createSystems = (g: Game): Systems => Object.fromEntries(Object.entries(REGISTRY).map(([name, make]) => [name, make(g)])) as unknown as Systems;

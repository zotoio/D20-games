import type { Game } from "../game.ts";

/** One stop in the lane. It builds itself in its constructor. */
export interface Encounter {
  /** One line on the console about what to do. */
  readonly task: string;
  /** Why the ship cannot leave yet, or null. */
  hold(): string | null;
  update?(dt: number): void;
}
export type EncounterFactory = (game: Game) => Encounter;

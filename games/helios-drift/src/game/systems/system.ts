/** One rule of the game. Systems run in the order `systems/index.ts` lists them and find each other through `game.sys`. */
export type System = object & {
  /** Called on loading and whenever the ship arrives somewhere else. */
  enter?(): void;
  update?(dt: number): void;
};

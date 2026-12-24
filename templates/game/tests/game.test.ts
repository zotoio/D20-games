import { describe, expect, it } from "vitest";
import { BEACONS } from "../src/content/beacons.ts";
import { RULES } from "../src/content/rules.ts";
import { Game } from "../src/game/game.ts";
import { buildArena } from "../src/world/arena.ts";

const play = (g: Game, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) g.frame(1 / 60);
};

describe("game", () => {
  it("lays out the same arena for the same seed", () => {
    expect(buildArena(7)).toEqual(buildArena(7));
    expect(buildArena(7)).not.toEqual(buildArena(8));
  });

  it("scores a beacon once", () => {
    const g = new Game(7);
    const b = g.arena.beacons[0]!;
    g.arena.beacons.splice(1);
    Object.assign(g.player, { x: b.x, z: b.z });
    play(g, 1);
    expect(g.sys.scoring.score).toBe(BEACONS[b.kind].points);
    expect(g.over).toBe(true);
  });

  it("keeps the player inside and ends on time", () => {
    const g = new Game(7);
    g.input.x = 1;
    play(g, RULES.seconds + 1);
    expect(g.player.x).toBeLessThanOrEqual(RULES.arena);
    expect(g.over).toBe(true);
  });
});

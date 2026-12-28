import type { Game } from "../game.ts";
import { Boarding } from "./boarding.ts";
import { Clock } from "./clock.ts";
import { Combat } from "./combat.ts";
import { Damage } from "./damage.ts";
import { Docking } from "./docking.ts";
import { Encounters } from "./encounters.ts";
import { Enemies } from "./enemies.ts";
import { FaunaSystem } from "./fauna.ts";
import { Flight } from "./flight.ts";
import { ForageSystem } from "./forage.ts";
import { Guide } from "./guide.ts";
import { HoldSystem } from "./hold.ts";
import { Lanes } from "./lanes.ts";
import { Life } from "./life.ts";
import { Mining } from "./mining.ts";
import { Rover } from "./rover.ts";
import { Scanner } from "./scanner.ts";
import type { System } from "./system.ts";
import { Trade } from "./trade.ts";
import { Transit } from "./transit.ts";
import { Veins } from "./veins.ts";
import { Walking } from "./walking.ts";

const make = {
  clock: (g: Game) => new Clock(g),
  transit: (g: Game) => new Transit(g),
  boarding: (g: Game) => new Boarding(g),
  rover: (g: Game) => new Rover(g),
  walking: (g: Game) => new Walking(g),
  flight: (g: Game) => new Flight(g),
  docking: (g: Game) => new Docking(g),
  veins: (g: Game) => new Veins(g),
  forage: (g: Game) => new ForageSystem(g),
  mining: (g: Game) => new Mining(g),
  hold: (g: Game) => new HoldSystem(g),
  scanner: (g: Game) => new Scanner(g),
  enemies: (g: Game) => new Enemies(g),
  fauna: (g: Game) => new FaunaSystem(g),
  combat: (g: Game) => new Combat(g),
  damage: (g: Game) => new Damage(g),
  life: (g: Game) => new Life(g),
  encounters: (g: Game) => new Encounters(g),
  lanes: (g: Game) => new Lanes(g),
  trade: (g: Game) => new Trade(g),
  guide: (g: Game) => new Guide(g),
};

type Name = keyof typeof make;
export type Systems = { readonly [K in Name]: ReturnType<(typeof make)[K]> } & Readonly<Record<Name, System>>;
/** The order rules run in each step. */
export const ORDER = Object.keys(make) as Name[];
export const makeSystems = (g: Game): Systems => Object.fromEntries(ORDER.map((n) => [n, make[n](g)])) as unknown as Systems;

import type { BodyId } from "../../content/bodies.ts";
import { COMMODITIES, type CommodityId } from "../../content/commodities.ts";
import { DAY, RULES } from "../../content/rules.ts";
import { SHIPS, type ShipId } from "../../content/ships/index.ts";
import { STATIONS } from "../../content/stations.ts";
import { MAX_LEVEL, UPGRADES, type UpgradeId } from "../../content/upgrades.ts";
import { boardFor, type Contract } from "../../world/contracts.ts";
import { trade as deal } from "../../world/market.ts";
import { Ship } from "../ship.ts";
import { newShip } from "../state.ts";
import { crates, levelOf, put, room, shipStats } from "../stats.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const REFINE_FEE = 0.06;
const AIR = 9;
const HULL = 5.5;
const FAULT = 90;
const BERTH = 14;

/** Money. Everything a station does for a ship, and what the ship can do for itself with what it carries. */
export class Trade implements System {
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
    game.bus.on("killed", ({ enemy }) => {
      for (const c of game.state.contracts) {
        if (c.kind !== "bounty" || c.enemy !== enemy || c.done >= c.count) continue;
        c.done++;
        game.say(c.done === c.count ? `Bounty met. Report to ${STATIONS[c.to].name}.` : `Bounty: ${c.done} of ${c.count}.`, "good");
        break;
      }
    });
  }

  private spend(n: number): boolean {
    const { state, bus } = this.game;
    if (state.credits < n) {
      this.game.say("Not enough credits.", "warn");
      bus.emit("sound", { name: "deny" });
      return false;
    }
    state.credits -= n;
    bus.emit("sound", { name: "cash" });
    return true;
  }

  private earn(n: number): void {
    this.game.state.credits += n;
    this.game.state.log.earned += n;
    this.game.bus.emit("sound", { name: "cash" });
  }

  /** What `n` units would fetch or cost here. */
  price(c: CommodityId, n: number, way: "buy" | "sell"): number {
    const { state } = this.game;
    return deal(state.station, c, state.seed, state.time, state.shelves[state.station]![c]!, n, way, false);
  }

  sell(c: CommodityId, n: number): number {
    const { state, bus } = this.game;
    const units = Math.min(n, state.ship.cargo[c] ?? 0);
    if (units <= 0) return 0;
    const credits = deal(state.station, c, state.seed, state.time, state.shelves[state.station]![c]!, units, "sell", true);
    put(state.ship.cargo, c, -units);
    this.earn(credits);
    bus.emit("sold", { item: c, units, credits });
    bus.emit("fact", "sold");
    return credits;
  }

  buy(c: CommodityId, n: number): number {
    const { state, ship } = this.game;
    const shelf = state.shelves[state.station]![c]!;
    let units = Math.min(n, Math.floor(shelf.stock), room(state.ship.cargo, c, ship.def.crates));
    while (units > 0 && this.price(c, units, "buy") > state.credits) units--;
    if (units <= 0) {
      this.game.say(shelf.stock < 1 ? "They have none left." : room(state.ship.cargo, c, ship.def.crates) < 1 ? "No room in the hold." : "Not enough credits.", "warn");
      return 0;
    }
    const cost = deal(state.station, c, state.seed, state.time, shelf, units, "buy", true);
    this.spend(cost);
    put(state.ship.cargo, c, units);
    return cost;
  }

  get fuelPrice(): number {
    return STATIONS[this.game.state.station].fuel;
  }

  /** Tonnes that fit and can be paid for. */
  refuel(): void {
    const { state } = this.game;
    const n = Math.min(shipStats(state).tank - state.ship.fuel, state.credits / this.fuelPrice);
    if (n < 0.01) return void this.game.say("The tanks are full.");
    if (this.spend(Math.ceil(n * this.fuelPrice))) state.ship.fuel += n;
  }

  get airPrice(): number {
    const { state, ship } = this.game;
    return Math.ceil(Math.max(0, ship.def.supplies - state.ship.supplies) * AIR);
  }
  resupply(): void {
    if (this.airPrice === 0) return void this.game.say("Air and food are full.");
    if (this.spend(this.airPrice)) this.game.state.ship.supplies = this.game.ship.def.supplies;
  }

  get repairPrice(): number {
    const { state } = this.game;
    return Math.ceil(Math.max(0, shipStats(state).hull - state.ship.hull) * HULL + state.ship.faults.length * FAULT);
  }
  repair(): void {
    const { state } = this.game;
    if (this.repairPrice === 0) return void this.game.say("Nothing to mend.");
    if (!this.spend(this.repairPrice)) return;
    state.ship.hull = shipStats(state).hull;
    state.ship.faults = [];
  }

  /** Survey data is worth most to people who study it. */
  get dataPrice(): number {
    const { state } = this.game;
    return Math.round(state.data * (STATIONS[state.station].kind === "spire" ? 1.5 : 1));
  }
  sellData(): void {
    if (this.dataPrice <= 0) return;
    this.earn(this.dataPrice);
    this.game.state.data = 0;
    this.game.bus.emit("fact", "sold");
  }

  upgradeCost(id: UpgradeId): number | null {
    const l = levelOf(this.game.state, id);
    return l >= MAX_LEVEL ? null : UPGRADES[id].cost[l as 0 | 1 | 2];
  }
  upgrade(id: UpgradeId): void {
    const { state, bus } = this.game;
    const cost = this.upgradeCost(id);
    if (cost === null || !this.spend(cost)) return;
    const before = shipStats(state);
    const on = UPGRADES[id].on === "ship" ? state.ship.upgrades : state.pilot.upgrades;
    on[id] = (on[id] ?? 0) + 1;
    const after = shipStats(state);
    // New plates and coils arrive whole.
    state.ship.hull += Math.max(0, after.hull - before.hull);
    state.ship.shield += Math.max(0, after.shield - before.shield);
    bus.emit("fact", "upgraded");
    this.game.say(`${UPGRADES[id].name} fitted.`, "good");
  }

  /** What the yard gives for the ship you came in. */
  get tradeIn(): number {
    const { state, ship } = this.game;
    const bolted = Object.entries(state.ship.upgrades).reduce((n, [id, l]) => n + UPGRADES[id as UpgradeId].cost.slice(0, l).reduce((a, b) => a + b, 0), 0);
    return Math.round((ship.def.price * 0.7 + bolted * 0.5) * (0.6 + 0.4 * Math.min(1, state.ship.hull / ship.def.hull)));
  }

  shipRefusal(id: ShipId): string | null {
    const { state } = this.game;
    if (id === state.ship.id) return "You are flying one.";
    if (crates(state.ship.cargo) > SHIPS[id].crates) return "Your cargo would not fit.";
    if (SHIPS[id].price - this.tradeIn > state.credits) return "Not enough credits.";
    return null;
  }
  buyShip(id: ShipId): void {
    const { state, bus } = this.game;
    if (this.shipRefusal(id)) return;
    if (!this.spend(SHIPS[id].price - this.tradeIn)) return;
    const { cargo } = state.ship;
    state.ship = { ...newShip(id, state.seed, state.log.crossings + Math.round(state.time)), cargo };
    this.game.ship = new Ship(id);
    this.game.sys.docking.enter();
    this.game.say(`The ${state.ship.name} is yours.`, "good");
    bus.emit("checkpoint", null);
  }

  /** Contracts on this station's board that nobody has taken. */
  board(): Contract[] {
    const { state, orbits } = this.game;
    return boardFor(state.station, state.seed, orbits, state.time).filter((c) => !state.taken.includes(c.id));
  }

  contractRefusal(c: Contract): string | null {
    const { state, ship } = this.game;
    if (state.contracts.length >= 6) return "Six is as many as anyone can keep straight.";
    if (c.kind === "delivery" && room(state.ship.cargo, c.item!, ship.def.crates) < c.count) return "Not enough room in the hold.";
    return null;
  }
  accept(c: Contract): void {
    const { state } = this.game;
    if (this.contractRefusal(c)) return;
    state.taken.push(c.id);
    state.contracts.push({ ...c, done: 0 });
    if (c.kind === "delivery") put(state.ship.cargo, c.item!, c.count);
    // Data already gathered counts towards a survey.
    if (c.kind === "survey") this.surveyed(c.body!);
    this.game.bus.emit("sound", { name: "chime" });
  }
  drop(id: string): void {
    const { state } = this.game;
    const c = state.contracts.find((x) => x.id === id);
    if (!c) return;
    state.contracts = state.contracts.filter((x) => x !== c);
    if (c.kind !== "delivery") return;
    const kept = Math.min(c.count, state.ship.cargo[c.item!] ?? 0);
    put(state.ship.cargo, c.item!, -kept);
    const owed = Math.round((c.count - kept) * COMMODITIES[c.item!].price * 1.5);
    state.credits -= owed;
    this.game.say(owed ? `Contract dropped. ${owed} credits for what is missing.` : "Contract dropped, cargo returned.");
  }

  surveyed(body: BodyId): void {
    const { state } = this.game;
    for (const c of state.contracts) if (c.kind === "survey" && c.body === body) c.done = Math.min(c.count, state.scans[body]?.length ?? 0);
  }

  ready(c: { kind: string; to: string; item: CommodityId | null; count: number; done: number }): boolean {
    const { state } = this.game;
    if (c.to !== state.station) return false;
    return c.kind === "delivery" ? (state.ship.cargo[c.item!] ?? 0) >= c.count : c.done >= c.count;
  }

  /** Pays out whatever is finished and owed here. */
  handIn(): void {
    const { state } = this.game;
    for (const c of state.contracts.filter((x) => this.ready(x))) {
      if (c.kind === "delivery") put(state.ship.cargo, c.item!, -c.count);
      state.contracts = state.contracts.filter((x) => x !== c);
      this.earn(c.reward);
      this.game.say(`Contract complete. ${c.reward.toLocaleString("en")} credits.`, "good");
    }
  }

  /** Waits at the dock for a better day to leave. */
  wait(days: number): void {
    const { state, sys } = this.game;
    if (state.docked && !this.spend(days * BERTH)) return;
    sys.clock.pass(days * DAY);
    this.game.say(`${days} days later.`);
  }
  readonly berth = BERTH;

  /** Units that could be made from what is aboard. */
  yield(c: CommodityId): number {
    const r = COMMODITIES[c].refine;
    return r ? Math.floor((this.game.state.ship.cargo[c] ?? 0) / r.per) : 0;
  }
  refineCost(c: CommodityId, made: number): number {
    const r = COMMODITIES[c].refine;
    return r && this.game.state.docked ? Math.ceil(COMMODITIES[r.to].price * made * REFINE_FEE) : 0;
  }
  canRefine(): boolean {
    const { state, ship } = this.game;
    return state.docked ? STATIONS[state.station].refinery || ship.def.refinery : ship.def.refinery;
  }
  refine(c: CommodityId, made: number): void {
    const { state, bus } = this.game;
    const r = COMMODITIES[c].refine;
    const n = Math.min(made, this.yield(c));
    if (!r || n <= 0 || !this.canRefine()) return;
    const cost = this.refineCost(c, n);
    if (cost && !this.spend(cost)) return;
    put(state.ship.cargo, c, -n * r.per);
    put(state.ship.cargo, r.to, n);
    bus.emit("sound", { name: "refine" });
    this.game.say(`${n * r.per} ${COMMODITIES[c].name.toLowerCase()} became ${n} ${COMMODITIES[r.to].name.toLowerCase()}.`, "good");
  }

  /** Burns refined fuel into the tank. */
  crack(c: CommodityId): void {
    const { state, bus } = this.game;
    const each = COMMODITIES[c].fuel;
    const space = shipStats(state).tank - state.ship.fuel;
    if (!each || !(state.ship.cargo[c] ?? 0)) return;
    if (space < each * 0.25) return void this.game.say("The tanks are full.");
    put(state.ship.cargo, c, -1);
    state.ship.fuel += Math.min(space, each);
    bus.emit("sound", { name: "refine" });
  }

  /** Eats one unit from the suit, the rover or the hold. */
  eat(c: CommodityId, from: "suit" | "rover" | "ship"): void {
    const { state, crew, ship, sys, bus } = this.game;
    const food = COMMODITIES[c].nourishment;
    if (!food || sys.damage.lost) return;
    const h = from === "suit" ? state.pilot.carried : from === "rover" ? state.rover.cargo : state.ship.cargo;
    if (!(h[c] ?? 0)) return;
    if (from === "ship" && crew.outside) return void this.game.say("Go aboard to use provisions from the hold.", "warn");
    if (from === "rover" && crew.mode !== "rover") return void this.game.say("Get into the rover to use its provisions.", "warn");
    const health = Math.min(food.health, Math.max(0, RULES.suit.health - state.pilot.health));
    const days = Math.min(food.days, Math.max(0, ship.def.supplies - state.ship.supplies));
    if (health <= 0 && days <= 0) return void this.game.say("You are healthy and the ship's air and food are full.");
    put(h, c, -1);
    state.pilot.health += health;
    state.ship.supplies += days;
    this.game.say(`Used 1 ${COMMODITIES[c].name.toLowerCase()}: +${Math.round(health)} health, +${days.toFixed(1)} days of air and food.`, "good");
    bus.emit("sound", { name: "stow" });
  }

  /** Leaves fuel and air in orbit for the way back. */
  leaveCache(fuel: number, supplies: number): string | null {
    const { state, ship, sys, bus } = this.game;
    if (state.docked || ship.landed || sys.transit.under) return "Caches are left in open space.";
    if (fuel > state.ship.fuel || supplies > state.ship.supplies) return "You do not have that much.";
    if (state.caches.length >= 20) return "Too many beacons already.";
    const at = ship.pos.clone().addScaledVector(ship.forward, -ship.def.radius - 14);
    state.ship.fuel -= fuel;
    state.ship.supplies -= supplies;
    state.caches.push({ id: `c${Math.round(state.time)}-${state.caches.length}`, body: state.body, pos: { x: at.x, y: at.y, z: at.z }, fuel, supplies });
    bus.emit("sound", { name: "airlock" });
    this.game.say("Cache away. Its beacon shows in the planner.", "good");
    return null;
  }

  /** The cache within reach of the ship. */
  get cache() {
    const { state, ship, sys } = this.game;
    if (state.docked || sys.transit.under) return null;
    return state.caches.find((c) => c.body === state.body && Math.hypot(c.pos.x - ship.pos.x, c.pos.y - ship.pos.y, c.pos.z - ship.pos.z) < 500) ?? null;
  }
  takeCache(): void {
    const { state, ship, bus } = this.game;
    const c = this.cache;
    if (!c) return;
    state.ship.fuel = Math.min(shipStats(state).tank, state.ship.fuel + c.fuel);
    state.ship.supplies = Math.min(ship.def.supplies, state.ship.supplies + c.supplies);
    state.caches = state.caches.filter((x) => x !== c);
    bus.emit("sound", { name: "stow" });
    this.game.say(`Cache aboard: ${c.fuel.toFixed(1)} t of fuel, ${c.supplies.toFixed(0)} days of air.`, "good");
  }

  /** A tanker for people who misjudged it. */
  get tankerPrice(): number {
    return Math.round(shipStats(this.game.state).tank * 0.35 * 150);
  }
  callTanker(): void {
    const { state } = this.game;
    const st = shipStats(state);
    // Nobody is left to die over a bill. They will take it out of the next one.
    state.credits -= this.tankerPrice;
    this.game.sys.clock.pass(4 * DAY, true);
    state.ship.fuel = Math.min(st.tank, state.ship.fuel + st.tank * 0.35);
    state.ship.supplies = Math.max(state.ship.supplies, st.def.supplies * 0.4);
    this.game.say("The tanker came. It took four days and it was not cheap.", "warn");
  }
}

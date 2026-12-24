import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BODIES, PORTS_OF_CALL, type BodyId } from "../src/content/bodies.ts";
import type { Action } from "../src/content/keys.ts";
import { DAY } from "../src/content/rules.ts";
import type { ShipId } from "../src/content/ships/index.ts";
import type { EncounterId } from "../src/content/travel.ts";
import { STATION_IDS, STATIONS } from "../src/content/stations.ts";
import { ENCOUNTER_IDS } from "../src/content/travel.ts";
import { frame } from "../src/game/crew.ts";
import { Game } from "../src/game/game.ts";
import { parseSave, writeSave } from "../src/game/save.ts";
import { Ship } from "../src/game/ship.ts";
import { newShip, newState } from "../src/game/state.ts";
import { units } from "../src/game/stats.ts";

const DT = 1 / 60;
const SEED = 1977;

function start(ship?: ShipId, body?: BodyId): Game {
  const s = newState(SEED);
  if (ship) s.ship = newShip(ship, SEED, 1);
  if (body) {
    s.body = body;
    s.station = STATION_IDS.find((id) => STATIONS[id].body === body) ?? s.station;
    s.played = 1;
  }
  const g = new Game(s);
  g.sys.transit.park();
  return g;
}
function run(g: Game, seconds: number, each?: (t: number) => void): void {
  for (let t = 0; t < seconds; t += DT) {
    each?.(t);
    g.update(DT);
  }
}
function until(g: Game, done: () => boolean, limit: number, each?: () => void): void {
  for (let t = 0; t < limit; t += DT) {
    if (done()) return;
    each?.();
    g.update(DT);
  }
  expect(done(), "gave up waiting").toBe(true);
}
const tap = (g: Game, a: Action) => {
  g.controls.press(a);
  g.update(DT);
  g.controls.lift(a);
};
/** Puts the ship above a site and lets the landing assist bring it down. */
function landAt(g: Game, dir: { x: number; y: number; z: number }): void {
  const p = g.place.planet!;
  const up = new Vector3(dir.x, dir.y, dir.z);
  g.ship.pos.copy(up).multiplyScalar(p.radius + p.height(dir) + 300);
  g.ship.vel.set(0, 0, 0);
  frame(new Vector3(-up.z, 0, up.x).normalize(), up, g.ship.quat);
  g.sys.flight.enter();
  g.update(DT);
  tap(g, "land");
  until(g, () => g.ship.landed, 90);
}
/** Walks the shortest line towards a point in ship space. */
function walkTo(g: Game, x: number, z: number, limit = 12): void {
  g.controls.press("forward");
  until(g, () => g.crew.mode !== "walk" || Math.hypot(g.crew.pos.x - x, g.crew.pos.z - z) < 0.3, limit, () => {
    g.crew.yaw = Math.atan2(-(x - g.crew.pos.x), -(z - g.crew.pos.z));
  });
  g.controls.lift("forward");
}

describe("the loop in a Dart", () => {
  const g = start();
  const { state } = g;

  it("scans the world below and marks something to dig", () => {
    g.ship.pos.setLength(g.place.planet!.radius + 12_000);
    tap(g, "scan");
    until(g, () => g.sys.scanner.sweep === null && g.sys.scanner.known.length > 0, 20);
    expect(g.sys.scanner.known.length).toBeGreaterThan(8);
    expect(state.data).toBeGreaterThan(100);
    expect(state.target).toMatch(/^vitrea\/d/);
  });

  it("lands on the marked site without a scratch", () => {
    const site = g.place.planet!.site(state.target!.split("/")[1]!)!;
    const hull = state.ship.hull;
    landAt(g, site.dir);
    expect(state.ship.hull).toBe(hull);
    expect(g.ship.up.dot(g.up)).toBeGreaterThan(0.95);
  });

  it("walks aft, cycles the airlock and goes down the ramp on foot", () => {
    tap(g, "seat");
    expect(g.crew.mode).toBe("walk");
    walkTo(g, 0, 4.2);
    g.crew.yaw = -Math.PI / 2;
    run(g, 0.2);
    expect(g.sys.boarding.focus?.prompt).toBe("Cycle the airlock");
    tap(g, "use");
    until(g, () => g.ship.ramp === 1, 5);
    walkTo(g, 0, 12);
    expect(g.crew.mode).toBe("foot");
    expect(g.place.altitude(g.crew.pos)).toBeLessThan(0.6);
  });

  it("cuts ore until the suit is full, and carries it home", () => {
    until(g, () => g.sys.veins.list.length > 3, 3);
    for (const v of [...g.sys.veins.list].sort((a, b) => a.pos.distanceTo(g.crew.pos) - b.pos.distanceTo(g.crew.pos))) {
      if (g.sys.hold.spare <= 0) break;
      g.crew.pos.copy(v.pos).addScaledVector(g.crew.facing, -2.4).setLength(v.pos.length());
      const eye = g.eye();
      const to = v.pos.clone().sub(eye.pos).normalize();
      g.crew.pitch = Math.asin(to.dot(g.up));
      g.crew.facing.copy(to).addScaledVector(g.up, -to.dot(g.up)).normalize();
      g.controls.fire = true;
      run(g, 9);
      g.controls.fire = false;
    }
    const got = units(state.pilot.carried);
    expect(got).toBe(24);
    const r = g.ship.hull.ramp;
    g.ship.toWorld({ x: r.x, y: 0, z: r.z + r.length + 1.5 }, g.crew.pos);
    g.controls.press("forward");
    until(g, () => g.crew.mode === "walk", 8, () => {
      g.crew.facing.copy(g.ship.forward).addScaledVector(g.up, -g.ship.forward.dot(g.up)).normalize();
    });
    g.controls.lift("forward");
    expect(units(state.pilot.carried)).toBe(0);
    expect(units(state.ship.cargo)).toBe(got);
  });

  it("lifts off, docks and sells for a profit, with the price falling", () => {
    g.sys.walking.sitDown();
    g.controls.press("up");
    until(g, () => !g.ship.landed && g.sys.flight.altitude > 40, 12);
    g.controls.lift("up");
    const port = g.place.ports[0]!;
    g.ship.pos.copy(port.pos).addScaledVector(port.toward, -300);
    g.ship.vel.set(0, 0, 0);
    run(g, 0.2);
    tap(g, "use");
    expect(state.docked).toBe(true);
    const item = Object.keys(state.ship.cargo)[0] as "cryoisotope";
    const before = state.credits;
    const first = g.sys.trade.price(item, 1, "sell");
    g.sys.trade.sell(item, 99);
    expect(state.credits).toBeGreaterThan(before + 600);
    expect(g.sys.trade.price(item, 1, "sell")).toBeLessThan(first);
    g.sys.trade.sellData();
    g.sys.trade.upgrade("sensors");
    expect(state.ship.upgrades.sensors).toBe(1);
    expect(state.facts).toEqual(expect.arrayContaining(["scanned", "landed", "outside", "mined", "docked", "sold", "upgraded"]));
  });

  it("survives a save and a load exactly", () => {
    const text = writeSave(g.snapshot(), 1);
    const back = parseSave(text);
    expect(back.ok && back.file.state).toEqual(JSON.parse(text).state);
    const again = new Game(back.ok ? back.file.state : newState(1));
    expect(again.state.docked).toBe(true);
    expect(again.ship.pos.distanceTo(g.ship.pos)).toBeLessThan(0.01);
  });
});

describe("crossings", () => {
  it("burns, coasts, flips, brakes and arrives, asleep or awake", () => {
    const g = start();
    const fuel = g.state.ship.fuel;
    g.ship.pos.setLength(g.place.planet!.radius + 16_000);
    g.update(DT);
    const j = g.sys.transit.plan("cinder", "cruise");
    expect(g.sys.transit.launch("cinder", "cruise")).toBeNull();
    g.state.ahead = [];
    expect(g.place.kind).toBe("lane");
    const nose = g.ship.forward;
    run(g, 5);
    expect(g.state.time).toBeGreaterThan(4 * 3600);
    tap(g, "seat");
    expect(g.sys.transit.sleep()).toBeNull();
    const air = g.state.ship.supplies;
    until(g, () => g.sys.transit.now?.leg === "brake", 60);
    expect(g.ship.forward.dot(nose)).toBeLessThan(0);
    until(g, () => g.place.body === "cinder", 60);
    expect(air - g.state.ship.supplies).toBeLessThan(1.5);
    expect(fuel - g.state.ship.fuel).toBeCloseTo(j.fuel, 1);
    expect(g.sys.flight.altitude).toBeGreaterThan(5000);
    expect(g.sys.clock.rate).toBe(1);
  });

  it("refuses to leave from the ground, without fuel, or without air", () => {
    const g = start();
    g.state.ship.fuel = 0.5;
    expect(g.sys.transit.launch("nereid", "sprint")).toMatch(/fuel/);
    g.state.ship.fuel = 14;
    g.state.ship.supplies = 0.2;
    g.ship.pos.setLength(g.place.planet!.radius + 16_000);
    g.update(DT);
    expect(g.sys.transit.launch("carthage", "cruise")).toMatch(/air/);
    g.state.ship.supplies = 20;
    landAt(g, g.place.planet!.sites[0]!.dir);
    expect(g.sys.transit.launch("carthage", "cruise")).toMatch(/Climb/);
  });

  it.each(ENCOUNTER_IDS)("stops for a %s and can get going again", (id: EncounterId) => {
    const g = start();
    g.ship.pos.setLength(g.place.planet!.radius + 16_000);
    g.update(DT);
    g.sys.transit.launch("cinder", "cruise");
    g.state.ahead = [{ id, along: 0.3 }];
    tap(g, "seat");
    g.sys.transit.sleep();
    until(g, () => g.sys.encounters.current !== null, 60);
    until(g, () => !g.sys.transit.sleeping, 5);
    expect(g.sys.clock.rate).toBe(1);
    expect(g.sys.encounters.current!.id).toBe(id);
    expect(g.sys.encounters.current!.run.task.length).toBeGreaterThan(10);
    run(g, 2);
    for (const f of [...g.sys.enemies.list]) g.sys.enemies.hurt(f, 1e5, f.pos.clone());
    for (const f of [...g.state.ship.faults]) g.sys.damage.mend(f);
    run(g, 0.1);
    tap(g, "resume");
    expect(g.sys.transit.moving).toBe(true);
    until(g, () => g.place.body === "cinder", 200);
  });
});

describe("every world", () => {
  it.each(PORTS_OF_CALL.filter((b) => BODIES[b].radius > 0))("%s can be landed on, walked on and left", (body) => {
    const g = start("dart", body);
    g.state.pilot.upgrades.suit = 3;
    const site = g.place.planet!.sites.find((s) => s.kind === "deposit" && !s.guards.length)!;
    landAt(g, site.dir);
    g.sys.walking.standUp();
    g.crew.pos.set(0, 0, 4.4);
    g.ship.rampDown = true;
    until(g, () => g.ship.ramp === 1, 4);
    walkTo(g, 0, 14);
    expect(g.crew.mode).toBe("foot");
    const from = g.crew.pos.clone();
    g.controls.press("forward");
    run(g, 4);
    g.controls.lift("forward");
    expect(g.crew.pos.distanceTo(from)).toBeGreaterThan(6);
    expect(g.place.altitude(g.crew.pos)).toBeLessThan(3);
    expect(g.sys.veins.list.length).toBeGreaterThan(4);
    g.sys.walking.sitDown();
    g.controls.press("up");
    until(g, () => g.sys.flight.altitude > 100, 20);
  });

  it("lets a Horizon put a rover down and bring back what it digs", () => {
    const g = start("horizon", "carthage");
    landAt(g, g.place.planet!.sites.find((s) => s.kind === "deposit")!.dir);
    expect(g.sys.rover.deploy()).toBeNull();
    until(g, () => g.ship.ramp === 1, 4);
    g.sys.rover.mount();
    g.controls.press("back");
    run(g, 1);
    g.controls.lift("back");
    g.controls.press("forward");
    run(g, 3);
    g.controls.lift("forward");
    expect(g.sys.rover.pos.distanceTo(g.ship.pos)).toBeGreaterThan(20);
    g.sys.hold.carry("salvage", 40);
    expect(g.state.rover.cargo.salvage).toBe(40);
    g.sys.rover.stow();
    expect(g.state.ship.cargo.salvage).toBe(40);
  });

  it("cracks the ice under a loaded Mule", () => {
    const g = start("mule", "nereid");
    const p = g.place.planet!;
    const thin = p.sites.filter((s) => s.kind !== "hazard" && s.kind !== "wreck").sort((a, b) => p.bearing(a.dir) - p.bearing(b.dir))[0]!;
    expect(p.bearing(thin.dir)).toBeLessThan(500);
    landAt(g, thin.dir);
    expect(g.sys.flight.cracking).toBeGreaterThan(8);
    const hull = g.state.ship.hull;
    until(g, () => !g.ship.landed, 12);
    expect(g.state.ship.hull).toBeLessThan(hull);
  });
});

describe("zero-g", () => {
  it("mines a rock with the ship's laser and boards a hulk by hand", () => {
    const g = start("mule", "shards");
    const v = g.sys.veins.list.find((x) => x.kind === "rock" && x.r > 20 && x.pos.length() > 1500)!;
    const away = v.pos.clone().normalize();
    g.ship.pos.copy(v.pos).addScaledVector(away, v.r + 160);
    g.place.rocks.splice(0, g.place.rocks.length, v.rock!);
    frame(away.clone().negate(), new Vector3(0, 1, 0), g.ship.quat);
    g.ship.mode = "mining";
    g.controls.fire = true;
    run(g, 6);
    g.controls.fire = false;
    expect(g.state.ship.cargo[v.item] ?? 0).toBeGreaterThan(3);

    const hulk = g.place.hulks[0]!;
    g.ship.pos.copy(hulk.pos).add(new Vector3(0, 60, 0));
    g.ship.vel.set(0, 0, 0);
    g.sys.enemies.enter();
    g.sys.walking.standUp();
    g.sys.boarding.ramp(true);
    until(g, () => g.ship.ramp === 1, 4);
    const r = g.ship.hull.ramp;
    g.crew.pos.set(r.x, r.y, r.z);
    walkTo(g, r.x + r.dx * 20, r.z + r.dz * 20);
    expect(g.crew.mode).toBe("eva");
    const panel = g.sys.veins.list.find((x) => x.kind === "panel" && x.id.startsWith(hulk.id))!;
    g.crew.pos.copy(panel.pos).addScaledVector(panel.up, 3);
    g.crew.vel.set(0, 0, 0);
    frame(panel.up.clone().negate(), Math.abs(panel.up.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0), g.crew.quat);
    g.controls.fire = true;
    run(g, 8);
    g.controls.fire = false;
    expect(units(g.state.pilot.carried)).toBeGreaterThan(1);
  });
});

describe("fights", () => {
  it("lets raiders hurt a ship that sits still, and lets the guns kill them", () => {
    const g = start("vanguard");
    g.ship.pos.setLength(g.place.planet!.radius + 14_000);
    const at = () => g.ship.pos.clone().addScaledVector(g.ship.forward, 700);
    g.sys.enemies.spawn("raider", at(), null, true);
    g.sys.enemies.spawn("raider", at().addScaledVector(g.ship.right, 100), null, true);
    run(g, 25);
    expect(g.state.ship.shield).toBeLessThan(219);
    g.controls.fire = true;
    until(g, () => g.state.log.kills >= 1, 90, () => {
      const f = g.sys.enemies.list[0];
      if (!f) return;
      g.sys.combat.lock = f;
      frame(g.sys.combat.lead.clone().sub(g.ship.pos).normalize(), g.ship.up, g.ship.quat);
    });
  });

  it("tows a lost ship to its last station and takes the cargo", () => {
    const g = start();
    g.state.ship.cargo = { titanium: 12 };
    g.sys.damage.ship(1e4, "a test");
    expect(g.sys.damage.lost?.units).toBe(12);
    g.sys.damage.recover();
    expect(g.state.docked).toBe(true);
    expect(g.state.ship.cargo).toEqual({});
    expect(g.state.ship.hull).toBeGreaterThan(50);
  });

  it("wakes guardians near a rich vein and keeps them dead", () => {
    const g = start("dart", "carthage");
    const s = g.place.planet!.sites.find((x) => x.guards.length)!;
    landAt(g, s.dir);
    until(g, () => g.sys.enemies.list.length === s.guards.length, 5);
    for (const f of [...g.sys.enemies.list]) g.sys.enemies.hurt(f, 1e4, f.pos);
    expect(g.state.dead.length).toBe(s.guards.length);
    run(g, 3);
    expect(g.sys.enemies.list.length).toBe(0);
  });
});

describe("business", () => {
  it("takes a delivery, fills the hold and pays at the other end", () => {
    const g = start("horizon");
    g.sys.docking.dock("harrow", true);
    const c = g.sys.trade.board().find((x) => x.kind === "delivery")!;
    g.sys.trade.accept(c);
    expect(g.state.ship.cargo[c.item!]).toBe(c.count);
    const before = g.state.credits;
    g.state.station = c.to;
    g.sys.trade.handIn();
    expect(g.state.credits).toBe(before + c.reward);
    expect(g.state.contracts).toEqual([]);
  });

  it("refines aboard a Horizon for more than the ore was worth", () => {
    const g = start("horizon");
    g.state.ship.cargo = { titanium: 20 };
    g.sys.trade.refine("titanium", 10);
    expect(g.state.ship.cargo).toEqual({ alloy: 10 });
  });

  it("changes ships, moves the cargo over and gives something for the old one", () => {
    const g = start();
    g.sys.docking.dock("harrow", true);
    g.state.credits = 60_000;
    g.state.ship.cargo = { food: 10 };
    g.sys.trade.buyShip("vanguard");
    expect(g.ship.def.name).toBe("Vanguard");
    expect(g.ship).toBeInstanceOf(Ship);
    expect(g.state.ship.cargo).toEqual({ food: 10 });
    expect(g.state.credits).toBeGreaterThan(22_000);
  });

  it("leaves a cache and picks it up again", () => {
    const g = start();
    expect(g.sys.trade.leaveCache(3, 5)).toBeNull();
    expect(g.state.ship.fuel).toBeCloseTo(11, 1);
    g.sys.trade.takeCache();
    expect(g.state.ship.fuel).toBeCloseTo(14, 1);
    expect(g.state.caches).toEqual([]);
  });

  it("lets a contract lapse", () => {
    const g = start();
    g.sys.docking.dock("harrow", true);
    g.sys.trade.accept(g.sys.trade.board()[1]!);
    g.sys.clock.pass(400 * DAY);
    expect(g.state.contracts).toEqual([]);
  });
});

describe("saves", () => {
  const good = writeSave(newState(5), 1);
  const spoil = (f: (o: { state: Record<string, unknown> & { ship: Record<string, unknown> } }) => void) => {
    const o = JSON.parse(good);
    f(o);
    return parseSave(JSON.stringify(o)).ok;
  };
  it("refuses anything that is not exactly a save", () => {
    expect(parseSave(good).ok).toBe(true);
    expect(parseSave("{").ok).toBe(false);
    expect(parseSave("x".repeat(500_000)).ok).toBe(false);
    expect(spoil((o) => (o.state.extra = 1))).toBe(false);
    expect(spoil((o) => (o.state.credits = "9"))).toBe(false);
    expect(spoil((o) => (o.state.ship.id = "deathstar"))).toBe(false);
    expect(spoil((o) => (o.state.ship.fuel = -1))).toBe(false);
    expect(spoil((o) => (o.state.ship.power = { engines: 99, shields: 0, weapons: 0 }))).toBe(false);
    expect(spoil((o) => (o.state.body = "tempest"))).toBe(false);
    expect(parseSave(good.replace('"version":1', '"version":2')).ok).toBe(false);
    expect(parseSave(good.replace('"game"', '"__proto__":{"x":1},"game"')).ok).toBe(false);
  });
});

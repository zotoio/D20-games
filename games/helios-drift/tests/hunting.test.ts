import { Mesh, MeshBasicMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BIOMES } from "../src/content/biomes/index.ts";
import { BODY_IDS } from "../src/content/bodies.ts";
import type { FaunaKind } from "../src/content/biomes/types.ts";
import { HUNT_RULES, HUNTING } from "../src/content/fauna.ts";
import { RULES } from "../src/content/rules.ts";
import type { WeaponId } from "../src/content/weapons.ts";
import { Game } from "../src/game/game.ts";
import { newState } from "../src/game/state.ts";
import type { Animal } from "../src/game/systems/fauna.ts";
import type { Library } from "../src/render/materials.ts";
import { buildFaunaSpecies, disposeFaunaSpecies, rigFauna } from "../src/render/models/fauna.ts";
import { cellsAround } from "../src/world/scatter.ts";

const DT = 1 / 60;

function ground(g: Game, at: Vector3): Vector3 {
  const p = g.place.planet!;
  const d = at.clone().normalize();
  return d.multiplyScalar(p.radius + p.height(d));
}

/** A pilot standing in the wilderness of a world that has this kind of animal. */
function hunt(kind: FaunaKind): { g: Game; a: Animal } {
  for (const body of BODY_IDS) {
    const s = newState(1977);
    s.played = 1;
    s.body = body;
    const g = new Game(s);
    g.sys.transit.park();
    if (!g.place.planet || !g.place.biome?.fauna.some((f) => f.kind === kind)) continue;
    const p = g.place.planet;
    for (const site of p.sites) {
      const at = ground(g, new Vector3(site.dir.x, site.dir.y, site.dir.z));
      if (g.place.ports.some((port) => port.pos.distanceTo(at) < 500)) continue;
      g.ship.pos.copy(at);
      g.ship.landed = true;
      g.crew.mode = "foot";
      g.crew.pos.copy(at);
      g.sys.fauna.enter();
      g.sys.fauna.update(DT);
      const a = g.sys.fauna.list.find((x) => x.def.kind === kind && x.visible);
      if (!a) continue;
      for (const other of g.sys.fauna.list) if (other !== a) other.visible = false;
      g.sys.fauna.list.splice(0, g.sys.fauna.list.length, a);
      return { g, a };
    }
  }
  throw new Error(`no ${kind}`);
}

function stand(g: Game, a: Animal, distance: number): void {
  g.crew.pos.copy(ground(g, a.pos.clone().addScaledVector(a.east, distance)));
  g.ship.pos.copy(ground(g, a.pos.clone().addScaledVector(a.east, 25)));
  g.place.up(g.crew.pos, g.up);
}

function shoot(g: Game, a: Animal, weapon: WeaponId = "cutterbolt", hostile = false, power = 1): void {
  const heart = g.sys.fauna.heart(a);
  const up = a.pos.clone().normalize();
  const from = heart.clone().addScaledVector(up, 3);
  g.sys.combat.fire(weapon, from, up.clone().negate(), null, hostile, power, null);
  for (let i = 0; i < 10 && g.sys.combat.bolts.length; i++) g.sys.combat.update(DT);
}

const KINDS = Object.keys(HUNTING) as FaunaKind[];

describe("hunting wildlife", () => {
  it.each(KINDS)("kills a %s with the cutter pulse, drops its resources once and replaces it later", (kind) => {
    const { g, a } = hunt(kind);
    stand(g, a, 12);
    g.state.pilot.carried = {};
    g.sys.mining.drops.length = 0;
    shoot(g, a);
    expect(a.hp).toBeLessThan(a.hunt.hp);
    expect(a.mood).toBe(a.hunt.attack ? "attack" : "flee");
    for (let i = 0; i < 10 && a.mood !== "dead"; i++) shoot(g, a);
    expect(a.mood).toBe("dead");
    const expected = Object.fromEntries(a.hunt.drops.map((d) => [d.item, d.units]));
    expect(Object.fromEntries(g.sys.mining.drops.map((d) => [d.item, d.units]))).toEqual(expected);
    expect(expected.food).toBeGreaterThan(0);
    shoot(g, a);
    expect(g.sys.mining.drops.length).toBe(a.hunt.drops.length);

    g.crew.pos.copy(ground(g, a.pos));
    for (let i = 0; i < 120; i++) g.sys.mining.update(DT);
    expect(g.state.pilot.carried).toEqual(expected);

    for (let i = 0; i < Math.ceil(HUNT_RULES.corpse / DT) + 1; i++) g.sys.fauna.update(DT);
    expect(a.visible).toBe(false);
    for (let t = HUNT_RULES.corpse; t < HUNT_RULES.respawn + 0.1; t += DT) g.sys.fauna.update(DT);
    expect(a.mood).not.toBe("dead");
    expect(a.hp).toBe(a.hunt.hp);
  });

  it("fires the pilot's pulse through the normal controls", () => {
    const { g, a } = hunt("beetle");
    stand(g, a, 5);
    const eye = g.eye();
    const to = g.sys.fauna.heart(a).sub(eye.pos).normalize();
    g.crew.pitch = Math.asin(to.dot(g.up));
    g.crew.facing.copy(to).addScaledVector(g.up, -to.dot(g.up)).normalize();
    g.controls.press("mode");
    g.sys.combat.update(DT);
    g.controls.settle();
    g.controls.lift("mode");
    expect(g.crew.tool).toBe("pulse");
    g.controls.fire = true;
    g.sys.combat.update(DT);
    g.controls.fire = false;
    for (let i = 0; i < 20; i++) g.sys.combat.update(DT);
    expect(a.hp).toBeLessThan(a.hunt.hp);
  });

  it("lets ship guns kill animals and ignores hostile fire", () => {
    const { g, a } = hunt("beetle");
    stand(g, a, 12);
    shoot(g, a, "raiderbolt", true, 100);
    expect(a.hp).toBe(a.hunt.hp);
    g.sys.combat.bolts.length = 0;
    shoot(g, a, "lance", false, 100);
    expect(a.mood).toBe("dead");
  });

  it("stops shots at rocks and terrain in front of an animal", () => {
    const { g, a } = hunt("beetle");
    stand(g, a, 12);
    const heart = g.sys.fauna.heart(a);
    const up = a.pos.clone().normalize();

    const below = a.pos.clone().addScaledVector(up, -2);
    g.sys.combat.fire("lance", below, up.clone(), null, false, 1, null);
    g.sys.combat.update(DT);
    expect(a.hp).toBe(a.hunt.hp);
    g.sys.combat.bolts.length = 0;

    const rock = { pos: heart.clone().addScaledVector(up, 2), r: 0.6 };
    g.place.rocks.push(rock as unknown as (typeof g.place.rocks)[number]);
    shoot(g, a);
    expect(a.hp).toBe(a.hunt.hp);
    g.place.rocks.pop();
  });

  it("gives the nearer enemy a shot that would otherwise hit an animal", () => {
    const { g, a } = hunt("beetle");
    stand(g, a, 12);
    const up = a.pos.clone().normalize();
    const f = g.sys.enemies.spawn("walker", g.sys.fauna.heart(a).addScaledVector(up, 6), null, true);
    const before = f.hull;
    const target = g.sys.enemies.heart(f).clone();
    g.sys.combat.fire("lance", target.clone().addScaledVector(up, 8), up.clone().negate(), null, false, 1, null);
    g.sys.combat.update(DT);
    expect(f.hull).toBeLessThan(before);
    expect(a.hp).toBe(a.hunt.hp);
  });

  it("makes shy animals run from a pilot", () => {
    const { g, a } = hunt("strider");
    stand(g, a, 3);
    const before = a.pos.distanceTo(g.crew.pos);
    for (let i = 0; i < 60; i++) g.sys.fauna.update(DT);
    expect(a.mood).toBe("flee");
    expect(a.pos.distanceTo(g.crew.pos)).toBeGreaterThan(before);
  });

  it("lets aggressive animals hurt a pilot until the pilot kills them or boards the ship", () => {
    const { g, a } = hunt("crawler");
    stand(g, a, 2);
    const health = g.state.pilot.health;
    for (let i = 0; i < 120; i++) g.sys.fauna.update(DT);
    expect(a.mood).toBe("attack");
    expect(g.state.pilot.health).toBeLessThan(health);

    g.crew.mode = "seat";
    const hurt = g.state.pilot.health;
    for (let i = 0; i < 120; i++) g.sys.fauna.update(DT);
    expect(a.mood).toBe("patrol");
    expect(g.state.pilot.health).toBe(hurt);

    g.crew.mode = "foot";
    stand(g, a, 2);
    g.sys.fauna.update(DT);
    shoot(g, a, "lance", false, 100);
    for (let i = 0; i < 120; i++) g.sys.fauna.update(DT);
    expect(a.mood).toBe("dead");
    expect(g.state.pilot.health).toBe(hurt);
  });

  it("keeps animals peaceful at surface stations", () => {
    const { g, a } = hunt("crawler");
    stand(g, a, 2);
    g.place.ports.push({ id: "harrow", pos: g.crew.pos.clone(), core: g.crew.pos.clone(), up: g.up.clone(), toward: g.up.clone(), r: 72, surface: true });
    const health = g.state.pilot.health;
    for (let i = 0; i < 120; i++) g.sys.fauna.update(DT);
    expect(g.state.pilot.health).toBe(health);
    expect(a.mood).not.toBe("attack");
  });

  it("uses provisions to restore health and supplies without wasting them", () => {
    const { g } = hunt("strider");
    g.state.pilot.carried = { food: 2 };
    g.state.ship.cargo = { food: 1 };
    g.state.pilot.health = RULES.suit.health - 5;
    g.state.ship.supplies = g.ship.def.supplies - 0.25;
    g.sys.trade.eat("food", "ship");
    expect(g.state.ship.cargo.food).toBe(1);
    g.sys.trade.eat("food", "suit");
    expect(g.state.pilot.carried.food).toBe(1);
    expect(g.state.pilot.health).toBe(RULES.suit.health);
    expect(g.state.ship.supplies).toBe(g.ship.def.supplies);
    g.sys.trade.eat("food", "suit");
    expect(g.state.pilot.carried.food).toBe(1);
    g.crew.mode = "seat";
    g.state.ship.supplies -= 2;
    g.sys.trade.eat("food", "ship");
    expect(g.state.ship.cargo.food).toBeUndefined();
    expect(g.state.ship.supplies).toBe(g.ship.def.supplies - 1);
  });

  it("clears wildlife away from planets", () => {
    const { g } = hunt("strider");
    g.crew.mode = "seat";
    g.ship.pos.setLength(g.place.planet!.radius + 5000);
    g.sys.fauna.update(DT);
    expect(g.sys.fauna.active).toBe(false);
    g.enter("shards");
    expect(g.sys.fauna.list).toEqual([]);
  });

  it("lets grazing animals pause, then resume, and records a hunt for the guide", () => {
    const { g, a } = hunt("strider");
    stand(g, a, 20);
    a.graze = 0;
    a.timer = 0;
    a.mood = "patrol";
    g.sys.fauna.update(DT);
    expect(a.timer).toBeGreaterThan(0);
    expect(g.sys.fauna.status(a)).toBe("grazing");
    expect(a.speed).toBe(0);
    a.timer = 0;
    g.sys.fauna.update(DT);
    expect(g.sys.fauna.status(a)).toBe(a.hunt.behavior);
    shoot(g, a, "lance", false, 100);
    expect(a.mood).toBe("dead");
    expect(g.state.facts).toContain("hunted");
  });

  it.each(["strider", "beetle"] as const)("keeps %s motion continuous when a graze ends or is interrupted", (kind) => {
    const { g, a } = hunt(kind);
    stand(g, a, 45);
    a.mood = "patrol";
    a.graze = 0;
    a.timer = 0;
    g.sys.fauna.update(DT);
    expect(g.sys.fauna.status(a)).toBe("grazing");
    const prev = a.pos.clone();
    let maxStep = 0;
    for (let i = 0; i < 180; i++) {
      if (i === 40) {
        a.mood = "flee";
        a.timer = 1.2;
      }
      if (i === 90 && a.mood === "patrol") {
        a.graze = 0;
        a.timer = 0;
        g.sys.fauna.update(DT);
        prev.copy(a.pos);
        continue;
      }
      g.sys.fauna.update(DT);
      maxStep = Math.max(maxStep, a.pos.distanceTo(prev));
      prev.copy(a.pos);
    }
    // Patrol and flee steps stay under ~0.2 m/frame at 60 Hz; the old bug jumped several metres.
    expect(maxStep).toBeLessThan(0.35);
  });

  it("shows the hunt tip after stepping outside, before mining", () => {
    const { g } = hunt("strider");
    g.state.facts = ["scanned", "landed", "outside"];
    expect(g.sys.guide.line).toMatch(/pulse|B /);
    expect(g.sys.guide.line).toMatch(/forage|plants|Wildlife|surface/i);
    g.state.facts.push("hunted");
    expect(g.sys.guide.line).toMatch(/ore|cut/i);
  });

  it("leaves a plant alone when the suit is full and warns the pilot", () => {
    const s = newState(1977);
    s.played = 1;
    s.body = "verdance";
    const g = new Game(s);
    g.sys.transit.park();
    const planet = g.place.planet!;
    const grove = g.place.grove!;
    grove.density = 1;
    const site = planet.sites[0]!;
    const origin = ground(g, new Vector3(site.dir.x, site.dir.y, site.dir.z));
    g.ship.pos.copy(origin);
    g.ship.landed = true;
    g.crew.mode = "foot";
    g.crew.tool = "cutter";
    g.state.pilot.carried = { nickel: RULES.suit.carry };
    g.sys.forage.enter();
    const look = { x: origin.x / origin.length(), y: origin.y / origin.length(), z: origin.z / origin.length() };
    let tried = false;
    for (const cell of cellsAround(planet.radius, look, 3)) {
      for (const far of [false, true] as const) {
        for (const growth of grove.cell(cell, far).items) {
          if (!growth.edible) continue;
          const forage = g.place.biome!.scatter[growth.def]!.forage!;
          const pos = new Vector3(growth.dir.x, growth.dir.y, growth.dir.z).multiplyScalar(planet.radius + growth.h);
          const up = pos.clone().normalize();
          const east = new Vector3().crossVectors(up, Math.abs(up.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();
          g.crew.pos.copy(ground(g, pos.clone().addScaledVector(east, 2.2)));
          g.place.up(g.crew.pos, g.up);
          g.crew.facing.copy(east.clone().negate());
          g.crew.pitch = 0;
          {
            const eye = g.eye();
            const to = pos.clone().sub(eye.pos).normalize();
            g.crew.facing.copy(to).addScaledVector(g.up, -to.dot(g.up)).normalize();
            g.crew.pitch = Math.asin(Math.max(-1, Math.min(1, to.dot(g.up))));
          }
          g.controls.fire = true;
          for (let i = 0; i < Math.ceil(forage.gather / DT) + 12; i++) {
            g.sys.forage.update(DT);
            g.sys.mining.update(DT);
          }
          g.controls.fire = false;
          tried = true;
          expect(g.sys.forage.depleted().has(growth.id)).toBe(false);
          expect(g.state.pilot.carried.food).toBeUndefined();
          expect(g.state.pilot.carried.organics).toBeUndefined();
          break;
        }
        if (tried) break;
      }
      if (tried) break;
    }
    expect(tried).toBe(true);
  });

  it("forages edible surface plants into the suit and regrows them", () => {
    const s = newState(1977);
    s.played = 1;
    s.body = "verdance";
    const g = new Game(s);
    g.sys.transit.park();
    const planet = g.place.planet!;
    const grove = g.place.grove!;
    grove.density = 1;
    expect(g.place.biome?.scatter.some((row) => row.forage)).toBe(true);

    const site = planet.sites.find((x) => !g.place.ports.some((p) => {
      const at = new Vector3(x.dir.x, x.dir.y, x.dir.z).multiplyScalar(planet.radius);
      return p.pos.distanceTo(at) < 500;
    })) ?? planet.sites[0]!;
    const origin = ground(g, new Vector3(site.dir.x, site.dir.y, site.dir.z));
    g.ship.pos.copy(origin);
    g.ship.landed = true;
    g.crew.mode = "foot";
    g.crew.tool = "cutter";
    g.state.pilot.carried = {};
    g.sys.forage.enter();

    let growthId = "";
    let regrow = 70;
    let gathered = false;
    const look = { x: origin.x / origin.length(), y: origin.y / origin.length(), z: origin.z / origin.length() };
    for (const cell of cellsAround(planet.radius, look, 3)) {
      for (const far of [false, true] as const) {
        for (const growth of grove.cell(cell, far).items) {
          if (!growth.edible) continue;
          const forage = g.place.biome!.scatter[growth.def]!.forage!;
          const pos = new Vector3(growth.dir.x, growth.dir.y, growth.dir.z).multiplyScalar(planet.radius + growth.h);
          const up = pos.clone().normalize();
          const east = new Vector3().crossVectors(up, Math.abs(up.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();
          g.crew.pos.copy(ground(g, pos.clone().addScaledVector(east, 2.2)));
          g.place.up(g.crew.pos, g.up);
          g.crew.facing.copy(east.clone().negate());
          g.crew.pitch = 0;
          {
            const eye = g.eye();
            const to = pos.clone().sub(eye.pos).normalize();
            g.crew.facing.copy(to).addScaledVector(g.up, -to.dot(g.up)).normalize();
            g.crew.pitch = Math.asin(Math.max(-1, Math.min(1, to.dot(g.up))));
          }
          g.controls.fire = true;
          for (let i = 0; i < Math.ceil(forage.gather / DT) + 8; i++) {
            g.sys.forage.update(DT);
            g.sys.mining.update(DT);
          }
          g.controls.fire = false;
          if (Object.keys(g.state.pilot.carried).length === 0) continue;
          gathered = true;
          growthId = growth.id;
          regrow = forage.regrow;
          expect(g.sys.forage.depleted().has(growth.id)).toBe(true);
          expect(g.state.facts).toContain("hunted");
          break;
        }
        if (gathered) break;
      }
      if (gathered) break;
    }
    expect(gathered).toBe(true);
    for (let t = 0; t < regrow + 0.2; t += DT) g.sys.forage.update(DT);
    expect(g.sys.forage.depleted().has(growthId)).toBe(false);
  });

  it("places every animal's hit spheres on its model", () => {
    const seen = new Set<FaunaKind>();
    for (const biome of Object.values(BIOMES)) {
      for (const def of biome.fauna) {
        if (seen.has(def.kind)) continue;
        seen.add(def.kind);
        const sp = buildFaunaSpecies(def);
        const material = new MeshBasicMaterial();
        const rig = rigFauna(sp, { fauna: material, lens: material } as unknown as Library);
        rig.group.updateMatrixWorld(true);
        const points: Vector3[] = [];
        rig.group.traverse((o) => {
          if (!(o instanceof Mesh) || o.renderOrder === 2) return;
          const pos = o.geometry.attributes.position!;
          for (let i = 0; i < pos.count; i++) points.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
        });
        for (const [x, y, z, r] of HUNTING[def.kind].hits) {
          const c = new Vector3(x, y, z);
          expect(points.some((p) => p.distanceTo(c) < r), `${def.kind} ${x},${y},${z}`).toBe(true);
        }
        rig.dispose();
        material.dispose();
        disposeFaunaSpecies(sp);
      }
    }
    expect([...seen].sort()).toEqual([...KINDS].sort());
  });
});

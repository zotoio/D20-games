import { STARTER, WEAPONS } from "../../content/weapons.ts";
import type { P3 } from "../combat.ts";
import type { Game } from "../game.ts";
import { rollCrate, type Loot } from "../loot.ts";
import type { Crate } from "../props/crate.ts";
import { Pickup } from "../props/pickup.ts";
import { System } from "../system.ts";

const LIFETIME = 180;
const chance = (k: number) => Math.random() < k;
const spread = () => (Math.random() - 0.5) * 1.6;

/** What falls out of crates, machines, bots and animals, until somebody picks it up. */
export class Looting extends System {
  readonly pickups: Pickup[] = [];

  constructor(game: Game) {
    super(game);
    const { bus, inventory } = game;
    bus.on("machineDown", ({ machine: e }) => {
      const { drops } = e.def;
      const { itemDrops, ammoDrops } = game.settings;
      const put = (l: Loot) => this.put(l, { x: e.x + spread(), y: e.y + 0.8, z: e.z + spread() });
      if (chance(drops.shardChance * itemDrops)) put({ kind: "item", id: "shard", n: drops.shards });
      if (chance(0.42 * ammoDrops)) {
        const w = inventory.weapons[Math.floor(Math.random() * inventory.weapons.length)]!;
        put({ kind: "ammo", id: w, n: Math.max(2, Math.round(WEAPONS[w].mag * 0.7)) });
      }
      if (chance(drops.supplyChance * itemDrops)) put({ kind: "item", id: chance(0.6) ? "med" : "cell", n: 1 });
    });
    bus.on("botDown", ({ bot: b }) => {
      if (b.homeTeam !== "corsair" || b.betrayed || !chance(0.6 * game.settings.itemDrops)) return;
      this.put(chance(0.35) ? { kind: "item", id: chance(0.5) ? "med" : "emp", n: 1 } : { kind: "ammo", id: STARTER.weapon, n: 30 }, { x: b.x, y: b.y + 1, z: b.z });
    });
    bus.on("creatureDown", ({ creature: c, by }) => {
      if (!game.isMine(by) || !game.settings.creatureDrops) return;
      const big = c.species.hp > 60;
      const k = game.settings.itemDrops;
      const at = { x: c.x, y: c.y + 0.7, z: c.z };
      if (chance((big ? 0.35 : 0.07) * (c.genome.rare ? 3 : 1) * k)) this.put({ kind: "item", id: "shard", n: 1 }, at);
      else if (big && chance(0.3 * k)) this.put({ kind: "item", id: "med", n: 1 }, at);
    });
  }

  put(loot: Loot, at: P3): void {
    this.pickups.push(new Pickup(loot, at.x, at.y, at.z, this.game.stage));
  }

  open(c: Crate): void {
    const { stage, sys } = this.game;
    c.open(stage);
    this.game.sound("crate", c.site);
    rollCrate(stage.world.seed, c.site).forEach((l, i) => {
      const a = c.site.yaw + i * 1.7;
      this.put(l, { x: c.site.x + Math.cos(a) * 0.4, y: c.site.y + 0.9, z: c.site.z + Math.sin(a) * 0.4 });
    });
    sys.journal.soon();
  }

  override settle(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const q = this.pickups[i]!;
      const got = q.update(dt, this.game.stage, this.game.player);
      if (got) this.game.sys.pack.grant(q.loot);
      if (!got && q.age <= LIFETIME) continue;
      q.dispose();
      this.pickups.splice(i, 1);
    }
  }

  override dispose(): void {
    for (const q of this.pickups) q.dispose();
  }
}

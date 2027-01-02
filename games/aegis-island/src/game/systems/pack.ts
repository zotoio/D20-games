import * as THREE from "three";
import { ITEMS, type ItemId } from "../../content/items.ts";
import { MAX_UPGRADE, WEAPONS, WEAPON_HELP, WEAPON_IDS, upgradeCost, type WeaponId } from "../../content/weapons.ts";
import type { Game } from "../game.ts";
import type { Loot } from "../loot.ts";
import { System } from "../system.ts";

/** What each item does. Returns false, after saying why, when using it would be a waste. */
const USES: Partial<Record<ItemId, (g: Game) => boolean>> = {
  med(g) {
    const p = g.player;
    if (p.hp + p.healing >= 99.5) {
      g.ui.toast("Health is already full");
      return false;
    }
    p.healing = g.settings.medHeal;
    g.sound("med");
    return true;
  },
  cell(g) {
    const p = g.player;
    const v = g.sys.garage.riding;
    if (v && v.hp < v.def.hp) v.hp = Math.min(v.def.hp, v.hp + v.def.hp * 0.6);
    else if (p.shield < p.maxShield) p.shield = p.maxShield;
    else {
      g.ui.toast("Shield is already full");
      return false;
    }
    g.sound("shield");
    return true;
  },
  emp(g) {
    if (g.sys.garage.riding) return false;
    const p = g.player;
    const cam = g.stage.camera;
    const d = cam.getWorldDirection(new THREE.Vector3());
    const m = cam.position;
    g.combat.launch({
      x: m.x + d.x * 0.6, y: m.y + d.y * 0.6 - 0.1, z: m.z + d.z * 0.6,
      vx: d.x * 21 + p.vx * 0.5, vy: d.y * 21 + 3.4, vz: d.z * 21 + p.vz * 0.5,
      gravity: 17, size: 0.14, color: 0x8ff5ee, dmg: 12 * g.settings.playerDamage, splash: 14, by: p, team: p.team, kind: "emp", bounce: true, fuse: 1.7, trail: true,
    });
    g.sound("throw");
    return true;
  },
};

/** What the player carries: gaining it, using it and spending it. */
export class Pack extends System {
  grant(l: Loot): void {
    const { inventory: inv, ui } = this.game;
    this.game.sound("pickup");
    if (l.kind === "weapon") this.weapon(l.id);
    else if (l.kind === "ammo") {
      const a = inv.ammo[l.id];
      const n = Math.min(l.n, WEAPONS[l.id].maxReserve - a.reserve);
      a.reserve += n;
      if (n > 0) ui.toast(`${n} ${WEAPONS[l.id].name.split(" ")[0]} rounds`, "loot");
    } else {
      const { name, max } = ITEMS[l.id];
      const n = Math.min(l.n, max - inv.items[l.id]);
      inv.items[l.id] += n;
      ui.toast(n > 0 ? `${name}${n > 1 ? ` x${n}` : ""}` : `${name}: pack is full`, n > 0 ? "loot" : "warn");
    }
  }

  private weapon(id: WeaponId): void {
    const { weapons } = this.game.inventory;
    if (weapons.includes(id)) {
      this.grant({ kind: "ammo", id, n: WEAPONS[id].mag * 2 });
      return;
    }
    weapons.push(id);
    weapons.sort((a, b) => WEAPON_IDS.indexOf(a) - WEAPON_IDS.indexOf(b));
    this.game.sys.arsenal.weapons.equip(id);
    const help = WEAPON_HELP[id];
    this.game.ui.toast(`${WEAPONS[id].name}. ${help.fire} ${help.reload}`, "loot");
    this.game.story.flags.add(`armed-${id}`);
  }

  /** Tops up every owned weapon to a fair share of what it can hold. */
  restock(): void {
    const { inventory: inv, ui } = this.game;
    for (const w of inv.weapons) inv.ammo[w].reserve = Math.max(inv.ammo[w].reserve, Math.round(WEAPONS[w].maxReserve * 0.6));
    ui.toast("Ammunition topped up", "loot");
    this.game.sound("pickup");
  }

  /** Uses one of an item. Returns whether it did anything. */
  use(id: ItemId): boolean {
    const { player, inventory: inv, ui } = this.game;
    if (!player.alive || inv.items[id] <= 0) {
      if (ITEMS[id].use) ui.toast(`No ${ITEMS[id].name.toLowerCase()}s left`, "warn");
      return false;
    }
    if (!USES[id]?.(this.game)) return false;
    inv.items[id]--;
    return true;
  }

  upgrade(id: WeaponId): boolean {
    const inv = this.game.inventory;
    const level = inv.upgrades[id];
    const cost = upgradeCost(level);
    if (level >= MAX_UPGRADE || inv.items.shard < cost) return false;
    inv.items.shard -= cost;
    inv.upgrades[id]++;
    this.game.sound("shield");
    return true;
  }
}

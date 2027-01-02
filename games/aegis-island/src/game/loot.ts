import { SeededRng } from "@demos/core";
import { CRATES, CRATE_AMMO, CRATE_ITEMS, CRATE_ROUNDS, PLACED_WEAPONS } from "../content/crates.ts";
import type { ItemId } from "../content/items.ts";
import { STARTER, type WeaponId } from "../content/weapons.ts";
import type { CrateSite } from "../world/types.ts";

export type Loot = { kind: "item"; id: ItemId; n: number } | { kind: "ammo"; id: WeaponId; n: number } | { kind: "weapon"; id: WeaponId };

/** Crate contents come from the island seed and crate id, so co-op players find the same things. */
export function rollCrate(seed: number, site: Pick<CrateSite, "id" | "tier">): Loot[] {
  const rng = new SeededRng(seed).fork(site.id);
  const crate = CRATES[site.tier];
  const rounds = (id: WeaponId): Loot => ({ kind: "ammo", id, n: rng.int(...CRATE_ROUNDS[id]) });
  const out: Loot[] = [];
  const placed = PLACED_WEAPONS[site.id];
  if (placed) out.push({ kind: "weapon", id: placed });
  if (crate.weapons.length) out.push({ kind: "weapon", id: rng.pick(crate.weapons) });
  const extra = rng.pick(CRATE_AMMO);
  const starters: readonly WeaponId[] = STARTER.weapons;
  for (const w of starters) out.push(rounds(w));
  if (!starters.includes(extra)) out.push(rounds(extra));
  out.push({ kind: "item", id: rng.pick(CRATE_ITEMS), n: 1 });
  if (crate.shards) out.push({ kind: "item", id: "shard", n: crate.shards });
  if (crate.bonus.length) out.push({ kind: "item", id: rng.pick(crate.bonus), n: 1 });
  return out;
}

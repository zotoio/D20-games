/**
 * A game told in phases of several stages, with a shop between two phases. It is all plain data and pure functions: a
 * game keeps the state wherever it likes, and nothing here can change it behind its back.
 */
export interface Campaign<U extends string> {
  version: 1;
  /** Everything a phase is made of can be drawn from this and its number. */
  seed: number;
  /** Counted from 0. There is no last phase. */
  phase: number;
  /** The stage to play next, from 0. */
  stage: number;
  points: number;
  /** Rarer than points. */
  bonus: number;
  levels: Record<U, number>;
  /** A phase has been won, and the shop before the next one has not been left yet. */
  shop: boolean;
}

export interface Purse {
  points: number;
  bonus: number;
}

/** Something to buy, level by level. */
export interface UpgradeDef {
  /** The price of each level. How many there are is how far it goes. */
  prices: readonly Purse[];
}

export const MOST = 999_999;
const add = (a: number, b: number): number => Math.min(MOST, Math.max(0, Math.floor(a + (Number.isFinite(b) ? b : 0))));

export function begin<U extends string>(seed: number, ids: readonly U[]): Campaign<U> {
  return { version: 1, seed, phase: 0, stage: 0, points: 0, bonus: 0, levels: Object.fromEntries(ids.map((id) => [id, 0])) as Record<U, number>, shop: false };
}

/** Adds what was earned without moving on. */
export const earn = <U extends string>(c: Campaign<U>, got: Purse): Campaign<U> => ({ ...c, points: add(c.points, got.points), bonus: add(c.bonus, got.bonus) });

/** A stage has been won. After the last one of a phase the next phase waits behind the shop. */
export function win<U extends string>(c: Campaign<U>, stages: number, got: Purse): Campaign<U> {
  const paid = earn(c, got);
  if (c.stage + 1 < stages) return { ...paid, stage: c.stage + 1 };
  return { ...paid, phase: c.phase + 1, stage: 0, shop: true };
}

/** What the next level costs, or null when there is none. */
export const priceOf = (def: UpgradeDef, level: number): Purse | null => def.prices[level] ?? null;

export type Offer = "buy" | "full" | "poor";
export function offer<U extends string>(c: Campaign<U>, defs: Readonly<Record<U, UpgradeDef>>, id: NoInfer<U>): Offer {
  const price = priceOf(defs[id], c.levels[id]);
  if (!price) return "full";
  return c.points >= price.points && c.bonus >= price.bonus ? "buy" : "poor";
}

/** Buys one level. Gives back the same state when the shop is shut, there is nothing more to buy or the purse is too light. */
export function buy<U extends string>(c: Campaign<U>, defs: Readonly<Record<U, UpgradeDef>>, id: NoInfer<U>): Campaign<U> {
  if (!c.shop || offer(c, defs, id) !== "buy") return c;
  const price = priceOf(defs[id], c.levels[id])!;
  return { ...c, points: c.points - price.points, bonus: c.bonus - price.bonus, levels: { ...c.levels, [id]: c.levels[id] + 1 } };
}

export const leaveShop = <U extends string>(c: Campaign<U>): Campaign<U> => (c.shop ? { ...c, shop: false } : c);

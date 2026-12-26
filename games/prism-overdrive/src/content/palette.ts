import { mixMunsell, munsell, turnMunsell, type Munsell } from "./munsell.ts";

/** What each colour in a zone is for. */
export const ROLES = ["zenith", "horizon", "sun", "ground", "strata", "contour", "rail", "accent", "flora", "water"] as const;
export type Role = (typeof ROLES)[number];
export type Palette = Readonly<Record<Role, Munsell>>;

export const palette = (notes: Readonly<Record<Role, string>>): Palette => Object.fromEntries(ROLES.map((r) => [r, munsell(notes[r])])) as unknown as Palette;

/** Share of a zone, at its end, spent turning into the next one. */
const BLEND = 0.4;

/** The colours at a point of the lap. Each lap turns the whole wheel by `lapTurn`, which keeps the harmony and changes the key. */
export function paletteAt(zones: readonly Palette[], share: number, lap: number, lapTurn: number): Palette {
  const at = (((share % 1) + 1) % 1) * zones.length;
  const i = Math.floor(at) % zones.length;
  const k = Math.max(0, (at - Math.floor(at) - (1 - BLEND)) / BLEND);
  const t = k * k * (3 - 2 * k);
  // The turn grows over the last blend of a lap, so nothing jumps at the line.
  const turn = lapTurn * (lap + (i === zones.length - 1 ? t : 0));
  const [a, b] = [zones[i]!, zones[(i + 1) % zones.length]!];
  return Object.fromEntries(ROLES.map((r) => [r, turnMunsell(mixMunsell(a[r], b[r], t), turn)])) as unknown as Palette;
}

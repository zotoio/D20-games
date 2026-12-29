import type { Settings, TabId } from "./index.ts";

export interface Preset {
  id: string;
  tab: TabId;
  name: string;
  values: Partial<Settings>;
}

/** Shortcuts that fill in one tab. Anything a preset does not name goes back to its default. */
export const PRESETS: readonly Preset[] = [
  { id: "story", tab: "difficulty", name: "Story", values: { enemyHealth: 0.7, enemyDamage: 0.5, enemyAim: 0.7, enemySight: 0.8, attackers: 1, damageTaken: 0.7, healthRegen: 2, shieldDelay: 3, alertGain: 0.7, pursuit: 0.6, ammoDrops: 1.5, itemDrops: 1.5, hackTries: 5, hackSpeed: 0.75, holdSeconds: 60 } },
  { id: "standard", tab: "difficulty", name: "Standard", values: {} },
  { id: "hard", tab: "difficulty", name: "Hard", values: { enemyHealth: 1.3, enemyDamage: 1.5, enemyAim: 1.3, enemySight: 1.2, enemyHearing: 1.2, attackers: 4, enemyCap: 18, damageTaken: 1.2, alertGain: 1.4, alertDecay: 0.6, pursuit: 1.5, ammoDrops: 0.8, itemDrops: 0.7, hackSpeed: 1.2, garrisonReturn: 12 } },
  { id: "relentless", tab: "difficulty", name: "Relentless", values: { enemyHealth: 1.8, enemyDamage: 2.2, enemySpeed: 1.2, enemyAim: 1.7, enemySight: 1.5, enemyHearing: 1.5, attackers: 6, enemyCap: 20, damageTaken: 1.5, shieldDelay: 8, medHeal: 40, alertGain: 2, alertDecay: 0.3, pursuit: 2.5, ammoDrops: 0.6, itemDrops: 0.4, hackSpeed: 1.5, hackTries: 2, holdSeconds: 120, garrisonReturn: 5 } },
  { id: "calm", tab: "world", name: "Calm", values: { roughness: 0.2, dayLength: 25, wind: 0.6, lightning: 0 } },
  { id: "island", tab: "world", name: "Island", values: {} },
  { id: "stormy", tab: "world", name: "Storm season", values: { roughness: 2, weatherPace: 1.5, wind: 1.5, lightning: 1.8, rainfall: 1.2 } },
  { id: "longnight", tab: "world", name: "Long night", values: { dayLength: 5, nightLength: 25, startHour: 19, nightLight: 0.6, moon: "crescent", haze: 1.4 } },
  { id: "sanctuary", tab: "wildlife", name: "Sanctuary", values: { temper: "tame", wariness: 0.4, creatures: 1.4, foodChain: false } },
  { id: "natural", tab: "wildlife", name: "Natural", values: {} },
  { id: "teeth", tab: "wildlife", name: "Teeth", values: { temper: "savage", creatures: 1.6, creatureDamage: 1.6, creatureHealth: 1.4, creatureSize: 1.2 } },
  { id: "strange", tab: "wildlife", name: "Strange", values: { mutation: 1.6, variants: 12, creatureGlow: 1.8 } },
  { id: "gfx-auto", tab: "graphics", name: "Auto", values: {} },
  { id: "gfx-mobile", tab: "graphics", name: "Mobile", values: { quality: "mobile", shadowDetail: "auto", shadowRange: 0.5, grass: 0.35, particles: 0.45, viewRange: 0.75, groundDetail: 0.7, treeRange: 0.55, bloom: 0, grain: 0, edgeDark: 0.6, fringe: 0 } },
  { id: "gfx-low", tab: "graphics", name: "Low", values: { quality: "low", shadows: false, grass: 0, bloom: 0, particles: 0.45, viewRange: 0.7, groundDetail: 0.7, treeRange: 0.65 } },
  { id: "gfx-medium", tab: "graphics", name: "Medium", values: { quality: "medium", shadowDetail: "1024", shadowRange: 0.8, grass: 0.65, particles: 0.8, viewRange: 0.9 } },
  { id: "gfx-high", tab: "graphics", name: "High", values: { quality: "high" } },
  { id: "gfx-ultra", tab: "graphics", name: "Ultra", values: { quality: "ultra", shadowDetail: "4096", shadowRange: 1.4, groundDetail: 1.5, treeRange: 1.35, particles: 1.35, viewRange: 1.25, bloom: 1.2 } },
];

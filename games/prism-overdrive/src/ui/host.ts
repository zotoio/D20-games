import type { CircuitId } from "../content/circuits.ts";
import type { CraftId } from "../content/crafts.ts";
import type { ComfortId, EffectId } from "../content/effects.ts";
import type { Settings } from "../content/settings.ts";
import type { UpgradeId } from "../content/shop.ts";
import type { Tour } from "../content/tour.ts";
import type { World } from "../world/world.ts";

/** What the menus may ask of the game. */
export interface Host {
  readonly settings: Settings;
  readonly qualityOverride?: import("@demos/quality").QualityOverride;
  readonly world: World;
  readonly best: number | null;
  readonly tour: Tour | null;
  readonly inTour: boolean;
  readonly hand: { on: boolean; busy: boolean; trouble: string | null };
  pickCircuit(id: CircuitId): void;
  pickCraft(id: CraftId): void;
  setSeed(text: string): void;
  setComfort(id: ComfortId): void;
  setQualityOverride?(id: import("@demos/quality").QualityOverride): void;
  setBloodWasm(on: boolean): void;
  setLevel(id: EffectId, value: number): void;
  resetLevels(): void;
  setVolume(v: number): void;
  toggleMute(): void;
  toggleHand(): void;
  /** Starts a race on the road that is showing (or retries the current Tour stage). */
  go(): void;
  /** Starts or continues the multi-phase Tour. */
  startTour(fresh?: boolean): void;
  /** Buys one level of an upgrade in the between-phase shop. */
  buyUpgrade(id: UpgradeId): void;
  /** Opens the between-phase shop when a phase has been won. */
  openShop(): void;
  /** Leaves the shop and enters the next phase. */
  nextPhase(): void;
  resume(): void;
  leave(): void;
  openLab(): void;
  openHelp(): void;
  /** Back to whatever was open before. */
  back(): void;
}

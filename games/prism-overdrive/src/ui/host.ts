import type { ComfortId, EffectId } from "../content/effects.ts";
import type { Settings } from "../content/settings.ts";
import type { CircuitId } from "../content/circuits.ts";
import type { CraftId } from "../content/crafts.ts";
import type { World } from "../world/world.ts";

/** What the menus may ask of the game. */
export interface Host {
  readonly settings: Settings;
  readonly world: World;
  readonly best: number | null;
  readonly hand: { on: boolean; busy: boolean; trouble: string | null };
  pickCircuit(id: CircuitId): void;
  pickCraft(id: CraftId): void;
  setSeed(text: string): void;
  setComfort(id: ComfortId): void;
  setLevel(id: EffectId, value: number): void;
  resetLevels(): void;
  setVolume(v: number): void;
  toggleMute(): void;
  toggleHand(): void;
  /** Starts a race on the road that is showing. */
  go(): void;
  resume(): void;
  leave(): void;
  openLab(): void;
  openHelp(): void;
  /** Back to whatever was open before. */
  back(): void;
}

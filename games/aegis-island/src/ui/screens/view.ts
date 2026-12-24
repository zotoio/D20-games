import type { Action } from "../../content/keys.ts";
import type { Settings } from "../../content/settings/index.ts";
import type { Game } from "../../game/game.ts";
import type { Input } from "../../game/input.ts";

export interface MultiplayerForm {
  name: string;
  room: string;
  seed: number;
  pvp: boolean;
  chaos: boolean;
}

/** What a screen can ask the app to do. */
export interface Actions {
  resume(): void;
  continueSaved(): void;
  newIsland(seed: number, mode: "story" | "skirmish", chaos: boolean): void;
  multiplayer(form: MultiplayerForm): Promise<string | null>;
  exportSave(): void;
  importSave(file: File): Promise<string | null>;
  saveNow(): void;
  quit(): void;
  open(screen: string): void;
  back(): void;
  settings(): Settings;
  change(s: Settings, commit: boolean): void;
  exportSettings(): void;
  importSettings(file: File): Promise<string | null>;
  /** True in a shared room, where difficulty and weather are fixed. */
  inRoom(): boolean;
}

/** An open screen. Everything but the root is optional. */
export interface View {
  root: HTMLElement;
  /** Class for the layer behind it. The world is dimmed unless this says otherwise. */
  backdrop?: "" | "dim" | "solid";
  /** The island keeps running behind it. It always does in a shared room. */
  live?: boolean;
  /** What happens to the HUD: hidden by default, kept, or kept with room for a conversation. */
  hud?: "keep" | "talking";
  /** First refusal on every key except pause. Returns true when it used the key. */
  key?(a: Action): boolean;
  /** Runs once it is on the page and can be measured. */
  opened?(): void;
  /** Runs after each game frame. */
  frame?(dt: number): void;
  resize?(): void;
  /** True once the player can no longer be here, for example after being knocked away. */
  abandoned?(): boolean;
  close?(): void;
}

/** What a screen is built from. */
export interface Context {
  app: Actions;
  /** Null on the title screen. */
  game: Game | null;
  input: Input;
  seed: number;
  /** One line for the title screen to show, or nothing. */
  notice: string;
  /** The painted island, shared by the map and minimap. */
  map: HTMLCanvasElement | null;
  sound(name: string): void;
}
export type RunContext = Context & { game: Game };

/** A screen that can be opened by name. `arg` is whatever follows a colon, as in "log:log-citadel". */
export type ScreenDef = {
  /** Opens it during a run, and closes it again. Screens with a key also switch straight to one another. */
  key?: Action;
} & ({ run?: false; open(c: Context, arg: string): View } | { run: true; open(c: RunContext, arg: string): View });

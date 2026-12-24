import type { KeyMap } from "../keys.ts";
import { ACCESS } from "./access.ts";
import { AUDIO } from "./audio.ts";
import { CONTROLS } from "./controls.ts";
import { DIFFICULTY } from "./difficulty.ts";
import { GRAPHICS } from "./graphics.ts";
import { HUD } from "./hud.ts";
import { WILDLIFE } from "./wildlife.ts";
import { WORLD } from "./world.ts";
import type { AnyDef, Place } from "./kinds.ts";

export { ROOM_TABS, TABS, clock, type TabId } from "./kinds.ts";

/** Every setting in the game. The schema, the defaults and the settings screen are all generated from this table. */
export const DEFS = { ...DIFFICULTY, ...WORLD, ...WILDLIFE, ...GRAPHICS, ...CONTROLS, ...AUDIO, ...HUD, ...ACCESS };

export type SettingId = keyof typeof DEFS;
type ValueOf<D> = D extends { kind: "range" } ? number : D extends { kind: "toggle" } ? boolean : D extends { kind: "choice"; options: readonly (readonly [infer T, string])[] } ? T : never;
export type Settings = { -readonly [K in SettingId]: ValueOf<(typeof DEFS)[K]> } & { keys: KeyMap };
export type SettingDef = AnyDef & Place;

export const SETTING_IDS = Object.keys(DEFS) as SettingId[];
export const defOf = (id: SettingId): SettingDef => DEFS[id] as SettingDef;

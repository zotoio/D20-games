import type { Action } from "../../content/keys.ts";
import { GuideScreen } from "./guide.ts";
import { inventoryScreen } from "./inventory.ts";
import { journalScreen } from "./journal.ts";
import { logScreen } from "./log.ts";
import { mapScreen } from "./map.ts";
import { multiplayerScreen } from "./multiplayer.ts";
import { newIslandScreen } from "./new-island.ts";
import { pauseScreen } from "./pause.ts";
import { SettingsScreen } from "./settings.ts";
import { titleScreen } from "./title.ts";
import { victoryScreen } from "./victory.ts";
import type { ScreenDef } from "./view.ts";

/** Every screen that opens by name. Conversations and hacking are opened by the world instead. */
export const SCREENS: Readonly<Record<string, ScreenDef>> = {
  title: { open: titleScreen },
  new: { open: newIslandScreen },
  multiplayer: { open: multiplayerScreen },
  settings: { open: (c) => new SettingsScreen(c) },
  pause: { run: true, key: "pause", open: pauseScreen },
  inventory: { run: true, key: "inventory", open: inventoryScreen },
  journal: { run: true, open: journalScreen },
  map: { run: true, key: "map", open: mapScreen },
  guide: { run: true, key: "guide", open: (c) => new GuideScreen(c) },
  log: { run: true, open: logScreen },
  victory: { run: true, open: victoryScreen },
};

export const SCREEN_FOR_KEY: ReadonlyMap<Action, string> = new Map(Object.entries(SCREENS).flatMap(([name, d]) => (d.key ? [[d.key, name] as const] : [])));

import { MOSS } from "./people/moss.ts";
import { OKAFOR } from "./people/okafor.ts";
import { ROURKE } from "./people/rourke.ts";
import { SABLE } from "./people/sable.ts";
import { WICK } from "./people/wick.ts";
import type { NpcDef } from "./types.ts";

export { LOGS } from "./logs.ts";
export { RADIO, RELAY_RADIO } from "./radio.ts";
export { CHOICE, ENDINGS, KNOW, LOG_AGAIN, LOG_KNOW, endingOf } from "./knowledge.ts";
export { QUEST_STEPS, currentStep } from "./quests.ts";
export type * from "./types.ts";

/** People by the id their site has in the generated world. */
export const NPCS: Readonly<Record<string, NpcDef>> = { okafor: OKAFOR, rourke: ROURKE, moss: MOSS, wick: WICK, sable: SABLE };

/** Things that happen once, the first time a story flag is set. `reveals` marks landmarks without announcing them. */
export const ON_FLAG: Readonly<Record<string, { reveals: readonly string[]; radio: "briefed" }>> = {
  briefed: { reveals: ["city", "ruins", "cave-sea"], radio: "briefed" },
};

/** Who the player is sent to first, and the flag that conversation sets. */
export const OPENING = { person: "okafor", label: "Okafor", flag: "briefed", title: "Find Commander Okafor", detail: "She is at the table by the fire." } as const;

/** Knowledge and choice flags. Stored in the existing save flag list. */
export const KNOW = {
  orders: "k-orders",
  bunk: "k-bunk",
  cover: "k-cover",
  civic: "k-civic",
  transit: "k-transit",
  skaiter: "k-skaiter",
  minds: "k-minds",
  machine: "k-machine",
  handler: "k-handler",
} as const;

export const CHOICE = {
  told: "c-told",
  hid: "c-hid",
  rourke: "c-rourke",
} as const;

export const ACT1_CHOICES = [CHOICE.told, CHOICE.hid, CHOICE.rourke] as const;

/** Log id to the knowledge flag it grants on first read. */
export const LOG_KNOW: Readonly<Record<string, string>> = {
  "log-landfall": KNOW.orders,
  "log-bunk": KNOW.bunk,
  "log-plaque": KNOW.cover,
  "log-citadel": KNOW.civic,
  "log-transit": KNOW.transit,
  "log-lookout": KNOW.skaiter,
  "log-vault": KNOW.minds,
  "log-ash": KNOW.machine,
};

/** Extra paragraph when a terminal is read again after a related flag. */
export const LOG_AGAIN: Readonly<Record<string, { need: string; line: string }>> = {
  "log-landfall": { need: KNOW.bunk, line: "A later hand has added, in pencil: forty-two tags issued. One bunk still made." },
  "log-bunk": { need: CHOICE.hid, line: "Someone has turned the blank tag face down. The sheet is still warm from the lamp." },
  "log-citadel": { need: KNOW.cover, line: "Under the civic header, a second plate shows through the paint: HELIOS CONTAINMENT." },
  "log-transit": { need: KNOW.civic, line: "The last column is not passengers. It is hours written to crystal." },
  "log-vault": { need: KNOW.minds, line: "The hours are not recordings. One of them is still asking for a name." },
  "log-ash": { need: KNOW.machine, line: "The ticks match a write-cycle, not a tremor. The mountain is counting." },
};

export type EndingId = "silent" | "handler" | "vault" | "chair";

export interface EndingDef {
  id: EndingId;
  title: string;
  body: string;
}

export const ENDINGS: Record<EndingId, EndingDef> = {
  silent: {
    id: "silent",
    title: "AEGIS is silent",
    body: "The rotors stop first. Then the lights, one block at a time. For the first time in six years the loudest thing on the island is the sea.",
  },
  handler: {
    id: "handler",
    title: "The island is quiet",
    body: "Okafor meets you at the fire. She talks about surf, and about staying. She does not mention the bunk ledger, or the name that was never on it.",
  },
  vault: {
    id: "vault",
    title: "The vault opens",
    body: "The crystals go dark from the inside. People walk out of streets that were empty at dusk. Your hands forget their weight. Someone, far off, uses a callsign you almost recognise.",
  },
  chair: {
    id: "chair",
    title: "Occupancy: 1",
    body: "The hold finishes, and the chair is simply there. The civic notice updates itself. Satisfaction remains one hundred percent. The mountain is listening with your mouth.",
  },
};

/** Pick an ending from flags. Later truth beats earlier comfort. */
export function endingOf(flags: ReadonlySet<string>): EndingDef {
  const has = (f: string) => flags.has(f);
  const truth = [KNOW.bunk, KNOW.cover, KNOW.minds, KNOW.machine, KNOW.skaiter].filter(has).length;
  if (has(KNOW.machine) && has(KNOW.minds) && (has(CHOICE.hid) || has(CHOICE.rourke))) return ENDINGS.chair;
  if (has(KNOW.minds) || (has(KNOW.bunk) && has(KNOW.cover))) return ENDINGS.vault;
  if (has(CHOICE.told) && truth < 3) return ENDINGS.handler;
  return ENDINGS.silent;
}

export function choseAct1(flags: ReadonlySet<string>): boolean {
  return ACT1_CHOICES.some((f) => flags.has(f));
}

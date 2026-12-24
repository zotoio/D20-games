import type { SeededRng } from "@demos/core";

const FIRST = ["Patient", "Second", "Quiet", "Borrowed", "Long", "Honest", "Salt", "Iron", "Late", "Northern", "Paper", "Glass"] as const;
const LAST = ["Margin", "Harvest", "Lantern", "Arithmetic", "Widow", "Ledger", "Orchard", "Tide", "Promise", "Kestrel", "Winter", "Compass"] as const;

/** A name for a ship nobody is answering from. */
export const shipName = (rng: SeededRng): string => `${rng.pick(FIRST)} ${rng.pick(LAST)}`;

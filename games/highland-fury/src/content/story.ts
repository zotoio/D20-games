export type Chapter =
  | "farm_groom"
  | "farm_raid"
  | "coastal_path"
  | "beach_contest"
  | "final_wave"
  | "gate_open"
  | "ending";

export interface ChapterCopy {
  readonly banner: string;
  readonly objective: string;
  readonly hint: string;
  readonly isIntro: boolean;
}

export const CHAPTER_COPY: Readonly<Record<Chapter, ChapterCopy>> = {
  farm_groom: {
    banner: "Dawn at the Croft — Seaside Fair Morning",
    objective: "Brush [B / Right-Click] a shaggy Highland cow to part her eye fringe, and feed [E] her hay.",
    hint: "Brushing reveals her eyes, boosts friendliness, and multiplies her family lineage value.",
    isIntro: true,
  },
  farm_raid: {
    banner: "Seagulls & a Rogue Trimmer!",
    objective: "The gulls grabbed the hay and a robotic mower buzzed the fence — follow the herd through the gate!",
    hint: "Head south through the open driftwood gate toward the coastal path.",
    isIntro: true,
  },
  coastal_path: {
    banner: "The Windswept Coastal Path",
    objective: "Dash [Space] down the mossy rocks and grab salt kelp + a golden seed pod on the way to the pasture.",
    hint: "Hold [Shift] to calm down and widen your forage reach.",
    isIntro: true,
  },
  beach_contest: {
    banner: "Coastal Pasture — Golden Bell Contest",
    objective: "Restore 8 meadow patches, brush & feed your herd past rival Fair Value, and fend off mowers!",
    hint: "Close-dodge [Space] or taunt [Q] for Anger -> [F / Click] Highland Rage Charge (drops held seeds!).",
    isIntro: false,
  },
  final_wave: {
    banner: "FINAL WAVE: Mega-Mulcher Assault!",
    objective: "Clear the heavy Mega-Mulcher & Trimmers (Rage Charge [F] or lure Barnacle [Q] into them)!",
    hint: "Keep the Central Pasture alive — the Fair Truck is rolling toward the North Gate.",
    isIntro: false,
  },
  gate_open: {
    banner: "NORTH GATE OPEN — Fair Truck Arrived!",
    objective: "Lead at least 2 Highland cows through the glowing North Gate before high tide!",
    hint: "Walk north by the glowing gate posts — your friendly herd will follow you straight to the Golden Bell.",
    isIntro: false,
  },
  ending: {
    banner: "Golden Bell Claimed!",
    objective: "Your brushed Highland lineage took top honours at the Seaside Fair.",
    hint: "Press [R] to play another seeded coastal morning.",
    isIntro: false,
  },
};

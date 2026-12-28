export type Chapter =
  | "farm_groom"
  | "farm_raid"
  | "coastal_path"
  | "beach_contest"
  | "final_wave"
  | "boss_battle"
  | "endless_wave"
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
    hint: "Swap brushes [1/2/3] to awaken weird lineage mutations and multiply family Fair Value.",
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
    objective: "Restore meadow patches, mutate & brush your herd past rival Fair Value, and fend off weird contraptions!",
    hint: "Brush 3+ cows for [Q / V] Synchronized Herd Moo Shockwave · [F / Click] Highland Rage Charge.",
    isIntro: false,
  },
  final_wave: {
    banner: "FINAL WAVE: Mega-Mulcher Assault!",
    objective: "Clear the heavy Mega-Mulcher & contraptions (Rage Charge [F], Herd Moo Shockwave [Q], or lure Barnacle)!",
    hint: "Keep the Central Pasture alive — the Fair Truck is rolling toward the North Gate.",
    isIntro: false,
  },
  boss_battle: {
    banner: "BOSS: Lord Archibald's Judge-o-Matic Carriage!",
    objective: "Dodge monocle spotlights & red tape ribbons — snap all 6 brass springs with Herd Moo Shockwaves [Q] & Rage Charges [F]!",
    hint: "Braided Show-Bangs cows dazzle Lord Archibald for extra spring damage!",
    isIntro: false,
  },
  endless_wave: {
    banner: "ENDLESS WEIRD MODE — Coastal Anomalies!",
    objective: "Survive escalating Static Wool Fog, Gull Eclipses, Kelp Surges & Turbo Brass Armadas for the Hall of Fame!",
    hint: "Feed Glowing Barnacle Truffles to bloom bonus mutated calves and stack wave multipliers.",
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
    objective: "Your gloriously weird Highland lineage took top honours at the Seaside Fair.",
    hint: "Advance to the next Stage or enter Endless Weird Mode!",
    isIntro: false,
  },
};

import { defineMechanic, type ActiveGuide, type MechanicDef } from "@demos/guidance";
import { FOODS } from "../content/foods.ts";
import { RULES } from "../content/rules.ts";
import { CHAPTER_COPY } from "../content/story.ts";
import { MOWERS } from "../content/threats.ts";
import { BRUSHES, MUTATIONS } from "../content/weird.ts";
import type { HighlandFurySim } from "../game/sim.ts";

export interface HighlandGuidanceCtx {
  readonly sim: HighlandFurySim;
  readonly showLineage: boolean;
  readonly unlockedStageIndex: number;
  readonly movedDistance: number;
  readonly lookedDelta: number;
  readonly calmSeconds: number;
}

export interface WorldHighlightTarget {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly color: number;
}

const isIntroChapter = (ctx: HighlandGuidanceCtx): boolean => CHAPTER_COPY[ctx.sim.chapter].isIntro;

const hasMutation = (ctx: HighlandGuidanceCtx, mutId: string): boolean =>
  ctx.sim.cows.some((c) => c.state !== "lost" && c.mutations.some((m) => m === mutId));

const hasWeirdContraption = (ctx: HighlandGuidanceCtx): boolean =>
  ctx.sim.mowers.some((m) => MOWERS[m.kind].archetype !== "mower");

const hasGlowingTreat = (ctx: HighlandGuidanceCtx): boolean =>
  ctx.sim.foods.some((f) => FOODS[f.kind].glowing);

const brushHasTrait = (
  ctx: HighlandGuidanceCtx,
  favored: string,
): boolean => BRUSHES[ctx.sim.player.activeBrush].favoredMutation === favored;

/**
 * Complete mechanic inventory for Highland Fury across the 5-stage campaign
 * plus Endless Weird Mode. Free of literal content IDs to honor repo rules.
 */
export const HIGHLAND_MECHANICS: readonly MechanicDef<HighlandGuidanceCtx>[] = [
  defineMechanic<HighlandGuidanceCtx>({
    id: "move_look",
    title: "Move & Look",
    verb: "Move",
    category: "move",
    pictogram: "walk",
    stageTag: "Stage 1 · Croft Dawn",
    controls: {
      keyboard: "WASD / Arrows + Mouse",
      touch: "Left Stick + Drag Right",
      gamepad: "LS + RS",
    },
    summary: "Wander the coastal croft and turn your view toward the shaggy Highland herd.",
    steps: [
      {
        id: "step_walk",
        glyph: { keyboard: "WASD", touch: "Left Stick", gamepad: "LS" },
        line: "Take a few steps toward a shaggy cow.",
        highlight: { kind: "world", target: "nearest_cow", color: "#e6c25b" },
        completeWhen: (ctx) => ctx.movedDistance >= 1.4,
      },
      {
        id: "step_look",
        glyph: { keyboard: "Click + Mouse", touch: "Drag Right", gamepad: "RS" },
        line: "Look around to spot forage and your herd.",
        completeWhen: (ctx) => ctx.lookedDelta >= 0.35 || ctx.sim.totalBrushes > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "brush_cow",
    title: "Brush & Calm Cows",
    verb: "Brush",
    category: "interact",
    pictogram: "brush",
    stageTag: "Stage 1 · Croft Dawn",
    controls: {
      keyboard: "B / Right-Click",
      touch: "Tap Cow or BRUSH",
      gamepad: "X / RB",
    },
    summary: "Part each cow's eye fringe to boost Coat Grade, Calm aura, and Seaside Fair Value.",
    steps: [
      {
        id: "step_brush",
        glyph: { keyboard: "B / Right-Click", touch: "Tap Cow or BRUSH", gamepad: "X" },
        line: "Brush a Highland cow to fluff her fringe.",
        highlight: { kind: "world", target: "nearest_unbrushed_cow", color: "#f6c967" },
        completeOnEvent: "brush",
        completeWhen: (ctx) => ctx.sim.totalBrushes >= 1,
      },
    ],
    struggleWhen: (ctx, stats) => stats.idleSeconds >= 10 && ctx.sim.totalBrushes === 0,
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "carry_forage",
    title: "Carry Coastal Forage",
    verb: "Gather",
    category: "interact",
    pictogram: "carry",
    stageTag: "Stage 1 · Croft Dawn",
    controls: {
      keyboard: "Walk over forage",
      touch: "Walk over forage",
      gamepad: "Walk over forage",
    },
    summary: "Scoop up hay, wild clover, or salt kelp on foot (carry up to 3 treats at once).",
    lockedHint: "Unlocks right at Croft Dawn beside the hay piles.",
    unlockedWhen: (ctx) => ctx.sim.totalBrushes >= 1 || ctx.sim.player.carryingFood.length > 0 || !isIntroChapter(ctx),
    steps: [
      {
        id: "step_pickup",
        glyph: { keyboard: "Walk close", touch: "Steer close", gamepad: "LS close" },
        line: "Pick up a hay pile or kelp bundle.",
        highlight: { kind: "world", target: "nearest_food", color: "#9ee37d" },
        completeOnEvent: "pickupFood",
        completeWhen: (ctx) => ctx.sim.player.carryingFood.length > 0 || ctx.sim.totalFeeds > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "feed_cow",
    title: "Feed Your Herd",
    verb: "Feed",
    category: "interact",
    pictogram: "feed",
    stageTag: "Stage 1 · Croft Dawn",
    controls: {
      keyboard: "E (or walk close)",
      touch: "FEED (or walk close)",
      gamepad: "A (or walk close)",
    },
    summary: "Feed gathered hay, clover, or kelp to keep cows thriving and raise their Fair Value.",
    lockedHint: "Pick up forage to learn how to feed a cow.",
    unlockedWhen: (ctx) => ctx.sim.player.carryingFood.length > 0 || ctx.sim.totalFeeds > 0 || !isIntroChapter(ctx),
    steps: [
      {
        id: "step_feed",
        glyph: { keyboard: "E", touch: "FEED", gamepad: "A" },
        line: "Feed a carried treat to a Highland cow.",
        highlight: { kind: "world", target: "nearest_cow", color: "#9ee37d" },
        completeOnEvent: "feed",
        completeWhen: (ctx) => ctx.sim.totalFeeds >= 1,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "glamour_tiers",
    title: "Coastal Shades & Show-Ring Crown",
    verb: "Glamour",
    category: "interact",
    pictogram: "brush",
    stageTag: "Stage 1 · Croft Dawn",
    lockedHint: "Unlocks once a cow reaches Show-Fluffed.",
    controls: {
      keyboard: "Keep brushing",
      touch: "Keep brushing",
      gamepad: "Keep brushing",
    },
    summary: "Brush a cow to Show-Fluffed for coastal shades, then Golden Fleece for a show-ring crown and runway glow.",
    unlockedWhen: (ctx) => ctx.sim.cows.some((c) => c.state !== "lost" && c.groomed >= 0.65),
    steps: [
      {
        id: "step_glamour",
        glyph: { keyboard: "B / Right-Click", touch: "BRUSH", gamepad: "X" },
        line: "Keep brushing until shades or a crown appear.",
        highlight: { kind: "world", target: "nearest_unbrushed_cow", color: "#f0c45a" },
        completeOnEvent: "glamour",
        completeWhen: (ctx) => ctx.sim.cows.some((c) => c.glamourTier === "shades" || c.glamourTier === "crown"),
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "groom_groove",
    title: "Groom Groove Combo",
    verb: "Combo",
    category: "interact",
    pictogram: "brush",
    stageTag: "Stage 1 · Croft Dawn",
    lockedHint: "Unlocks after your first brush.",
    controls: {
      keyboard: "Brush in rhythm",
      touch: "Brush in rhythm",
      gamepad: "Brush in rhythm",
    },
    summary: "Chain brushes before the groove fades to lift the soundtrack and stamp a fluff combo.",
    unlockedWhen: (ctx) => ctx.sim.totalBrushes >= 1,
    steps: [
      {
        id: "step_groove",
        glyph: { keyboard: "B ×2", touch: "BRUSH ×2", gamepad: "X ×2" },
        line: "Brush again while the fluff combo is still glowing.",
        completeWhen: (ctx) => ctx.sim.player.fluffCombo >= 2 || ctx.sim.groomingGrooveTimer > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "fluff_puff",
    title: "Anger Fluff Puff",
    verb: "Puff",
    category: "combat",
    pictogram: "charge",
    stageTag: "Stage 2 · Coastal Pasture",
    lockedHint: "Unlocks when Rage starts to rise.",
    controls: {
      keyboard: "Dodge or take hits",
      touch: "DASH to build Rage",
      gamepad: "Dodge",
    },
    summary: "Anger puffs the herd's wool. Calm down before a Rage Charge if you want to keep held seeds.",
    unlockedWhen: (ctx) => ctx.sim.player.anger >= 18 || ctx.sim.player.puffScale > 1.04,
    steps: [
      {
        id: "step_puff",
        glyph: { keyboard: "Watch the wool", touch: "Watch the wool", gamepad: "Watch the wool" },
        line: "Let Rage puff the wool, then hold Shift to calm it.",
        completeWhen: (ctx) => ctx.sim.player.puffScale >= 1.06 || ctx.calmSeconds >= 0.35,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "weird_brushes",
    title: "3 Weird Brushes",
    verb: "Swap",
    category: "tool",
    pictogram: "swap",
    stageTag: "Stage 1 · Weird Toolbar",
    lockedHint: "Unlocks after your first brush stroke.",
    controls: {
      keyboard: "1 / 2 / 3",
      touch: "1 OAK · 2 AMP · 3 KELP",
      gamepad: "D-Pad ← ↑ →",
    },
    summary:
      "Swap between Oiled-Oak Boar (Braided shine), Amber Static Comb (wool-lightning), and Driftwood Kelp-Whisk (wide sweep + flings kelp buns).",
    unlockedWhen: (ctx) => ctx.sim.totalBrushes >= 1 || !ctx.sim.stageDef.hasFarmIntro,
    triggerWhen: (ctx) => ctx.sim.totalBrushes >= 1 || !ctx.sim.stageDef.hasFarmIntro,
    steps: [
      {
        id: "step_swap",
        glyph: { keyboard: "1 / 2 / 3", touch: "Tap Brush Slot", gamepad: "D-Pad" },
        line: "Swap to Amber Static [2] or Kelp-Whisk [3].",
        highlight: { kind: "hud", target: ".weird-toolbar" },
        completeOnEvent: "brushSwap",
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "dodge_dash",
    title: "Dodge-Dash",
    verb: "Dash",
    category: "move",
    pictogram: "dash",
    stageTag: "Stage 1 · Coastal Path",
    lockedHint: "Unlocks as the mower raid reaches the croft gate.",
    controls: {
      keyboard: "Space",
      touch: "DASH",
      gamepad: "B / LT",
    },
    summary: "Burst past hazards and telegraphs. Close dodges near mowers, rivals, or the boss build Rage!",
    unlockedWhen: (ctx) => ctx.sim.chapter === "farm_raid" || ctx.sim.chapter === "coastal_path" || !isIntroChapter(ctx),
    steps: [
      {
        id: "step_dash",
        glyph: { keyboard: "Space", touch: "DASH", gamepad: "B" },
        line: "Dash down the path or past a danger cone.",
        completeOnEvent: "dodge",
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "calm_focus",
    title: "Calm Focus Aura",
    verb: "Calm",
    category: "move",
    pictogram: "panel",
    stageTag: "Stage 1 · Coastal Path",
    lockedHint: "Unlocks on the coastal path toward the beach pasture.",
    controls: {
      keyboard: "Hold Shift",
      touch: "Auto aura from brushed cows",
      gamepad: "Hold LB",
    },
    summary: "Hold Shift to cool Rage safely (keeps held seeds safe!) and widen your forage & seed pickup reach.",
    unlockedWhen: (ctx) => ctx.sim.chapter === "coastal_path" || !isIntroChapter(ctx),
    steps: [
      {
        id: "step_calm",
        glyph: { keyboard: "Shift", touch: "Brush cows for aura", gamepad: "LB" },
        line: "Hold Shift to calm Rage & widen reach.",
        completeWhen: (ctx) => ctx.calmSeconds >= 0.4 || ctx.sim.activeCalmRadiusBonus >= 0.6,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "plant_seeds",
    title: "Restore Scarred Meadow",
    verb: "Plant",
    category: "interact",
    pictogram: "plant",
    stageTag: "Beach Contest",
    lockedHint: "Unlocks when you reach the Coastal Pasture.",
    controls: {
      keyboard: "Seed Pod → E",
      touch: "Seed Pod → FEED",
      gamepad: "Seed Pod → A",
    },
    summary: "Gather glowing Golden Seed Pods and plant them on scarred peat patches to heal the sanctuary.",
    unlockedWhen: (ctx) => !isIntroChapter(ctx),
    steps: [
      {
        id: "step_seed",
        glyph: { keyboard: "Walk over seed", touch: "Steer over seed", gamepad: "LS" },
        line: "Grab a glowing Golden Seed Pod.",
        highlight: { kind: "world", target: "nearest_seed", color: "#ffe074" },
        completeOnEvent: "pickupSeed",
        completeWhen: (ctx) => ctx.sim.player.carryingSeeds > 0 || ctx.sim.patchesRestored > 0,
      },
      {
        id: "step_plant",
        glyph: { keyboard: "E", touch: "FEED", gamepad: "A" },
        line: "Plant the seed on a scarred turf patch.",
        highlight: { kind: "world", target: "nearest_patch", color: "#7eb55e" },
        completeOnEvent: "plant",
        completeWhen: (ctx) => ctx.sim.patchesRestored > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "rage_charge",
    title: "Highland Rage Charge",
    verb: "Charge",
    category: "combat",
    pictogram: "charge",
    stageTag: "Beach Contest",
    lockedHint: "Unlocks when Rage hits 35% or mowers arrive.",
    controls: {
      keyboard: "F / Left-Click",
      touch: "RAGE",
      gamepad: "RT",
    },
    summary: "Spend 35% Rage to barrel through mowers, mulch crates, drift-buoys, and boss springs (scatters held seeds!).",
    unlockedWhen: (ctx) => ctx.sim.player.anger >= RULES.rageChargeCost || (!isIntroChapter(ctx) && ctx.sim.mowers.length > 0),
    steps: [
      {
        id: "step_charge",
        glyph: { keyboard: "F / Click", touch: "RAGE", gamepad: "RT" },
        line: "Charge into a mower or crate when Rage ≥ 35%.",
        highlight: { kind: "world", target: "nearest_mower", color: "#d95540" },
        completeOnEvent: "rageCharge",
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "lineage_panel",
    title: "Lineage Tree & Pedigree",
    verb: "Inspect",
    category: "ui",
    pictogram: "breed",
    stageTag: "All Stages · G1→G2→G3",
    lockedHint: "Unlocks after brushing your cows twice.",
    controls: {
      keyboard: "L",
      touch: "HERD",
      gamepad: "Y / Menu",
    },
    summary: "Watch brushing & weird mutations cascade down Mairi × Torquil → Bramble & Peatling → Heather (+Bloom calves).",
    unlockedWhen: (ctx) => ctx.sim.totalBrushes >= 2 || !ctx.sim.stageDef.hasFarmIntro || ctx.showLineage,
    steps: [
      {
        id: "step_lineage",
        glyph: { keyboard: "L", touch: "HERD", gamepad: "Y" },
        line: "Toggle the Lineage tree to view pedigree perks.",
        highlight: { kind: "hud", target: ".lineage-panel, .hf-touch-top" },
        completeWhen: (ctx) => ctx.showLineage,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "coastal_treats",
    title: "Weird Coastal Treats",
    verb: "Mutate",
    category: "breed",
    pictogram: "mutation",
    stageTag: "Beach & Tide Zones",
    lockedHint: "Appears when glowing coastal treats wash ashore.",
    controls: {
      keyboard: "Gather glowing treat → E",
      touch: "Gather → FEED",
      gamepad: "Gather → A",
    },
    summary:
      "Kelp Buns roll mutations, Fizzing Heather Berries boost Rage, and Glowing Barnacle Truffles bloom bonus Gen 3+ calves (up to 7 cows!).",
    unlockedWhen: (ctx) => (hasGlowingTreat(ctx) && (!isIntroChapter(ctx) || ctx.sim.totalFeeds >= 1)) || !isIntroChapter(ctx),
    steps: [
      {
        id: "step_treat",
        glyph: { keyboard: "E", touch: "FEED", gamepad: "A" },
        line: "Feed a glowing treat to awaken a mutation or calf.",
        highlight: { kind: "world", target: "nearest_glowing_food", color: "#2fd68e" },
        completeOnEvent: "mutation",
        completeWhen: (ctx) => ctx.sim.mutationsAwakened > 0 || ctx.sim.bloomCalvesSpawned > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "mutation_static",
    title: MUTATIONS.staticPuffball.label,
    verb: "Zap",
    category: "breed",
    pictogram: "shockwave",
    stageTag: "Mutation · 1.24× Value",
    lockedHint: "Awaken with Amber Static Comb [2] or a glowing tide treat.",
    controls: {
      keyboard: "Auto-zap (boost with [2])",
      touch: "Auto-zap (boost with 2 AMP)",
      gamepad: "Auto-zap",
    },
    summary: MUTATIONS.staticPuffball.summary,
    unlockedWhen: (ctx) => hasMutation(ctx, "staticPuffball") || brushHasTrait(ctx, "staticPuffball"),
    steps: [
      {
        id: "step_static",
        glyph: { keyboard: "2 + B", touch: "2 AMP + BRUSH", gamepad: "D-Pad ↑ + X" },
        line: "Supercharge a Static halo to zap trespassing mowers.",
        completeOnEvent: "staticZap",
        completeWhen: (ctx) => ctx.sim.staticZapsFired > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "mutation_kelp",
    title: MUTATIONS.kelpCrown.label,
    verb: "Magnet",
    category: "breed",
    pictogram: "plant",
    stageTag: "Mutation · 1.22× Value",
    lockedHint: "Awaken with Driftwood Kelp-Whisk [3] or a tide treat.",
    controls: {
      keyboard: "Auto sea-mist (boost with [3])",
      touch: "Auto sea-mist (3 KELP)",
      gamepad: "Auto sea-mist",
    },
    summary: MUTATIONS.kelpCrown.summary,
    unlockedWhen: (ctx) => hasMutation(ctx, "kelpCrown") || brushHasTrait(ctx, "kelpCrown"),
    steps: [
      {
        id: "step_kelp",
        glyph: { keyboard: "3 + B", touch: "3 KELP + BRUSH", gamepad: "D-Pad → + X" },
        line: "Let your Kelp-Crowned Mystic magnetize tide buns & slow rivals.",
        completeWhen: (ctx) => hasMutation(ctx, "kelpCrown"),
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "mutation_braided",
    title: MUTATIONS.braidedBangs.label,
    verb: "Dazzle",
    category: "breed",
    pictogram: "star",
    stageTag: "Mutation · 1.5× Value",
    lockedHint: "Awaken by fluffing a cow with Oiled-Oak Boar Brush [1] or tide treats.",
    controls: {
      keyboard: "Passive · Dazzles Boss",
      touch: "Passive · Dazzles Boss",
      gamepad: "Passive · Dazzles Boss",
    },
    summary: MUTATIONS.braidedBangs.summary,
    unlockedWhen: (ctx) => hasMutation(ctx, "braidedBangs"),
    steps: [
      {
        id: "step_braided",
        glyph: { keyboard: "1 + B", touch: "1 OAK + BRUSH", gamepad: "D-Pad ← + X" },
        line: "Braided Show-Bangs boost value 1.5× & dazzle Lord Archibald!",
        completeWhen: (ctx) => ctx.sim.totalBrushes >= 3 && hasMutation(ctx, "braidedBangs"),
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "mutation_cloud",
    title: MUTATIONS.cloudLevitator.label,
    verb: "Hover",
    category: "breed",
    pictogram: "bell",
    stageTag: "Mutation · 1.32× Value",
    lockedHint: "Awaken from glowing coastal treats or Stage 2+ lineage.",
    controls: {
      keyboard: "Passive · Blade Immune",
      touch: "Passive · Blade Immune",
      gamepad: "Passive · Blade Immune",
    },
    summary: MUTATIONS.cloudLevitator.summary,
    unlockedWhen: (ctx) => hasMutation(ctx, "cloudLevitator"),
    steps: [
      {
        id: "step_cloud",
        glyph: { keyboard: "Passive", touch: "Passive", gamepad: "Passive" },
        line: "Hovering cows float serenely above ground blades & spotlights.",
        completeWhen: (ctx) => hasMutation(ctx, "cloudLevitator"),
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "herd_moo_shockwave",
    title: "Herd Moo Shockwave",
    verb: "Chorus",
    category: "combat",
    pictogram: "shockwave",
    stageTag: "3+ Brushed Cows",
    lockedHint: "Brush 3 or more Highland cows to charge the choir.",
    controls: {
      keyboard: "V / Q",
      touch: "MOO Button",
      gamepad: "LB + RB",
    },
    summary: "Unleash a 3-part harmonic bovine choir shockwave that launches mowers, gulls, drift-buoys & snaps boss springs!",
    unlockedWhen: (ctx) => ctx.sim.brushedCowsCount >= RULES.mooShockwaveMinBrushed || !ctx.sim.stageDef.hasFarmIntro,
    steps: [
      {
        id: "step_moo",
        glyph: { keyboard: "V / Q", touch: "MOO", gamepad: "LB + RB" },
        line: "Fire the Synchronized Herd Moo Shockwave!",
        highlight: { kind: "hud", target: ".moo-btn, .hf-touch-moo" },
        completeOnEvent: "mooShockwave",
        completeWhen: (ctx) => ctx.sim.mooShockwavesFired > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "bellow_lure",
    title: "Bellow & Barnacle Lure",
    verb: "Lure",
    category: "combat",
    pictogram: "taunt",
    stageTag: "Beach Contest · Rival Bull",
    lockedHint: "Appears when rival bull Barnacle patrols the pasture.",
    controls: {
      keyboard: "Q near Barnacle",
      touch: "MOO / Dash near Barnacle",
      gamepad: "X near Barnacle",
    },
    summary: "Provoke rival bull Barnacle to charge, then sidestep so he crashes straight into mowers or Lord Archibald!",
    unlockedWhen: (ctx) => !isIntroChapter(ctx) && ctx.sim.rivalBull.state !== "hidden",
    steps: [
      {
        id: "step_bellow",
        glyph: { keyboard: "Q", touch: "Dash sideways", gamepad: "X" },
        line: "Bellow near Barnacle and dodge his charge.",
        highlight: { kind: "world", target: "rival_bull", color: "#d95540" },
        completeOnEvent: "taunt",
        completeWhen: (ctx) => ctx.sim.rivalCrashes > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "rival_farmers",
    title: "Rival Farmers Jed & Mae",
    verb: "Outscore",
    category: "hazard",
    pictogram: "hazard",
    stageTag: "Beach Contest",
    lockedHint: "Appears once the Seaside Fair contest begins.",
    controls: {
      keyboard: "Dodge cones with Space",
      touch: "Dodge with DASH",
      gamepad: "Dodge with B",
    },
    summary: "Rivals snatch coastal forage and telegraph shotgun cones. Dash through warnings to build Rage and outscore their Fair Value.",
    unlockedWhen: (ctx) => !isIntroChapter(ctx) && ctx.sim.rivalFarmers.some((r) => r.state !== "hidden"),
    steps: [
      {
        id: "step_rivals",
        glyph: { keyboard: "Space", touch: "DASH", gamepad: "B" },
        line: "Sidestep aim cones & beat rival Fair Value.",
        completeWhen: (ctx) => ctx.sim.herdFairValue > ctx.sim.rivalScore,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "brass_contraptions",
    title: "Brass & Shear Hazards",
    verb: "Smash",
    category: "hazard",
    pictogram: "hazard",
    stageTag: "Stage 2+ · Coastal Pasture",
    lockedHint: "Appears in Stage 2 (Coastal Pasture) and later.",
    controls: {
      keyboard: "F Rage / V Moo",
      touch: "RAGE / MOO",
      gamepad: "RT / LB+RB",
    },
    summary: "Brass Leaf-Blower Buggies push & tangle wool; Over-Engineered Hedge-Shears hunt your best-groomed bangs!",
    unlockedWhen: (ctx) => hasWeirdContraption(ctx) || ctx.sim.stageDef.enableLeafBlower,
    steps: [
      {
        id: "step_brass",
        glyph: { keyboard: "F / V", touch: "RAGE / MOO", gamepad: "RT" },
        line: "Smash a brass leaf-blower or hedge-shears!",
        highlight: { kind: "world", target: "nearest_weird_mower", color: "#e6a442" },
        completeOnEvent: "mowerBonk",
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "weird_anomalies",
    title: "Weird Tide Anomalies",
    verb: "Adapt",
    category: "hazard",
    pictogram: "shockwave",
    stageTag: "Stage 3+ · Tidal Beach",
    lockedHint: "Unlocks during Tidal Beach weird weather events.",
    controls: {
      keyboard: "Dodge buoys · Grab treats",
      touch: "Dodge buoys · Grab treats",
      gamepad: "Dodge buoys",
    },
    summary: "Survive Bioluminescent Kelp Surges, Static Wool Fog, Gull Eclipses, Turbo Brass Armadas & rolling red drift-buoys.",
    unlockedWhen: (ctx) => ctx.sim.activeAnomaly !== null || ctx.sim.stageDef.enableTideEvents,
    steps: [
      {
        id: "step_anomaly",
        glyph: { keyboard: "Space / V", touch: "DASH / MOO", gamepad: "B / LB+RB" },
        line: "Use Moo Shockwaves to clear buoys & gull waves!",
        highlight: { kind: "hud", target: ".anomaly-pill" },
        completeOnEvent: "mooShockwave",
        completeWhen: (ctx) => ctx.sim.activeAnomaly !== null && ctx.sim.mooShockwavesFired > 0,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "judge_boss",
    title: "Judge-o-Matic Boss",
    verb: "Topple",
    category: "boss",
    pictogram: "boss",
    stageTag: "Stage 4 · Championship",
    lockedHint: "Unlocks at the Golden Bell Championship boss fight.",
    controls: {
      keyboard: "V Moo · F Rage · Braided dazzle",
      touch: "MOO · RAGE",
      gamepad: "LB+RB · RT",
    },
    summary:
      "Dodge monocle spotlights & red tape-measure ribbons. Snap all 6 brass springs with Herd Moo Shockwaves, Rage Charges, or Barnacle lures!",
    unlockedWhen: (ctx) => ctx.sim.judgeBoss.active || ctx.sim.stageDef.hasBoss,
    steps: [
      {
        id: "step_boss_spring",
        glyph: { keyboard: "V / F", touch: "MOO / RAGE", gamepad: "RT" },
        line: "Snap a brass spring on Lord Archibald's carriage!",
        highlight: { kind: "world", target: "judge_boss", color: "#ff7259" },
        completeOnEvent: "bossSpringBreak",
        completeWhen: (ctx) => ctx.sim.judgeBoss.springs < ctx.sim.judgeBoss.maxSprings || ctx.sim.judgeBoss.defeated,
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "golden_bell",
    title: "Golden Bell & Escort",
    verb: "Escort",
    category: "ui",
    pictogram: "bell",
    stageTag: "Victory · North Gate",
    lockedHint: "Opens once meadow & value goals are met or the boss falls.",
    controls: {
      keyboard: "Lead 2+ cows north",
      touch: "Lead 2+ cows north",
      gamepad: "LS north",
    },
    summary: "Walk north to the glowing gate posts and lead at least 2 Highland cows to the Fair Truck to ring the Golden Bell & see scorecards!",
    unlockedWhen: (ctx) => ctx.sim.gateOpen || ctx.sim.chapter === "gate_open" || ctx.sim.chapter === "ending",
    steps: [
      {
        id: "step_gate",
        glyph: { keyboard: "W / North", touch: "Stick North", gamepad: "LS Up" },
        line: "Escort at least 2 cows through the glowing North Gate!",
        highlight: { kind: "world", target: "north_gate", color: "#ffe066" },
        completeOnEvent: "win",
        completeWhen: (ctx) => ctx.sim.over === "win",
      },
    ],
  }),

  defineMechanic<HighlandGuidanceCtx>({
    id: "endless_weird",
    title: "Endless Weird Mode",
    verb: "Survive",
    category: "hazard",
    pictogram: "star",
    stageTag: "Stage 5 · Hall of Fame",
    lockedHint: "Unlocks after clearing Stage 4 or unlocking all stages.",
    controls: {
      keyboard: "Chain waves & mutations",
      touch: "Chain waves & mutations",
      gamepad: "Chain waves & mutations",
    },
    summary: "Endure escalating anomaly waves, stack wave multipliers, bloom extra calves, and immortalize your herd in the Pedigree Hall of Fame!",
    unlockedWhen: (ctx) => ctx.sim.stageDef.isEndless || ctx.unlockedStageIndex >= 4,
    steps: [
      {
        id: "step_endless",
        glyph: { keyboard: "Survive", touch: "Survive", gamepad: "Survive" },
        line: "Reach Wave 2 or awaken a mutation to build your multiplier.",
        completeWhen: (ctx) => ctx.sim.endlessWave >= 2 || ctx.sim.mutationsAwakened > 0,
      },
    ],
  }),
];

export const HIGHLAND_MECHANIC_IDS: readonly string[] = HIGHLAND_MECHANICS.map((m) => m.id);

function parseHexColor(css: string | undefined, fallback: number): number {
  if (!css?.startsWith("#")) return fallback;
  const parsed = Number.parseInt(css.slice(1), 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Resolves the active guide's logical world target to live 3D coordinates for the woolly highlight pulse. */
export function resolveGuidanceWorldTarget(
  guide: ActiveGuide<HighlandGuidanceCtx> | null,
  sim: HighlandFurySim,
): WorldHighlightTarget | null {
  if (!guide) return null;
  const hl = guide.step.highlight;
  if (hl?.kind !== "world" || !hl.target) return null;

  const p = sim.player;
  const color = parseHexColor(hl.color, 0xf2c95c);

  const pickNearest = <T extends { x: number; z: number }>(items: readonly T[]): T | null => {
    let best: T | null = null;
    let bestD2 = Number.POSITIVE_INFINITY;
    for (const item of items) {
      const dx = item.x - p.x;
      const dz = item.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = item;
      }
    }
    return best;
  };

  switch (hl.target) {
    case "nearest_cow": {
      const cow = pickNearest(sim.cows.filter((c) => c.state !== "lost" && c.state !== "departed"));
      return cow ? { x: cow.x, z: cow.z, radius: 1.55, color } : null;
    }
    case "nearest_unbrushed_cow": {
      const live = sim.cows.filter((c) => c.state !== "lost" && c.state !== "departed");
      const target = pickNearest(live.filter((c) => c.groomed < 0.85)) ?? pickNearest(live);
      return target ? { x: target.x, z: target.z, radius: 1.65, color } : null;
    }
    case "nearest_food": {
      const food = pickNearest(sim.foods);
      return food ? { x: food.x, z: food.z, radius: 0.9, color } : null;
    }
    case "nearest_glowing_food": {
      const food = pickNearest(sim.foods.filter((f) => FOODS[f.kind].glowing)) ?? pickNearest(sim.foods);
      return food ? { x: food.x, z: food.z, radius: 1.05, color } : null;
    }
    case "nearest_seed": {
      const seed = pickNearest(sim.seeds);
      return seed ? { x: seed.x, z: seed.z, radius: 0.9, color } : null;
    }
    case "nearest_patch": {
      const patch = pickNearest(sim.patches.filter((pt) => pt.state === "damaged"));
      return patch ? { x: patch.x, z: patch.z, radius: 1.45, color } : null;
    }
    case "nearest_mower": {
      const mower = pickNearest(sim.mowers);
      return mower ? { x: mower.x, z: mower.z, radius: 1.25, color } : null;
    }
    case "nearest_weird_mower": {
      const mower =
        pickNearest(sim.mowers.filter((m) => MOWERS[m.kind].archetype !== "mower")) ?? pickNearest(sim.mowers);
      return mower ? { x: mower.x, z: mower.z, radius: 1.35, color } : null;
    }
    case "rival_bull":
      return sim.rivalBull.state !== "hidden"
        ? { x: sim.rivalBull.x, z: sim.rivalBull.z, radius: 1.65, color }
        : null;
    case "judge_boss":
      return sim.judgeBoss.active && !sim.judgeBoss.defeated
        ? { x: sim.judgeBoss.x, z: sim.judgeBoss.z, radius: 3.1, color }
        : null;
    case "north_gate":
      return { x: RULES.gateX, z: RULES.gateZ, radius: 3.2, color };
    default:
      return null;
  }
}

import { defineMechanic, type MechanicDef } from "@demos/guidance";
import type { FacetfallSim } from "../world/index.ts";

export interface FacetfallGuideCtx {
  readonly sim: FacetfallSim;
  readonly moved: boolean;
  readonly rotatedShard: boolean;
  readonly rotatedCube: boolean;
  readonly crossed: boolean;
  readonly cleared: boolean;
}

export const FACETFALL_MECHANICS: readonly MechanicDef<FacetfallGuideCtx>[] = [
  defineMechanic<FacetfallGuideCtx>({
    id: "drop",
    title: "Move across columns",
    verb: "Move",
    category: "move",
    pictogram: "walk",
    controls: { keyboard: "A / D or Arrows", touch: "Tap ◀ / ▶ or swipe", gamepad: "D-pad" },
    summary: "One tap shifts one column. Follow the guide shafts straight down to the ghost outline.",
    steps: [
      {
        glyph: { keyboard: "A / D", touch: "◀ / ▶", gamepad: "D-pad" },
        line: "Shift the falling block left or right.",
        completeWhen: (ctx) => ctx.moved,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "rotate_shard",
    title: "Rotate the block",
    verb: "Rotate",
    category: "interact",
    pictogram: "look",
    controls: { keyboard: "W / Up / Z", touch: "Tap well or ⟳", gamepad: "A / B" },
    summary: "Turn the 4-cell glass shape so it fits cleanly into an open row gap.",
    steps: [
      {
        glyph: { keyboard: "W / ↑", touch: "⟳", gamepad: "A" },
        line: "Rotate the falling piece.",
        completeWhen: (ctx) => ctx.rotatedShard,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "clear",
    title: "Drop & complete a row",
    verb: "Clear",
    category: "interact",
    summary: "Fill every square across a glowing row to flash and shatter it. Aim for the dashed gap.",
    unlockedWhen: (ctx) => ctx.sim.stats.lines >= 0,
    steps: [
      {
        glyph: { keyboard: "Space", touch: "⤓ Drop", gamepad: "RT" },
        line: "Drop pieces until a full horizontal row clears.",
        completeWhen: (ctx) => ctx.cleared || ctx.sim.stats.lines > 0,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "rotate_cube",
    title: "2nd face: turn & edge-push",
    verb: "Focus",
    category: "move",
    summary: "Tap the live map, swipe outside the well, or press J/L to turn. Push flush pieces across glowing seams (⇤/⇥ or U/O).",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 2,
    triggerWhen: (ctx) => ctx.sim.chapter >= 2,
    steps: [
      {
        glyph: { keyboard: "J / L", touch: "Tap map / swipe edge", gamepad: "LB / RB" },
        line: "Rotate to the second live face.",
        completeWhen: (ctx) => ctx.rotatedCube || ctx.sim.stats.rotates > 0,
      },
      {
        glyph: { keyboard: "U / O", touch: "⇤ / ⇥", gamepad: "X" },
        line: "Push a flush piece across a glowing seam (Ch 3+).",
        completeWhen: (ctx) => ctx.crossed || ctx.sim.stats.edgeCrosses > 0 || ctx.sim.chapter < 3,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "stasis",
    title: "Stasis",
    verb: "Watch",
    category: "hazard",
    summary: "Unfocused faces keep falling at about one-tenth speed. Watch their pressure rings.",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 2,
    steps: [
      {
        glyph: { keyboard: "Net map", touch: "Tap face", gamepad: "View" },
        line: "Glance at the unfolded net and pressure rings.",
        completeWhen: (ctx) => ctx.sim.stats.rotates > 0,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "edge_cross",
    title: "Edge crossing",
    verb: "Push",
    category: "tool",
    summary: "When a piece touches a glowing edge, push it across the seam to the neighbour.",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 3,
    steps: [
      {
        glyph: { keyboard: "U / O", touch: "⇤ / ⇥", gamepad: "X" },
        line: "Push a flush piece across a glowing seam.",
        completeWhen: (ctx) => ctx.crossed || ctx.sim.stats.edgeCrosses > 0,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "affinity",
    title: "Affinity light",
    verb: "Resonate",
    category: "interact",
    summary: "A clear sends light to neighbouring faces: slower fall, a lowered row, or a Beam gift.",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 4,
    steps: [
      {
        glyph: { keyboard: "Clear", touch: "Clear", gamepad: "Clear" },
        line: "Clear a row and watch a neighbour receive light.",
        completeWhen: (ctx) => ctx.sim.stats.affinityGifts + ctx.sim.stats.rescues > 0 || ctx.sim.stats.lines >= 12,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "ring_clear",
    title: "Ring clear",
    verb: "Belt",
    category: "boss",
    summary: "Clear on all four faces of a belt within the ring window.",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 5,
    steps: [
      {
        glyph: { keyboard: "Play the belt", touch: "Play the belt", gamepad: "Play the belt" },
        line: "Chain clears around four neighbouring faces.",
        completeWhen: (ctx) => ctx.sim.stats.ringClears > 0,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "cube_clear",
    title: "Cube clear",
    verb: "Finale",
    category: "boss",
    summary: "Clear on every face so the whole cube locks into a sculpture.",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 6,
    steps: [
      {
        glyph: { keyboard: "All faces", touch: "All faces", gamepad: "All faces" },
        line: "Clear on all six faces inside the finale window.",
        completeWhen: (ctx) => ctx.sim.stats.cubeClears > 0 || ctx.sim.won,
      },
    ],
  }),
];

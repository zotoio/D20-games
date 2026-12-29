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
    title: "Steer a shard",
    verb: "Move",
    category: "move",
    pictogram: "walk",
    controls: { keyboard: "A D / Arrows", touch: "Drag or tap arrows", gamepad: "D-pad" },
    summary: "Slide the falling crystal left or right on the lit face.",
    steps: [
      {
        glyph: { keyboard: "A / D", touch: "Swipe piece", gamepad: "D-pad" },
        line: "Move the shard sideways.",
        completeWhen: (ctx) => ctx.moved,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "rotate_shard",
    title: "Turn a shard",
    verb: "Rotate",
    category: "interact",
    pictogram: "look",
    controls: { keyboard: "W / Z", touch: "Tap rotate", gamepad: "A / B" },
    summary: "Rotate the crystal so it seats into a gap.",
    steps: [
      {
        glyph: { keyboard: "W", touch: "Rotate", gamepad: "A" },
        line: "Rotate the falling shard.",
        completeWhen: (ctx) => ctx.rotatedShard,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "clear",
    title: "Clear a row",
    verb: "Clear",
    category: "interact",
    summary: "Fill every column of a row to shatter it into light.",
    unlockedWhen: (ctx) => ctx.sim.stats.lines >= 0,
    steps: [
      {
        glyph: { keyboard: "Space", touch: "Drop", gamepad: "RT" },
        line: "Lock shards until a row fills.",
        completeWhen: (ctx) => ctx.cleared || ctx.sim.stats.lines > 0,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "rotate_cube",
    title: "Turn the cube",
    verb: "Focus",
    category: "move",
    summary: "Rotate the cube to light a different face. The last face falls into stasis.",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 2,
    triggerWhen: (ctx) => ctx.sim.chapter >= 2,
    steps: [
      {
        glyph: { keyboard: "J / L", touch: "Swipe outside the well", gamepad: "LB / RB" },
        line: "Rotate the cube to another face.",
        completeWhen: (ctx) => ctx.rotatedCube || ctx.sim.stats.rotates > 0,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "stasis",
    title: "Stasis",
    verb: "Watch",
    category: "hazard",
    summary: "Unfocused faces keep falling at about one-tenth speed. Read the pressure rings.",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 2,
    steps: [
      {
        glyph: { keyboard: "Net map", touch: "Net map", gamepad: "View" },
        line: "Glance at the unfolded net and a pressure ring.",
        completeWhen: (ctx) => ctx.sim.stats.rotates > 0,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "edge_cross",
    title: "Edge crossing",
    verb: "Push",
    category: "tool",
    summary: "When a shard sits on an edge, push it onto the neighbouring face.",
    unlockedWhen: (ctx) => ctx.sim.chapter >= 3,
    steps: [
      {
        glyph: { keyboard: "U / O", touch: "Push", gamepad: "X" },
        line: "Push a flush shard across a seam.",
        completeWhen: (ctx) => ctx.crossed || ctx.sim.stats.edgeCrosses > 0,
      },
    ],
  }),
  defineMechanic<FacetfallGuideCtx>({
    id: "affinity",
    title: "Affinity light",
    verb: "Resonate",
    category: "interact",
    summary: "A clear sends light to neighbouring faces: slower fall, a lowered row, or a helpful shard.",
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

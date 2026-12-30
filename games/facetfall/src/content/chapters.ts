export interface ChapterDef {
  readonly id: number;
  readonly title: string;
  readonly faces: number;
  readonly unlocks: readonly string[];
  readonly goalClears: number;
  readonly showHow: string;
}

export const CHAPTERS: readonly ChapterDef[] = [
  {
    id: 1,
    title: "First Light",
    faces: 1,
    unlocks: ["drop", "rotate_shard", "clear"],
    goalClears: 6,
    showHow: "Move, rotate, drop to fill a full row across the lit face.",
  },
  {
    id: 2,
    title: "Turn the Glass",
    faces: 2,
    unlocks: ["rotate_cube", "stasis"],
    goalClears: 8,
    showHow: "Rotate the cube. The face you leave keeps falling, only slower.",
  },
  {
    id: 3,
    title: "Across the Seam",
    faces: 3,
    unlocks: ["edge_cross"],
    goalClears: 10,
    showHow: "Push a shard over an edge to plug a gap on the neighbour.",
  },
  {
    id: 4,
    title: "Kindred Light",
    faces: 4,
    unlocks: ["affinity"],
    goalClears: 12,
    showHow: "A clear sends light to neighbouring faces.",
  },
  {
    id: 5,
    title: "Belt of Four",
    faces: 5,
    unlocks: ["ring_clear"],
    goalClears: 14,
    showHow: "Clear all four faces around a belt to ring the cube.",
  },
  {
    id: 6,
    title: "Whole Cube",
    faces: 6,
    unlocks: ["cube_clear"],
    goalClears: 16,
    showHow: "Bring every face into the finale and lock a cube clear.",
  },
];

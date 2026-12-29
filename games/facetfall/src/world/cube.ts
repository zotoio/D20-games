import { type EdgeId, FACE_IDS, type FaceId, RULES } from "../content/index.ts";

export interface EdgeLink {
  readonly face: FaceId;
  readonly edge: EdgeId;
  readonly reverse: boolean;
}

/**
 * Cube adjacency. Dawn is front, Tide right, Grove back, Ember left, Dusk top, Void bottom.
 * `reverse` flips the along-edge coordinate so seams stay continuous when faces meet.
 */
const LINKS: Record<FaceId, Record<EdgeId, EdgeLink>> = {
  dawn: {
    left: { face: "ember", edge: "right", reverse: false },
    right: { face: "tide", edge: "left", reverse: false },
    top: { face: "dusk", edge: "bottom", reverse: false },
    bottom: { face: "void", edge: "top", reverse: false },
  },
  tide: {
    left: { face: "dawn", edge: "right", reverse: false },
    right: { face: "grove", edge: "left", reverse: false },
    top: { face: "dusk", edge: "right", reverse: true },
    bottom: { face: "void", edge: "right", reverse: false },
  },
  grove: {
    left: { face: "tide", edge: "right", reverse: false },
    right: { face: "ember", edge: "left", reverse: false },
    top: { face: "dusk", edge: "top", reverse: true },
    bottom: { face: "void", edge: "bottom", reverse: true },
  },
  ember: {
    left: { face: "grove", edge: "right", reverse: false },
    right: { face: "dawn", edge: "left", reverse: false },
    top: { face: "dusk", edge: "left", reverse: false },
    bottom: { face: "void", edge: "left", reverse: true },
  },
  dusk: {
    left: { face: "ember", edge: "top", reverse: false },
    right: { face: "tide", edge: "top", reverse: true },
    top: { face: "grove", edge: "top", reverse: true },
    bottom: { face: "dawn", edge: "top", reverse: false },
  },
  void: {
    left: { face: "ember", edge: "bottom", reverse: true },
    right: { face: "tide", edge: "bottom", reverse: false },
    top: { face: "dawn", edge: "bottom", reverse: false },
    bottom: { face: "grove", edge: "bottom", reverse: true },
  },
};

export const BELTS: readonly (readonly FaceId[])[] = [
  ["dawn", "tide", "grove", "ember"],
  ["dusk", "tide", "void", "ember"],
  ["dawn", "dusk", "grove", "void"],
];

export function neighborsOf(face: FaceId): readonly FaceId[] {
  return EDGE_IDS_LIST.map((edge) => LINKS[face][edge].face);
}

const EDGE_IDS_LIST: readonly EdgeId[] = ["left", "right", "top", "bottom"];

export function linkOf(face: FaceId, edge: EdgeId): EdgeLink {
  return LINKS[face][edge];
}

function clamp(v: number, max: number): number {
  return Math.max(0, Math.min(max - 1, v));
}

export function mapAcross(face: FaceId, edge: EdgeId, x: number, y: number): { face: FaceId; x: number; y: number } {
  const link = LINKS[face][edge];
  const cols = RULES.cols;
  const rows = RULES.rows;
  const depth = edge === "left" ? x : edge === "right" ? cols - 1 - x : edge === "top" ? y : rows - 1 - y;
  const along = edge === "left" || edge === "right" ? (link.reverse ? rows - 1 - y : y) : link.reverse ? cols - 1 - x : x;
  if (link.edge === "left") return { face: link.face, x: clamp(depth, cols), y: clamp(along, rows) };
  if (link.edge === "right") return { face: link.face, x: clamp(cols - 1 - depth, cols), y: clamp(along, rows) };
  if (link.edge === "top") return { face: link.face, x: clamp(along, cols), y: clamp(depth, rows) };
  return { face: link.face, x: clamp(along, cols), y: clamp(rows - 1 - depth, rows) };
}

export function oppositeEdge(edge: EdgeId): EdgeId {
  if (edge === "left") return "right";
  if (edge === "right") return "left";
  if (edge === "top") return "bottom";
  return "top";
}

export function faceOrder(): readonly FaceId[] {
  return FACE_IDS;
}

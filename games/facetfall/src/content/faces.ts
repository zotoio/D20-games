import { FACE_IDS, type FaceId } from "./rules.ts";

export interface FaceDef {
  readonly id: FaceId;
  readonly name: string;
  readonly motif: string;
  readonly hue: number;
  readonly hex: string;
  readonly voiceHz: number;
  readonly unlockChapter: number;
}

export const FACES: readonly FaceDef[] = [
  { id: "dawn", name: "Dawn", motif: "sunburst", hue: 42, hex: "#f0b429", voiceHz: 196, unlockChapter: 1 },
  { id: "tide", name: "Tide", motif: "wave", hue: 174, hex: "#3ecfbf", voiceHz: 220, unlockChapter: 2 },
  { id: "ember", name: "Ember", motif: "flame", hue: 12, hex: "#ef7a4a", voiceHz: 262, unlockChapter: 3 },
  { id: "grove", name: "Grove", motif: "leaf", hue: 128, hex: "#7dce6a", voiceHz: 247, unlockChapter: 4 },
  { id: "dusk", name: "Dusk", motif: "moon", hue: 268, hex: "#9b7dff", voiceHz: 294, unlockChapter: 5 },
  { id: "void", name: "Void", motif: "star", hue: 210, hex: "#8fb4d9", voiceHz: 330, unlockChapter: 6 },
];

export const FACE_BY_ID: Readonly<Record<FaceId, FaceDef>> = Object.fromEntries(FACES.map((f) => [f.id, f])) as Record<
  FaceId,
  FaceDef
>;

export function faceIndex(id: FaceId): number {
  return FACE_IDS.indexOf(id);
}

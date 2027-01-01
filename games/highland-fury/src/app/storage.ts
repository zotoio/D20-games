import { z } from "zod";
import { SavedLineageSchema, type SavedCowLineage } from "../content/lineage-save.ts";
import { STAGE_IDS, type StageId } from "../content/weird.ts";

const STORAGE_KEY = "highland-fury.save.v1";

export const HallOfFameEntrySchema = z
  .object({
    stageId: z.string().min(1).max(40),
    stageName: z.string().min(1).max(60),
    fairValue: z.number().int().min(0).max(1_000_000),
    score: z.number().int().min(0).max(1_000_000),
    wave: z.number().int().min(1).max(999).default(1),
    mutations: z.array(z.string().min(1).max(32)).max(8).default([]),
    cowCount: z.number().int().min(1).max(12).default(5),
    date: z.string().min(4).max(32),
  })
  .strict();

export type HallOfFameEntry = z.infer<typeof HallOfFameEntrySchema>;

export const SaveSchema = z
  .object({
    bestFairValue: z.number().int().min(0).max(1_000_000).default(0),
    bestScore: z.number().int().min(0).max(1_000_000).default(0),
    muted: z.boolean().default(false),
    reducedMotion: z.boolean().default(false),
    lookSensitivity: z.number().min(0.4).max(2.4).default(1),
    qualityOverride: z.enum(["auto", "mobile", "low", "medium", "high", "ultra"]).default("auto"),
    bloodWasm: z.boolean().default(false),
    unlockedStageIndex: z.number().int().min(0).max(STAGE_IDS.length - 1).default(0),
    clearedStages: z.array(z.string().min(1).max(40)).max(12).default([]),
    endlessBestWave: z.number().int().min(0).max(999).default(0),
    hallOfFame: z.array(HallOfFameEntrySchema).max(8).default([]),
    lineage: SavedLineageSchema.default([]),
  })
  .strict();

export type SaveData = z.infer<typeof SaveSchema>;

const DEFAULT_SAVE: SaveData = {
  bestFairValue: 0,
  bestScore: 0,
  muted: false,
  reducedMotion: false,
  lookSensitivity: 1,
  qualityOverride: "auto",
  bloodWasm: false,
  unlockedStageIndex: 0,
  clearedStages: [],
  endlessBestWave: 0,
  hallOfFame: [],
  lineage: [],
};

export function loadSave(storage?: Pick<Storage, "getItem">): SaveData {
  try {
    const store = storage ?? globalThis.localStorage;
    const raw = store?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, clearedStages: [], hallOfFame: [], lineage: [] };
    const parsed = SaveSchema.safeParse(JSON.parse(raw));
    return parsed.success
      ? parsed.data
      : { ...DEFAULT_SAVE, clearedStages: [], hallOfFame: [], lineage: [] };
  } catch {
    return { ...DEFAULT_SAVE, clearedStages: [], hallOfFame: [], lineage: [] };
  }
}

export function writeSave(data: Partial<SaveData>, storage?: Pick<Storage, "setItem">): void {
  try {
    const checked = SaveSchema.parse(data);
    const store = storage ?? globalThis.localStorage;
    store?.setItem(STORAGE_KEY, JSON.stringify(checked));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

/** Records a campaign victory or Endless Weird Mode run into the persistent Pedigree Hall of Fame. */
export function recordRunInSave(
  prev: SaveData,
  entry: HallOfFameEntry,
  stageIndex: number,
  won: boolean,
): SaveData {
  const clearedSet = new Set(prev.clearedStages);
  if (won) clearedSet.add(entry.stageId as StageId);
  const nextUnlocked = won
    ? Math.min(STAGE_IDS.length - 1, Math.max(prev.unlockedStageIndex, stageIndex + 1))
    : prev.unlockedStageIndex;

  const merged = [...prev.hallOfFame, entry]
    .sort((a, b) => b.score - a.score || b.fairValue - a.fairValue)
    .slice(0, 6);

  return {
    ...prev,
    bestFairValue: Math.max(prev.bestFairValue, entry.fairValue),
    bestScore: Math.max(prev.bestScore, entry.score),
    unlockedStageIndex: nextUnlocked,
    clearedStages: [...clearedSet],
    endlessBestWave: Math.max(prev.endlessBestWave, entry.wave),
    hallOfFame: merged,
    lineage: prev.lineage,
  };
}

export function persistLineage(prev: SaveData, lineage: readonly SavedCowLineage[]): SaveData {
  return { ...prev, lineage: [...lineage] };
}

import { z } from "zod";
import type { MechanicProgress, StorageLike } from "./types.ts";

export const MechanicProgressSchema = z
  .object({
    unlocked: z.boolean().default(false),
    introduced: z.boolean().default(false),
    mastered: z.boolean().default(false),
    skipped: z.boolean().default(false),
    failures: z.number().int().min(0).max(1_000_000).default(0),
    idleSeconds: z.number().min(0).max(1_000_000).default(0),
    showCount: z.number().int().min(0).max(1_000_000).default(0),
    lastShownAt: z.number().min(0).default(0),
    lastProgressAt: z.number().min(0).default(0),
  })
  .strict();

export const GuidanceStoreSchema = z
  .object({
    version: z.literal(1).default(1),
    gameId: z.string().min(1).max(80),
    textScale: z.enum(["sm", "md", "lg"]).default("md"),
    hintsEnabled: z.boolean().default(true),
    mechanics: z.record(z.string().min(1).max(80), MechanicProgressSchema).default({}),
  })
  .strict();

export type GuidanceStoreData = z.infer<typeof GuidanceStoreSchema>;

export function storageKeyFor(gameId: string): string {
  const safe = gameId.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  return `d20.guidance.${safe}.v1`;
}

export function emptyProgress(): MechanicProgress {
  return {
    unlocked: false,
    introduced: false,
    mastered: false,
    skipped: false,
    failures: 0,
    idleSeconds: 0,
    showCount: 0,
    lastShownAt: 0,
    lastProgressAt: 0,
  };
}

export function emptyStore(gameId: string): GuidanceStoreData {
  return {
    version: 1,
    gameId,
    textScale: "md",
    hintsEnabled: true,
    mechanics: {},
  };
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function loadGuidanceStore(gameId: string, storage?: StorageLike | null): GuidanceStoreData {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return emptyStore(gameId);
  try {
    const raw = store.getItem(storageKeyFor(gameId));
    if (!raw) return emptyStore(gameId);
    const parsed = GuidanceStoreSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.gameId !== gameId) {
      return emptyStore(gameId);
    }
    return {
      ...parsed.data,
      mechanics: { ...parsed.data.mechanics },
    };
  } catch {
    return emptyStore(gameId);
  }
}

export function saveGuidanceStore(data: GuidanceStoreData, storage?: StorageLike | null): boolean {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return false;
  try {
    const checked = GuidanceStoreSchema.parse(data);
    store.setItem(storageKeyFor(checked.gameId), JSON.stringify(checked));
    return true;
  } catch {
    return false;
  }
}

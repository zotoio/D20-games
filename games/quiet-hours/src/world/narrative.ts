import { z } from "zod";
import {
  AUDIO_DEFAULTS,
  EMOTIONAL_STATES,
  type EmotionalState,
  ENDING_IDS,
  type EndingId,
  MECHANIC_IDS,
  MECHANICS,
  type MechanicId,
  type NpcId,
  SCENE_ORDER,
  type SceneStance,
} from "../content/index.ts";
import { SCENE_NARRATIVE } from "../narrative/index.ts";

const EmotionalStateSchema = z.enum(EMOTIONAL_STATES as [EmotionalState, ...EmotionalState[]]);
const MechanicIdSchema = z.enum(MECHANIC_IDS as [MechanicId, ...MechanicId[]]);
const EndingIdSchema = z.enum(ENDING_IDS as [EndingId, ...EndingId[]]);
const StanceSchema = z.enum(["honest", "avoidant", "split", "reconciled"]);

export const NpcMemorySchema = z.strictObject({
  notes: z.array(z.string().max(260)).max(24),
  rewindsWitnessed: z.number().int().min(0).max(99),
  trustDelta: z.number().int().min(-20).max(20),
});

export type NpcMemory = z.infer<typeof NpcMemorySchema>;

export const SceneOutcomeSchema = z.strictObject({
  choiceId: z.string().min(1).max(64),
  stance: StanceSchema,
  emotionAfter: EmotionalStateSchema,
  rewindsUsed: z.number().int().min(0).max(99).default(0),
});

export type SceneOutcome = z.infer<typeof SceneOutcomeSchema>;

export const JournalEntrySchema = z.strictObject({
  sceneId: MechanicIdSchema,
  title: z.string().min(1).max(80),
  line: z.string().min(1).max(280),
  stance: StanceSchema,
});

export type JournalEntry = z.infer<typeof JournalEntrySchema>;

export const NarrativeStateSchema = z.strictObject({
  version: z.literal(1),
  seed: z.number().int().min(1).max(2147483647),
  currentSceneId: MechanicIdSchema,
  emotionalState: EmotionalStateSchema,
  truthsSpoken: z.number().int().min(0).max(100),
  debtsSettled: z.number().int().min(0).max(100),
  halvesReunited: z.boolean(),
  hoursBorrowed: z.number().int().min(0).max(100),
  roomsRemembered: z.array(z.string().min(1).max(64)).max(16),
  npcMemories: z.record(z.string().min(1).max(32), NpcMemorySchema),
  sceneOutcomes: z.record(z.string().min(1).max(64), SceneOutcomeSchema),
  journalEntries: z.array(JournalEntrySchema).max(64),
  unlockedEndings: z.array(EndingIdSchema).max(4),
  activeEnding: EndingIdSchema.nullable(),
  revisitCount: z.number().int().min(0).max(999),
});

export type NarrativeState = z.infer<typeof NarrativeStateSchema>;

export const TextDensitySchema = z.enum(["minimal", "balanced", "full"]);
export type TextDensity = z.infer<typeof TextDensitySchema>;

export const SettingsSchema = z.strictObject({
  muted: z.boolean(),
  masterVolume: z.number().min(0).max(1),
  ambientIntensity: z.number().min(0).max(1).default(AUDIO_DEFAULTS.ambientIntensity),
  graphicsQuality: z.enum(["auto", "mobile", "low", "medium", "high", "ultra", "standard"]).default("ultra"),
  textDensity: TextDensitySchema.default("minimal"),
  dyslexiaFont: z.boolean(),
  highContrastInk: z.boolean(),
  reducedMotion: z.boolean(),
});

export type GameSettings = z.infer<typeof SettingsSchema>;
export type GraphicsQuality = GameSettings["graphicsQuality"];

export function defaultSettings(prefersReducedMotion = false): GameSettings {
  return {
    muted: false,
    masterVolume: AUDIO_DEFAULTS.masterVolume,
    ambientIntensity: AUDIO_DEFAULTS.ambientIntensity,
    graphicsQuality: "ultra",
    textDensity: "minimal",
    dyslexiaFont: false,
    highContrastInk: false,
    reducedMotion: prefersReducedMotion,
  };
}

export function createInitialNarrativeState(seed = 1984): NarrativeState {
  return {
    version: 1,
    seed,
    currentSceneId: SCENE_ORDER[0]!,
    emotionalState: "overbooked",
    truthsSpoken: 0,
    debtsSettled: 0,
    halvesReunited: true,
    hoursBorrowed: 0,
    roomsRemembered: [],
    npcMemories: {
      tomas: { notes: [], rewindsWitnessed: 0, trustDelta: 0 },
      hale: { notes: [], rewindsWitnessed: 0, trustDelta: 0 },
      hector: { notes: [], rewindsWitnessed: 0, trustDelta: 0 },
      nora: { notes: [], rewindsWitnessed: 0, trustDelta: 0 },
      elinor: { notes: [], rewindsWitnessed: 0, trustDelta: 0 },
      calum: { notes: [], rewindsWitnessed: 0, trustDelta: 0 },
    },
    sceneOutcomes: {},
    journalEntries: [],
    unlockedEndings: [],
    activeEnding: null,
    revisitCount: 0,
  };
}

export function safeParseNarrativeState(raw: string | null): NarrativeState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = NarrativeStateSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function safeParseSettings(raw: string | null, prefersReducedMotion = false): GameSettings {
  if (!raw) return defaultSettings(prefersReducedMotion);
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = SettingsSchema.safeParse(parsed);
    return result.success ? result.data : defaultSettings(prefersReducedMotion);
  } catch {
    return defaultSettings(prefersReducedMotion);
  }
}

export function recordNpcRewind(state: NarrativeState, npcId: NpcId, note?: string): NarrativeState {
  const existing = state.npcMemories[npcId] ?? { notes: [], rewindsWitnessed: 0, trustDelta: 0 };
  const nextNotes = note ? [...existing.notes.slice(-11), note] : existing.notes;
  return {
    ...state,
    hoursBorrowed: Math.min(100, state.hoursBorrowed + 1),
    npcMemories: {
      ...state.npcMemories,
      [npcId]: {
        notes: nextNotes,
        rewindsWitnessed: existing.rewindsWitnessed + 1,
        trustDelta: Math.max(-20, existing.trustDelta - 1),
      },
    },
  };
}

export function applySceneChoice(
  state: NarrativeState,
  sceneId: MechanicId,
  choiceId: string,
  rewindsUsed = 0,
): NarrativeState {
  const meta = MECHANICS[sceneId];
  const effect = meta.effects.find((e) => e.id === choiceId) ?? meta.effects[0]!;
  const copy = SCENE_NARRATIVE[sceneId].choices[effect.id];

  const prevOutcome = state.sceneOutcomes[sceneId];
  const prevEffect = prevOutcome ? meta.effects.find((e) => e.id === prevOutcome.choiceId) : undefined;

  // Replace previous outcome deltas cleanly when replaying a chapter so replaying doesn't inflate flags infinitely.
  const truthsBase = state.truthsSpoken - (prevEffect?.truthsDelta ?? 0);
  const debtsBase = state.debtsSettled - (prevEffect?.debtsDelta ?? 0);
  const hoursBase = state.hoursBorrowed - (prevEffect?.hoursBorrowedDelta ?? 0);

  const nextRooms = new Set(state.roomsRemembered);
  if (effect.roomRemembered) nextRooms.add(effect.roomRemembered);

  const nextHalves = effect.halvesReunited !== undefined ? effect.halvesReunited : state.halvesReunited;

  const npcExisting = state.npcMemories[effect.npcId] ?? { notes: [], rewindsWitnessed: 0, trustDelta: 0 };
  const trustShift: number = effect.stance === "honest" || effect.stance === "reconciled" ? 1 : -1;
  const nextNotes =
    copy?.npcNote && !npcExisting.notes.includes(copy.npcNote)
      ? [...npcExisting.notes.slice(-11), copy.npcNote]
      : npcExisting.notes;

  const nextJournal = state.journalEntries.filter((e) => e.sceneId !== sceneId);
  if (copy) {
    nextJournal.push({
      sceneId,
      title: meta.title,
      line: copy.journalLine,
      stance: effect.stance,
    });
  }

  const nextState: NarrativeState = {
    ...state,
    emotionalState: effect.emotionAfter,
    truthsSpoken: Math.max(0, Math.min(100, truthsBase + effect.truthsDelta)),
    debtsSettled: Math.max(0, Math.min(100, debtsBase + effect.debtsDelta)),
    halvesReunited: nextHalves,
    hoursBorrowed: Math.max(0, Math.min(100, hoursBase + effect.hoursBorrowedDelta)),
    roomsRemembered: [...nextRooms],
    npcMemories: {
      ...state.npcMemories,
      [effect.npcId]: {
        notes: nextNotes,
        rewindsWitnessed: npcExisting.rewindsWitnessed,
        trustDelta: Math.max(-20, Math.min(20, npcExisting.trustDelta + trustShift)),
      },
    },
    sceneOutcomes: {
      ...state.sceneOutcomes,
      [sceneId]: {
        choiceId: effect.id,
        stance: effect.stance,
        emotionAfter: effect.emotionAfter,
        rewindsUsed,
      },
    },
    journalEntries: nextJournal,
  };

  if (sceneId === "local_gravity_garden") {
    const ending = resolveEnding(nextState);
    const unlocked = nextState.unlockedEndings.includes(ending)
      ? nextState.unlockedEndings
      : [...nextState.unlockedEndings, ending];
    return {
      ...nextState,
      activeEnding: ending,
      unlockedEndings: unlocked,
    };
  }

  const idx = SCENE_ORDER.indexOf(sceneId);
  const nextScene = idx >= 0 && idx + 1 < SCENE_ORDER.length ? SCENE_ORDER[idx + 1]! : sceneId;
  return {
    ...nextState,
    currentSceneId: nextScene,
  };
}

/**
 * Resolves one of the four genuinely distinct endings from accumulated persistent flags:
 * - borrowed_loop: heavy reliance on borrowed hours / rewinds (>= 4 hours borrowed or >= 3 Nora rewinds)
 * - shared_harbour: high candour (>= 7), balanced accounts (>= 5), reunited halves, <= 2 borrowed hours, >= 2 rooms remembered
 * - honest_morning: grounded honesty (>= 5 truths, reunited halves, <= 3 borrowed hours) without requiring perfection
 * - quiet_fracture: unreunited split shift OR avoidant path (< 5 truths)
 */
export function resolveEnding(state: NarrativeState): EndingId {
  const noraRewinds = state.npcMemories.nora?.rewindsWitnessed ?? 0;
  if (state.hoursBorrowed >= 4 || noraRewinds >= 3) {
    return "borrowed_loop";
  }
  if (
    state.halvesReunited &&
    state.truthsSpoken >= 7 &&
    state.debtsSettled >= 5 &&
    state.hoursBorrowed <= 2 &&
    state.roomsRemembered.length >= 2
  ) {
    return "shared_harbour";
  }
  if (state.halvesReunited && state.truthsSpoken >= 5 && state.hoursBorrowed <= 3) {
    return "honest_morning";
  }
  return "quiet_fracture";
}

export function getNextSceneId(sceneId: MechanicId): MechanicId | null {
  const idx = SCENE_ORDER.indexOf(sceneId);
  if (idx < 0 || idx + 1 >= SCENE_ORDER.length) return null;
  return SCENE_ORDER[idx + 1]!;
}

export function countStances(state: NarrativeState): Record<SceneStance, number> {
  const counts: Record<SceneStance, number> = { honest: 0, avoidant: 0, split: 0, reconciled: 0 };
  for (const outcome of Object.values(state.sceneOutcomes)) {
    counts[outcome.stance] += 1;
  }
  return counts;
}

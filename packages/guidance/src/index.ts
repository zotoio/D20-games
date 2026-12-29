export { type GuidanceCoachOptions, GuidanceCoachView } from "./coach.ts";
export { type HelpCodexOptions, HelpCodex, isCodexToggleKey } from "./codex.ts";
export { deviceLabel, type DeviceProbe, inferInitialDevice, InputDeviceDetector, resolveGlyph } from "./device.ts";
export { GuidanceDirector, type GuidanceDirectorOptions } from "./director.ts";
export { defineMechanic } from "./mechanic.ts";
export { createHelpIcon, createPictogram } from "./pictogram.ts";
export {
  emptyProgress,
  emptyStore,
  type GuidanceStoreData,
  GuidanceStoreSchema,
  loadGuidanceStore,
  MechanicProgressSchema,
  saveGuidanceStore,
  storageKeyFor,
} from "./storage.ts";
export {
  type ActiveGuide,
  type CodexEntry,
  DEFAULT_TEXT_SCALES,
  type GlyphSet,
  type GuidanceChange,
  type GuidanceEvent,
  type GuidancePreferences,
  type HighlightKind,
  type HighlightSpec,
  type InputDevice,
  type MechanicCategory,
  type MechanicDef,
  type MechanicProgress,
  type MechanicStats,
  type MechanicStatus,
  type StepDef,
  type StorageLike,
  type StruggleOffer,
  type TextScaleOption,
} from "./types.ts";

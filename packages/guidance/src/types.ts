export type InputDevice = "keyboard" | "touch" | "gamepad";

export interface GlyphSet {
  readonly keyboard: string;
  readonly touch: string;
  readonly gamepad: string;
  readonly fallback?: string;
}

export type HighlightKind = "world" | "hud" | "none";

export interface HighlightSpec {
  readonly kind: HighlightKind;
  /** CSS selector or logical world-target key interpreted by the host game. */
  readonly target?: string;
  /** Optional accent colour override (CSS string or numeric hex hint). */
  readonly color?: string;
  /** Optional short label for screen readers or subtle world signposts. */
  readonly label?: string;
}

export interface GuidanceEvent {
  readonly type: string;
  readonly payload?: Readonly<Record<string, unknown>>;
}

export interface MechanicStats {
  readonly failures: number;
  readonly idleSeconds: number;
  readonly showCount: number;
  readonly introduced: boolean;
  readonly mastered: boolean;
  readonly skipped: boolean;
}

export interface StepDef<Ctx = unknown> {
  readonly id?: string;
  readonly glyph: GlyphSet | string;
  readonly line: string;
  readonly highlight?: HighlightSpec;
  /** Optional event type shorthand that completes this step immediately. */
  readonly completeOnEvent?: string;
  /** Predicate checked on state updates and events; returning true advances the step. */
  readonly completeWhen?: (ctx: Ctx, event?: GuidanceEvent) => boolean;
}

export type MechanicCategory =
  | "move"
  | "interact"
  | "tool"
  | "combat"
  | "breed"
  | "hazard"
  | "boss"
  | "ui";

export interface MechanicDef<Ctx = unknown> {
  readonly id: string;
  readonly title: string;
  readonly verb: string;
  readonly category?: MechanicCategory;
  readonly summary?: string;
  /** Built-in animated SVG pictogram id (game-agnostic). */
  readonly pictogram?: string;
  /** Primary control glyph summary shown in the Help Codex. */
  readonly controls?: GlyphSet | string;
  readonly stageTag?: string;
  /** Silhouette hint shown in the Help Codex while locked (no spoilers). */
  readonly lockedHint?: string;
  readonly steps: readonly StepDef<Ctx>[];
  /** Returns true when this mechanic becomes unlocked/visible in the Codex. */
  readonly unlockedWhen?: (ctx: Ctx) => boolean;
  /** Returns true when the interactive show-how should first fire (defaults to unlockedWhen). */
  readonly triggerWhen?: (ctx: Ctx, event?: GuidanceEvent) => boolean;
  /** Custom struggle predicate to gently re-offer the show-how. */
  readonly struggleWhen?: (ctx: Ctx, stats: MechanicStats) => boolean;
}

export interface MechanicProgress {
  unlocked: boolean;
  introduced: boolean;
  mastered: boolean;
  skipped: boolean;
  failures: number;
  idleSeconds: number;
  showCount: number;
  lastShownAt: number;
  lastProgressAt: number;
}

export type MechanicStatus =
  | "locked"
  | "unlocked"
  | "active"
  | "introduced"
  | "skipped"
  | "mastered";

export interface ActiveGuide<Ctx = unknown> {
  readonly mechanic: MechanicDef<Ctx>;
  readonly stepIndex: number;
  readonly step: StepDef<Ctx>;
  readonly isReplay: boolean;
}

export interface StruggleOffer<Ctx = unknown> {
  readonly mechanic: MechanicDef<Ctx>;
  readonly reason: "failure" | "idle" | "custom";
}

export interface CodexEntry<Ctx = unknown> {
  readonly mechanic: MechanicDef<Ctx>;
  readonly status: MechanicStatus;
  readonly progress: MechanicProgress;
  readonly controlsLabel: string;
}

export interface TextScaleOption {
  readonly id: "sm" | "md" | "lg";
  readonly label: string;
  readonly scale: number;
}

export interface GuidancePreferences {
  textScale: "sm" | "md" | "lg";
  hintsEnabled: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface GuidanceChange<Ctx = unknown> {
  readonly reason:
    | "register"
    | "unlock"
    | "start"
    | "step"
    | "master"
    | "skip"
    | "replay"
    | "struggle"
    | "dismiss-offer"
    | "prefs"
    | "reset";
  readonly mechanic?: MechanicDef<Ctx>;
  readonly stepIndex?: number;
  readonly isReplay?: boolean;
}

export const DEFAULT_TEXT_SCALES: readonly TextScaleOption[] = [
  { id: "sm", label: "A-", scale: 0.9 },
  { id: "md", label: "A", scale: 1.0 },
  { id: "lg", label: "A+", scale: 1.16 },
];

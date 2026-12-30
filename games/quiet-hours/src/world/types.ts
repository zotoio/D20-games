import type { SeededRng } from "@demos/core";
import type { EmotionalState, MechanicId } from "../content/index.ts";
import type { DialogueLine } from "../narrative/index.ts";
import type { NarrativeState } from "./narrative.ts";

export type FoleyCue =
  | "brush"
  | "brass"
  | "plug"
  | "foghorn"
  | "rain"
  | "rewind"
  | "bloom"
  | "press"
  | "echo"
  | "creak"
  | "water";

export interface SceneInput {
  moveX: number;
  moveY: number;
  pointerX: number;
  pointerY: number;
  pointerDown: boolean;
  clicked: boolean;
  clickX: number;
  clickY: number;
  primaryPressed: boolean;
  secondaryPressed: boolean;
  lanePressed: number; // 0..3 or -1
  digitPressed: number; // 1..4 or 0
  /** Optional stage width/height aspect ratio so circular hit tests match rendered circles. */
  stageAspect?: number;
}

export function emptyInput(): SceneInput {
  return {
    moveX: 0,
    moveY: 0,
    pointerX: 0.5,
    pointerY: 0.5,
    pointerDown: false,
    clicked: false,
    clickX: 0.5,
    clickY: 0.5,
    primaryPressed: false,
    secondaryPressed: false,
    lanePressed: -1,
    digitPressed: 0,
  };
}

export interface SceneActionButton {
  readonly id: string;
  readonly label: string;
  readonly active?: boolean;
  readonly emphasis?: "primary" | "subtle" | "warn";
}

export interface SceneMeter {
  readonly label: string;
  readonly value: number; // 0..1
  readonly display: string;
  readonly tone: "ink" | "accent" | "warn";
}

/** Normalized [0..1] visual primitives drawn by the charcoal + cotton-paper + gouache renderer. */
export type DrawPrimitive =
  | {
      readonly kind: "rect";
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly fill?: "paper" | "wash" | "wash2" | "ink" | "accent" | "danger" | "void";
      readonly alpha?: number;
      readonly stroke?: boolean;
      readonly dashed?: boolean;
      readonly label?: string;
      readonly sublabel?: string;
      readonly active?: boolean;
      readonly fallen?: number;
    }
  | {
      readonly kind: "circle";
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly fill?: "paper" | "wash" | "wash2" | "ink" | "accent" | "danger" | "void";
      readonly alpha?: number;
      readonly stroke?: boolean;
      readonly dashed?: boolean;
      readonly label?: string;
      readonly active?: boolean;
    }
  | {
      readonly kind: "line";
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly tone?: "ink" | "accent" | "wash" | "wash2" | "danger";
      readonly width?: number;
      readonly alpha?: number;
      readonly dashed?: boolean;
      readonly curve?: number;
    }
  | {
      readonly kind: "beam";
      readonly ox: number;
      readonly oy: number;
      readonly angle: number;
      readonly spread: number;
      readonly length: number;
      readonly alpha: number;
      readonly hot?: boolean;
    }
  | {
      readonly kind: "ripple";
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly alpha: number;
      readonly tone?: "ink" | "accent" | "danger";
    }
  | {
      readonly kind: "text";
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly size?: "sm" | "md" | "lg";
      readonly align?: "left" | "center" | "right";
      readonly tone?: "ink" | "muted" | "accent" | "danger";
    }
  | {
      readonly kind: "wash_bloom";
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly tone: "primary" | "secondary" | "danger";
      readonly alpha: number;
    };

export interface OrbitAudioBody {
  readonly kind: "stone" | "rain" | "seed";
  readonly radius: number;
  readonly angle: number;
  readonly spiraling: boolean;
}

export interface SceneAudioHints {
  readonly rewindCount?: number;
  readonly strayVoices?: number;
  readonly voiceScarcity?: number; // 0 = abundant, 1 = scarce
  readonly caveDepth?: number; // 0..1
  readonly crossPatchedCount?: number; // 0..4
  readonly mirrorStolenCount?: number; // 0..3
  readonly orbits?: readonly OrbitAudioBody[];
}

export type InteractionKind = "tap" | "drag" | "trace" | "hold" | "dial";

export interface SceneSnapshot {
  readonly id: MechanicId;
  readonly progress: number; // 0..1
  readonly readyToResolve: boolean;
  readonly suggestedChoiceId: string;
  readonly liveEmotion: EmotionalState;
  readonly statusLine: string;
  readonly meters: readonly SceneMeter[];
  readonly buttons: readonly SceneActionButton[];
  readonly liveDialogue: readonly DialogueLine[];
  readonly primitives: readonly DrawPrimitive[];
  readonly bloomFocus: readonly [number, number];
  /** Primary live interaction target in normalized [0..1] scene coordinates for beckoning cues & guiding filaments. */
  readonly targetHint?: readonly [number, number];
  /** Subtle diegetic cue flavor so visuals communicate tap/drag/trace/hold/dial without walls of text. */
  readonly interactionKind?: InteractionKind;
  /** Optional integer goal progress for crisp diegetic lantern pips (e.g. 2/3). */
  readonly goalCurrent?: number;
  readonly goalTarget?: number;
  /** IDs of goal pieces already completed. Free-order stages must use this, not the count. */
  readonly completedGoalIds?: readonly number[];
  /** Optional chapter protagonist focal position [0..1] when driven directly by the scene. */
  readonly playerPos?: readonly [number, number];
  /** True once the core tactile interaction has reached a satisfying completion beat. */
  readonly chapterComplete?: boolean;
  readonly rainOverride?: number;
  readonly mirrorSplit?: number;
  readonly audioHints?: SceneAudioHints;
}

export interface SceneSim {
  readonly id: MechanicId;
  step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void): void;
  invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void): void;
  snapshot(): SceneSnapshot;
  /** Deterministic headless action used by bots/tests to explore a branch cleanly. */
  driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void): void;
}

export type MechanicFactory = (rng: SeededRng, state: NarrativeState) => SceneSim;

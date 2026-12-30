import { clamp } from "@demos/core";
import type { SeededRng } from "@demos/core";
import { MECHANICS, type MechanicId } from "../../content/index.ts";
import { SCENE_NARRATIVE } from "../../narrative/index.ts";
import type { NarrativeState } from "../narrative.ts";
import type {
  DrawPrimitive,
  FoleyCue,
  InteractionKind,
  SceneInput,
  SceneSim,
  SceneSnapshot,
} from "../types.ts";

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function hit(input: SceneInput, x: number, y: number, r: number): boolean {
  if (!input.clicked) return false;
  return dist(input.clickX, input.clickY, x, y) <= r;
}

function movePlayer(pos: [number, number], input: SceneInput, dt: number, speed = 0.42): void {
  pos[0] = clamp(pos[0] + input.moveX * speed * dt, 0.08, 0.92);
  pos[1] = clamp(pos[1] + input.moveY * speed * dt, 0.12, 0.9);
}

function baseSnap(
  id: MechanicId,
  progress: number,
  complete: boolean,
  statusLine: string,
  primitives: DrawPrimitive[],
  extra: Partial<SceneSnapshot> = {},
): SceneSnapshot {
  const narrative = SCENE_NARRATIVE[id];
  return {
    id,
    progress,
    readyToResolve: complete,
    suggestedChoiceId: "continue",
    liveEmotion: MECHANICS[id].emotion,
    statusLine,
    meters: [
      {
        label: "Night",
        value: progress,
        display: complete ? "settled" : `${Math.round(progress * 100)}%`,
        tone: complete ? "accent" : "ink",
      },
    ],
    buttons: extra.buttons ?? [],
    liveDialogue: narrative.dialogue,
    primitives,
    bloomFocus: extra.bloomFocus ?? [0.5, 0.42],
    targetHint: extra.targetHint,
    interactionKind: extra.interactionKind,
    goalCurrent: extra.goalCurrent,
    goalTarget: extra.goalTarget,
    completedGoalIds: extra.completedGoalIds,
    playerPos: extra.playerPos,
    chapterComplete: complete,
    rainOverride: extra.rainOverride,
    audioHints: extra.audioHints,
  };
}

export function createUnquietBed(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const player: [number, number] = [0.5, 0.78];
  const windowPos: [number, number] = [0.5, 0.28];
  let arrived = false;
  let breaths = 0;
  let hold = 0;
  let holding = false;
  const need = 3;

  const complete = () => arrived && breaths >= need;

  return {
    id: "unquiet_bed",
    step(dt, input, emitFoley) {
      movePlayer(player, input, dt);
      if (!arrived && (dist(player[0], player[1], windowPos[0], windowPos[1]) < 0.16 || hit(input, windowPos[0], windowPos[1], 0.16))) {
        arrived = true;
        player[0] = windowPos[0];
        player[1] = 0.4;
        emitFoley("creak");
      }
      const wantHold = arrived && (input.pointerDown || input.primaryPressed);
      if (wantHold) {
        holding = true;
        hold += dt;
      } else if (holding) {
        holding = false;
        if (hold >= 0.55 && breaths < need) {
          breaths += 1;
          emitFoley("water");
        }
        hold = 0;
      }
    },
    invokeAction(actionId, emitFoley) {
      if (actionId === "arrive_window") {
        arrived = true;
        player[0] = windowPos[0];
        player[1] = 0.4;
        emitFoley("creak");
      }
      if (actionId === "breathe" && arrived && breaths < need) {
        breaths += 1;
        emitFoley("water");
      }
    },
    snapshot() {
      const progress = arrived ? 0.28 + (breaths / need) * 0.72 : 0.08;
      const prims: DrawPrimitive[] = [
        { kind: "rect", x: 0.18, y: 0.62, w: 0.64, h: 0.22, fill: "wash", stroke: true, label: "bed" },
        {
          kind: "rect",
          x: 0.34,
          y: 0.12,
          w: 0.32,
          h: 0.28,
          fill: arrived ? "accent" : "paper",
          stroke: true,
          active: !arrived,
          label: "window",
        },
        { kind: "circle", x: player[0], y: player[1], r: 0.035, fill: "ink", label: "you" },
        {
          kind: "circle",
          x: windowPos[0],
          y: windowPos[1],
          r: 0.07 + (holding ? hold * 0.04 : 0),
          fill: "accent",
          alpha: arrived ? 0.55 : 0.25,
          stroke: true,
          dashed: !arrived,
        },
      ];
      return baseSnap("unquiet_bed", progress, complete(), complete() ? "The room can settle." : arrived ? "Breathe at the window." : "Follow the breeze to the window.", prims, {
        targetHint: arrived ? windowPos : windowPos,
        interactionKind: arrived ? "hold" : "tap",
        goalCurrent: breaths,
        goalTarget: need,
        playerPos: player,
        bloomFocus: windowPos,
        buttons: arrived
          ? [{ id: "breathe", label: "Breathe", emphasis: "primary" }]
          : [{ id: "arrive_window", label: "Go to the window", emphasis: "primary" }],
      });
    },
    driveForStance(_stance, emitFoley) {
      this.invokeAction("arrive_window", emitFoley);
      for (let i = 0; i < need; i++) this.invokeAction("breathe", emitFoley);
    },
  };
}

const TABLE_ITEMS: readonly { x: number; y: number }[] = [
  { x: 0.32, y: 0.52 },
  { x: 0.46, y: 0.58 },
  { x: 0.58, y: 0.5 },
  { x: 0.7, y: 0.56 },
];
const SHELF = { x: 0.82, y: 0.34 };

export function createCrowdedTable(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const player: [number, number] = [0.5, 0.8];
  const placed = [false, false, false, false];
  let held = -1;

  const count = () => placed.filter(Boolean).length;
  const complete = () => count() >= 4;

  const placeHeld = (emitFoley: (cue: FoleyCue) => void) => {
    if (held < 0) return;
    placed[held] = true;
    held = -1;
    emitFoley("press");
  };

  return {
    id: "crowded_table",
    step(dt, input, emitFoley) {
      movePlayer(player, input, dt);
      if (input.clicked) {
        if (held >= 0 && dist(input.clickX, input.clickY, SHELF.x, SHELF.y) < 0.14) {
          placeHeld(emitFoley);
          return;
        }
        for (let i = 0; i < TABLE_ITEMS.length; i++) {
          const item = TABLE_ITEMS[i]!;
          if (!placed[i] && dist(input.clickX, input.clickY, item.x, item.y) < 0.09) {
            held = i;
            emitFoley("brush");
            break;
          }
        }
      }
    },
    invokeAction(actionId, emitFoley) {
      const m = /^place_(\d)$/.exec(actionId);
      if (m) {
        const i = Number(m[1]);
        if (i >= 0 && i < 4 && !placed[i]) {
          placed[i] = true;
          emitFoley("press");
        }
      }
      if (actionId === "place_next") {
        const i = placed.findIndex((p) => !p);
        if (i >= 0) {
          placed[i] = true;
          emitFoley("press");
        }
      }
    },
    snapshot() {
      const n = count();
      const next = placed.findIndex((p) => !p);
      const hint = next >= 0 ? ([TABLE_ITEMS[next]!.x, TABLE_ITEMS[next]!.y] as const) : ([SHELF.x, SHELF.y] as const);
      const prims: DrawPrimitive[] = [
        { kind: "rect", x: 0.22, y: 0.42, w: 0.56, h: 0.28, fill: n >= 4 ? "accent" : "wash", stroke: true, label: "table" },
        { kind: "rect", x: 0.74, y: 0.22, w: 0.16, h: 0.22, fill: "paper", stroke: true, active: held >= 0, label: "shelf" },
        ...TABLE_ITEMS.map((item, i) => ({
          kind: "circle" as const,
          x: placed[i] ? SHELF.x : item.x,
          y: placed[i] ? SHELF.y + i * 0.03 : item.y,
          r: 0.035,
          fill: placed[i] ? ("accent" as const) : ("ink" as const),
          active: !placed[i],
          label: `piece ${i + 1}`,
        })),
        { kind: "circle", x: player[0], y: player[1], r: 0.03, fill: "ink" },
      ];
      return baseSnap("crowded_table", n / 4, complete(), complete() ? "The rest can wait." : "Set down what can wait.", prims, {
        targetHint: hint,
        interactionKind: "tap",
        goalCurrent: n,
        goalTarget: 4,
        completedGoalIds: placed.flatMap((done, i) => (done ? [i] : [])),
        playerPos: player,
        bloomFocus: [0.5, 0.5],
        buttons: [{ id: "place_next", label: "Set down", emphasis: "primary" }],
      });
    },
    driveForStance(_stance, emitFoley) {
      for (let i = 0; i < 4; i++) this.invokeAction(`place_${i}`, emitFoley);
    },
  };
}

const HALL_WINDOWS: readonly { x: number; y: number }[] = [
  { x: 0.24, y: 0.34 },
  { x: 0.5, y: 0.3 },
  { x: 0.76, y: 0.34 },
];

export function createDarkHall(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const player: [number, number] = [0.5, 0.82];
  const lit = [false, false, false];

  const count = () => lit.filter(Boolean).length;
  const complete = () => count() >= 3;

  return {
    id: "dark_hall",
    step(dt, input, emitFoley) {
      movePlayer(player, input, dt);
      if (!input.clicked) return;
      for (let i = 0; i < HALL_WINDOWS.length; i++) {
        const w = HALL_WINDOWS[i]!;
        if (!lit[i] && dist(input.clickX, input.clickY, w.x, w.y) < 0.1) {
          lit[i] = true;
          emitFoley("brass");
          break;
        }
      }
    },
    invokeAction(actionId, emitFoley) {
      const m = /^light_(\d)$/.exec(actionId);
      if (m) {
        const i = Number(m[1]);
        if (i >= 0 && i < 3 && !lit[i]) {
          lit[i] = true;
          emitFoley("brass");
        }
      }
      if (actionId === "light_next") {
        const i = lit.findIndex((v) => !v);
        if (i >= 0) {
          lit[i] = true;
          emitFoley("brass");
        }
      }
    },
    snapshot() {
      const n = count();
      const next = lit.findIndex((v) => !v);
      const hint = next >= 0 ? HALL_WINDOWS[next]! : HALL_WINDOWS[2]!;
      const prims: DrawPrimitive[] = [
        { kind: "rect", x: 0.08, y: 0.18, w: 0.84, h: 0.7, fill: "void", stroke: true },
        ...HALL_WINDOWS.map((w, i) => ({
          kind: "rect" as const,
          x: w.x - 0.08,
          y: w.y - 0.1,
          w: 0.16,
          h: 0.22,
          fill: lit[i] ? ("accent" as const) : ("paper" as const),
          stroke: true,
          active: !lit[i],
          label: lit[i] ? "lit" : "dark",
        })),
        { kind: "circle", x: player[0], y: player[1], r: 0.03, fill: "ink" },
      ];
      return baseSnap("dark_hall", n / 3, complete(), complete() ? "A little light answers." : "Light a window for someone awake.", prims, {
        targetHint: [hint.x, hint.y],
        interactionKind: "tap",
        goalCurrent: n,
        goalTarget: 3,
        completedGoalIds: lit.flatMap((done, i) => (done ? [i] : [])),
        playerPos: player,
        bloomFocus: [hint.x, hint.y],
        buttons: [{ id: "light_next", label: "Light window", emphasis: "primary" }],
      });
    },
    driveForStance(_stance, emitFoley) {
      for (let i = 0; i < 3; i++) this.invokeAction(`light_${i}`, emitFoley);
    },
  };
}

export function createStormPane(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const player: [number, number] = [0.5, 0.72];
  const pane: [number, number] = [0.5, 0.32];
  let breaths = 0;
  let hold = 0;
  let holding = false;
  const need = 4;

  const complete = () => breaths >= need;

  return {
    id: "storm_pane",
    step(dt, input, emitFoley) {
      movePlayer(player, input, dt, 0.36);
      const near = dist(player[0], player[1], pane[0], 0.46) < 0.22 || dist(input.pointerX, input.pointerY, pane[0], pane[1]) < 0.2;
      const wantHold = near && (input.pointerDown || input.primaryPressed);
      if (wantHold) {
        holding = true;
        hold += dt;
      } else if (holding) {
        holding = false;
        if (hold >= 0.6 && breaths < need) {
          breaths += 1;
          emitFoley("rain");
        }
        hold = 0;
      }
    },
    invokeAction(actionId, emitFoley) {
      if (actionId === "breathe" && breaths < need) {
        breaths += 1;
        emitFoley("rain");
      }
    },
    snapshot() {
      const rain = 1 - breaths / need;
      const prims: DrawPrimitive[] = [
        { kind: "rect", x: 0.22, y: 0.12, w: 0.56, h: 0.42, fill: complete() ? "accent" : "wash", stroke: true, label: "pane" },
        {
          kind: "circle",
          x: pane[0],
          y: pane[1],
          r: 0.08 + (holding ? hold * 0.03 : 0),
          fill: "accent",
          alpha: 0.5,
          stroke: true,
        },
        { kind: "circle", x: player[0], y: player[1], r: 0.03, fill: "ink" },
      ];
      for (let i = 0; i < 8; i++) {
        prims.push({
          kind: "line",
          x1: 0.26 + i * 0.06,
          y1: 0.14,
          x2: 0.24 + i * 0.06,
          y2: 0.5,
          tone: "wash2",
          alpha: 0.25 + rain * 0.6,
        });
      }
      return baseSnap("storm_pane", breaths / need, complete(), complete() ? "The rain can pass." : "Breathe, and let the rain ease.", prims, {
        targetHint: pane,
        interactionKind: "hold",
        goalCurrent: breaths,
        goalTarget: need,
        playerPos: player,
        bloomFocus: pane,
        rainOverride: rain,
        buttons: [{ id: "breathe", label: "Breathe", emphasis: "primary" }],
      });
    },
    driveForStance(_stance, emitFoley) {
      for (let i = 0; i < need; i++) this.invokeAction("breathe", emitFoley);
    },
  };
}

export function createOpenDoor(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const player: [number, number] = [0.5, 0.78];
  const door: [number, number] = [0.5, 0.3];
  let outside = false;

  return {
    id: "open_door",
    step(dt, input, emitFoley) {
      movePlayer(player, input, dt);
      if (!outside && (dist(player[0], player[1], door[0], door[1]) < 0.14 || hit(input, door[0], door[1], 0.16) || input.moveY < -0.2 && player[1] < 0.42)) {
        outside = true;
        player[0] = door[0];
        player[1] = door[1];
        emitFoley("bloom");
      }
    },
    invokeAction(actionId, emitFoley) {
      if (actionId === "walk_out") {
        outside = true;
        player[0] = door[0];
        player[1] = door[1];
        emitFoley("bloom");
      }
    },
    snapshot() {
      const prims: DrawPrimitive[] = [
        { kind: "rect", x: 0.34, y: 0.12, w: 0.32, h: 0.4, fill: "accent", stroke: true, active: !outside, label: "door" },
        { kind: "wash_bloom", x: 0.5, y: 0.28, r: 0.22, tone: "primary", alpha: outside ? 0.7 : 0.35 },
        { kind: "circle", x: player[0], y: player[1], r: 0.03, fill: "ink" },
      ];
      return baseSnap("open_door", outside ? 1 : clamp(1 - player[1], 0, 0.9), outside, outside ? "Morning is here." : "Walk into the morning.", prims, {
        targetHint: door,
        interactionKind: "tap",
        goalCurrent: outside ? 1 : 0,
        goalTarget: 1,
        playerPos: player,
        bloomFocus: door,
        liveEmotion: "grounded",
        buttons: [{ id: "walk_out", label: "Step outside", emphasis: "primary" }],
      });
    },
    driveForStance(_stance, emitFoley) {
      this.invokeAction("walk_out", emitFoley);
    },
  };
}

export const STAGE_INTERACTION: Readonly<Record<MechanicId, InteractionKind>> = {
  unquiet_bed: "hold",
  crowded_table: "tap",
  dark_hall: "tap",
  storm_pane: "hold",
  open_door: "tap",
};

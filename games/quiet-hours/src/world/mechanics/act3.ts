import type { SeededRng } from "@demos/core";
import { clamp } from "@demos/core";
import { SCENE_NARRATIVE } from "../../narrative/index.ts";
import type { NarrativeState } from "../narrative.ts";
import type { DrawPrimitive, FoleyCue, SceneInput, SceneSim, SceneSnapshot } from "../types.ts";

/** 10. Switchboard City — Plug analog patch cords; mis-pairings transform the street outside in real time. */
export function createSwitchboardCity(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const tops = ["HOME", "BAKERY", "HARBOUR", "TERRACE"];
  const bottoms = ["HOME", "BAKERY", "HARBOUR", "TERRACE"];
  // Start mis-paired so the street outside is disguised.
  const pairs: [number, number, number, number] = [2, 3, 0, 1];
  let selectedTop: number | null = null;
  let patches = 0;

  const plug = (topIdx: number, bottomIdx: number, emitFoley: (cue: FoleyCue) => void) => {
    const prevOwner = pairs.indexOf(bottomIdx);
    if (prevOwner >= 0) pairs[prevOwner] = pairs[topIdx]!;
    pairs[topIdx] = bottomIdx;
    selectedTop = null;
    patches += 1;
    emitFoley("plug");
  };

  return {
    id: "switchboard_city",
    step(_dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.clicked) {
        if (input.clickX < 0.54) {
          // Exact nearest brass jack center (0.14 + i*0.10), top/bottom split at midpoint 0.49
          let bestCol = 0;
          let bestDist = Infinity;
          for (let i = 0; i < 4; i++) {
            const d = Math.abs(input.clickX - (0.14 + i * 0.1));
            if (d < bestDist) {
              bestDist = d;
              bestCol = i;
            }
          }
          if (input.clickY < 0.49) {
            selectedTop = bestCol;
            emitFoley("brass");
          } else {
            plug(selectedTop ?? bestCol, bestCol, emitFoley);
          }
        } else {
          // Clicking the window pane gently straightens the next mismatched cord
          const nextMismatch = pairs.findIndex((p, i) => p !== i);
          if (nextMismatch >= 0) plug(nextMismatch, nextMismatch, emitFoley);
        }
      }
      if (input.primaryPressed) {
        const nextMismatch = pairs.findIndex((p, i) => p !== i);
        if (nextMismatch >= 0) plug(nextMismatch, nextMismatch, emitFoley);
      }
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "wire_honest") {
        pairs[0] = 0;
        pairs[1] = 1;
        pairs[2] = 2;
        pairs[3] = 3;
        patches += 2;
        emitFoley("plug");
      } else if (actionId === "wire_detour") {
        pairs[0] = 2;
        pairs[1] = 3;
        pairs[2] = 0;
        pairs[3] = 1;
        patches += 1;
        emitFoley("plug");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        pairs[0] = 0;
        pairs[1] = 1;
        pairs[2] = 2;
        pairs[3] = 3;
      } else {
        pairs[0] = 2;
        pairs[1] = 3;
        pairs[2] = 0;
        pairs[3] = 1;
      }
      patches = 3;
      emitFoley("plug");
    },
    snapshot(): SceneSnapshot {
      const aligned = pairs.filter((p, i) => p === i).length;
      const primitives: DrawPrimitive[] = [
        { kind: "rect", x: 0.08, y: 0.16, w: 0.44, h: 0.68, fill: "paper", alpha: 0.85, stroke: true, label: "COASTAL SWITCHBOARD" },
        { kind: "rect", x: 0.56, y: 0.16, w: 0.36, h: 0.68, fill: "wash", alpha: 0.38, stroke: true, label: "OUTSIDE WINDOW" },
      ];
      for (let i = 0; i < 4; i++) {
        const x = 0.14 + i * 0.1;
        primitives.push({ kind: "circle", x, y: 0.3, r: 0.032, fill: selectedTop === i ? "accent" : "ink", alpha: 0.85, stroke: true, active: selectedTop === i, label: tops[i]!.slice(0, 3) });
        primitives.push({ kind: "circle", x, y: 0.68, r: 0.032, fill: "wash2", alpha: 0.85, stroke: true, label: bottoms[i]!.slice(0, 3) });
        primitives.push({
          kind: "line",
          x1: x,
          y1: 0.3,
          x2: 0.14 + pairs[i]! * 0.1,
          y2: 0.68,
          tone: pairs[i] === i ? "accent" : "danger",
          width: 3,
          curve: 0.08,
        });
      }
      // Street outside mutates based on pairing.
      const streetLabel1 = pairs[1] === 1 ? "WARM BAKERY" : "QUIET CLINIC";
      const streetLabel2 = pairs[0] === 0 ? "NO. 14 HOME" : "STRANGER'S QUAY";
      primitives.push({ kind: "rect", x: 0.6, y: 0.32, w: 0.28, h: 0.18, fill: pairs[1] === 1 ? "accent" : "wash2", alpha: 0.55, stroke: true, label: streetLabel1 });
      primitives.push({ kind: "rect", x: 0.6, y: 0.56, w: 0.28, h: 0.18, fill: pairs[0] === 0 ? "accent" : "danger", alpha: 0.55, stroke: true, label: streetLabel2 });
      const nextMis = pairs.findIndex((p, i) => p !== i);
      return {
        id: "switchboard_city",
        progress: aligned / 4,
        readyToResolve: patches >= 1,
        chapterComplete: aligned === 4,
        goalCurrent: aligned,
        goalTarget: 4,
        suggestedChoiceId: aligned >= 3 ? "honest_patch" : "detour_patch",
        liveEmotion: aligned === 4 ? "grounded" : "dissociated",
        statusLine:
          aligned === 4
            ? "All 4 braided cords run straight home. The bakery and No. 14 show their real fronts."
            : `${aligned}/4 straight lines. Outside the glass, ${streetLabel1.toLowerCase()} stands in for the lane.`,
        meters: [{ label: "True Connections", value: aligned / 4, display: `${aligned}/4 lines`, tone: aligned === 4 ? "accent" : "warn" }],
        buttons: [
          { id: "wire_honest", label: "Patch All Lines Straight (Space)", emphasis: "primary", active: aligned === 4 },
          { id: "wire_detour", label: "Cross-Wire Protective Detours", active: aligned < 3 },
        ],
        liveDialogue: SCENE_NARRATIVE.switchboard_city.dialogue,
        primitives,
        bloomFocus: [0.74, 0.48],
        targetHint: [0.14 + (selectedTop ?? Math.max(0, nextMis)) * 0.1, selectedTop === null ? 0.3 : 0.68],
        interactionKind: "tap",
        audioHints: {
          crossPatchedCount: 4 - aligned,
        },
      };
    },
  };
}

/** 11. You Are the Smell — Drift on wind currents, cling to wool coats / wet dog past closed windows, dodge rain. */
export function createYouAreTheSmell(_rng: SeededRng, _state: NarrativeState): SceneSim {
  let sx = 0.14;
  let sy = 0.52;
  let strength = 1.0;
  let coatX = 0.36;
  let dogX = 0.6;
  let clock = 0;
  let reachedKitchen = false;
  let faded = false;

  return {
    id: "you_are_the_smell",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      clock += dt;
      coatX = 0.38 + Math.sin(clock * 0.9) * 0.14;
      dogX = 0.62 + Math.cos(clock * 1.1) * 0.14;

      if (input.pointerDown) {
        sx += clamp(input.pointerX - sx, -0.028, 0.028);
        sy += clamp(input.pointerY - sy, -0.028, 0.028);
      } else {
        sx = clamp(sx + input.moveX * dt * 0.34, 0.08, 0.9);
        sy = clamp(sy + input.moveY * dt * 0.34, 0.18, 0.82);
      }

      const clingingCoat = Math.hypot(sx - coatX, sy - 0.58) < 0.15;
      const clingingDog = Math.hypot(sx - dogX, sy - 0.64) < 0.15;
      const inRain = Math.abs(sx - 0.5) < 0.07 && sy < 0.56 && !clingingCoat && !clingingDog;

      if (clingingCoat || clingingDog) {
        strength = Math.min(1, strength + dt * 0.35);
      } else if (inRain) {
        strength = Math.max(0.08, strength - dt * 0.45);
        if (strength <= 0.12) faded = true;
      }

      // Closed window barrier at x = 0.76 unless clinging to coat/dog or near the bottom sill (sy > 0.55)
      if (sx > 0.78 && (sy > 0.48 || clingingDog)) {
        if (!reachedKitchen) {
          reachedKitchen = true;
          emitFoley("bloom");
        }
      }
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "ride_dog_inside") {
        sx = 0.84;
        sy = 0.56;
        strength = 0.9;
        reachedKitchen = true;
        emitFoley("bloom");
      } else if (actionId === "dissolve_rain") {
        sx = 0.5;
        sy = 0.35;
        strength = 0.12;
        faded = true;
        reachedKitchen = false;
        emitFoley("rain");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        sx = 0.84;
        sy = 0.56;
        reachedKitchen = true;
        strength = 0.9;
        emitFoley("bloom");
      } else {
        sx = 0.5;
        sy = 0.35;
        faded = true;
        reachedKitchen = false;
        strength = 0.15;
        emitFoley("rain");
      }
    },
    snapshot(): SceneSnapshot {
      const primitives: DrawPrimitive[] = [
        { kind: "rect", x: 0.44, y: 0.16, w: 0.12, h: 0.42, fill: "danger", alpha: 0.32, stroke: false, label: "RAIN CURTAIN" },
        { kind: "line", x1: 0.74, y1: 0.16, x2: 0.74, y2: 0.84, tone: "ink", width: 3, dashed: true },
        { kind: "rect", x: 0.76, y: 0.36, w: 0.18, h: 0.38, fill: reachedKitchen ? "accent" : "wash2", alpha: 0.48, stroke: true, label: "NORA'S KITCHEN" },
        { kind: "circle", x: coatX, y: 0.58, r: 0.052, fill: "wash", alpha: 0.65, stroke: true, label: "WOOL COAT" },
        { kind: "circle", x: dogX, y: 0.64, r: 0.048, fill: "wash2", alpha: 0.72, stroke: true, label: "WET DOG" },
        { kind: "wash_bloom", x: sx, y: sy, r: 0.08 * strength + 0.03, tone: "primary", alpha: 0.55 * strength },
        { kind: "circle", x: sx, y: sy, r: 0.032, fill: "ink", alpha: 0.4 + strength * 0.55, stroke: true, label: "SCENT" },
      ];
      return {
        id: "you_are_the_smell",
        progress: reachedKitchen || faded ? 1 : clamp((sx - 0.14) / 0.66, 0, 0.9),
        readyToResolve: reachedKitchen || faded,
        chapterComplete: reachedKitchen || faded,
        goalCurrent: reachedKitchen ? 1 : 0,
        goalTarget: 1,
        playerPos: [sx, sy],
        suggestedChoiceId: reachedKitchen ? "enter_kitchen_seen" : "fade_in_rain",
        liveEmotion: reachedKitchen ? "grounded" : "dissociated",
        statusLine: reachedKitchen
          ? "Cedar smoke curls beneath Nora's scullery sill and settles by the warm kettle."
          : faded
            ? "Alley rain thins Mara's trail before the window."
            : "Drift east on the wind, cling to the wool coat or wet dog, and slip beneath the sash.",
        meters: [{ label: "Scent Density", value: strength, display: `${Math.round(strength * 100)}%`, tone: strength < 0.35 ? "warn" : "accent" }],
        buttons: [
          { id: "ride_dog_inside", label: "Cling to Wet Dog Under Sill", emphasis: "primary", active: reachedKitchen },
          { id: "dissolve_rain", label: "Thin Out in Alley Rain", active: faded },
        ],
        liveDialogue: SCENE_NARRATIVE.you_are_the_smell.dialogue,
        primitives,
        bloomFocus: [sx, sy],
        targetHint: reachedKitchen ? [0.85, 0.55] : [dogX, 0.64],
        interactionKind: "drag",
        rainOverride: 0.38,
      };
    },
  };
}

/** 12. Ink Ground — World exists only where drawn; walking draws charcoal, erasing opens walls while void-moths eat margins. */
export function createInkGround(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const cols = 10;
  const rows = 6;
  // 0 = unmarked void, 1 = charcoal floor, 2 = brick wall
  const grid = new Array<number>(cols * rows).fill(0);
  for (let r = 0; r < rows; r++) {
    grid[r * cols + 4] = 2; // interior archive brick wall
    grid[r * cols + 7] = 2; // study partition wall
  }
  grid[2 * cols + 1] = 1;
  grid[2 * cols + 2] = 1;
  let px = 1.5;
  let py = 2.5;
  let eraseMode = false;
  let mothX = 0.72;
  let mothY = 0.25;
  let clock = 0;
  let reachedStudy = false;
  let erasedDoor = false;

  const paintCell = (gx: number, gy: number, emitFoley: (cue: FoleyCue) => void) => {
    if (gx < 0 || gx >= cols || gy < 0 || gy >= rows) return;
    const idx = gy * cols + gx;
    if (eraseMode) {
      if (grid[idx] === 2) {
        grid[idx] = 1;
        emitFoley("brush");
      } else if (gx >= 7 && gy === 2) {
        erasedDoor = true;
      }
    } else if (grid[idx] !== 2) {
      if (grid[idx] !== 1) emitFoley("brush");
      grid[idx] = 1;
    }
    if (gx >= 8 && grid[idx] === 1) {
      reachedStudy = true;
      emitFoley("bloom");
    }
  };

  return {
    id: "ink_ground",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      clock += dt;
      if (input.primaryPressed) {
        eraseMode = !eraseMode;
        emitFoley("brush");
      }
      if (input.pointerDown || input.clicked) {
        const gx = clamp(Math.floor(((input.clicked ? input.clickX : input.pointerX) - 0.1) / 0.08), 0, cols - 1);
        const gy = clamp(Math.floor(((input.clicked ? input.clickY : input.pointerY) - 0.2) / 0.1), 0, rows - 1);
        px = gx + 0.5;
        py = gy + 0.5;
        paintCell(gx, gy, emitFoley);
      } else if (input.moveX !== 0 || input.moveY !== 0) {
        const nx = clamp(px + input.moveX * dt * 4.2, 0.4, cols - 0.4);
        const ny = clamp(py + input.moveY * dt * 4.2, 0.4, rows - 0.4);
        const gx = Math.floor(nx);
        const gy = Math.floor(ny);
        const cell = grid[gy * cols + gx];
        if (cell !== 2 || eraseMode) {
          px = nx;
          py = ny;
          paintCell(gx, gy, emitFoley);
        }
      }
      mothX = 0.5 + Math.sin(clock * 0.8) * 0.32;
      mothY = 0.28 + Math.cos(clock * 1.1) * 0.22;
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "toggle_erase") {
        eraseMode = !eraseMode;
        emitFoley("brush");
      } else if (actionId === "sketch_bridge") {
        for (let x = 1; x < cols; x++) grid[2 * cols + x] = 1;
        px = 8.5;
        py = 2.5;
        reachedStudy = true;
        emitFoley("bloom");
      } else if (actionId === "erase_study_door") {
        erasedDoor = true;
        reachedStudy = false;
        emitFoley("brush");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        for (let x = 1; x < cols; x++) grid[2 * cols + x] = 1;
        px = 8.5;
        reachedStudy = true;
        emitFoley("bloom");
      } else {
        erasedDoor = true;
        reachedStudy = false;
        emitFoley("brush");
      }
    },
    snapshot(): SceneSnapshot {
      const drawnCount = grid.filter((c) => c === 1).length;
      const primitives: DrawPrimitive[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const val = grid[r * cols + c]!;
          primitives.push({
            kind: "rect",
            x: 0.1 + c * 0.08,
            y: 0.2 + r * 0.1,
            w: 0.076,
            h: 0.094,
            fill: val === 2 ? "ink" : val === 1 ? "paper" : "void",
            alpha: val === 2 ? 0.65 : val === 1 ? 0.92 : 0.18,
            stroke: val > 0,
            dashed: val === 0,
            label: c === 8 && r === 2 ? "STUDY" : undefined,
          });
        }
      }
      primitives.push({ kind: "circle", x: 0.1 + px * 0.08, y: 0.2 + py * 0.1, r: 0.026, fill: eraseMode ? "danger" : "accent", alpha: 0.95, stroke: true, label: eraseMode ? "ERASE" : "INK" });
      primitives.push({ kind: "circle", x: mothX, y: mothY, r: 0.022, fill: "paper", alpha: 0.85, stroke: true, dashed: true, label: "MOTH" });
      return {
        id: "ink_ground",
        progress: reachedStudy || erasedDoor ? 1 : Math.min(0.85, drawnCount / 10),
        readyToResolve: reachedStudy || erasedDoor || drawnCount >= 6,
        chapterComplete: reachedStudy || erasedDoor,
        goalCurrent: reachedStudy ? 1 : 0,
        goalTarget: 1,
        playerPos: [0.1 + px * 0.08, 0.2 + py * 0.1],
        suggestedChoiceId: reachedStudy ? "draw_to_study" : "erase_around_it",
        liveEmotion: reachedStudy ? "grounded" : "dissociated",
        statusLine: reachedStudy
          ? "Charcoal planks reach Father's archive study. His November notebook sits on the desk."
          : `Tool: ${eraseMode ? "ERASE (opens brick walls)" : "CHARCOAL (draws solid floor)"} · ${drawnCount} cells sketched.`,
        meters: [{ label: "Charcoal Ground", value: Math.min(1, drawnCount / 12), display: `${drawnCount} tiles`, tone: "accent" }],
        buttons: [
          { id: "toggle_erase", label: eraseMode ? "Mode: Erase Wall" : "Mode: Draw Floor", active: eraseMode },
          { id: "sketch_bridge", label: "Sketch Bridge to Study", emphasis: "primary", active: reachedStudy },
          { id: "erase_study_door", label: "Erase Study Doorway", active: erasedDoor },
        ],
        liveDialogue: SCENE_NARRATIVE.ink_ground.dialogue,
        primitives,
        bloomFocus: [0.1 + px * 0.08, 0.2 + py * 0.1],
        targetHint: reachedStudy ? [0.78, 0.45] : [Math.min(0.86, 0.1 + (px + 1.5) * 0.08), 0.2 + py * 0.1],
        interactionKind: "trace",
      };
    },
  };
}

/** 13. Symmetry Thief — Steal reflections from water side to rebuild dry quay; each theft scars the mirror. */
export function createSymmetryThief(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const items = [
    { name: "QUAY LAMP", x: 0.26, stolen: false },
    { name: "FOOTBRIDGE", x: 0.5, stolen: false },
    { name: "MOORING POST", x: 0.74, stolen: false },
  ];
  let moves = 0;

  const toggleItem = (idx: number, emitFoley: (cue: FoleyCue) => void) => {
    const item = items[clamp(idx, 0, 2)]!;
    item.stolen = !item.stolen;
    moves += 1;
    emitFoley("water");
  };

  return {
    id: "symmetry_thief",
    step(_dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.clicked) {
        const idx = input.clickX < 0.38 ? 0 : input.clickX < 0.62 ? 1 : 2;
        toggleItem(idx, emitFoley);
      }
      if (input.digitPressed >= 1 && input.digitPressed <= 3) toggleItem(input.digitPressed - 1, emitFoley);
      if (input.primaryPressed) toggleItem(1, emitFoley);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "steal_bridge") {
        items[0]!.stolen = true;
        items[1]!.stolen = true;
        moves += 2;
        emitFoley("water");
      } else if (actionId === "restore_mirror") {
        for (const it of items) it.stolen = false;
        moves += 1;
        emitFoley("water");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      const s = stance === "honest";
      items[0]!.stolen = s;
      items[1]!.stolen = s;
      items[2]!.stolen = false;
      moves = 2;
      emitFoley("water");
    },
    snapshot(): SceneSnapshot {
      const stolenCount = items.filter((i) => i.stolen).length;
      const primitives: DrawPrimitive[] = [
        { kind: "rect", x: 0.08, y: 0.16, w: 0.84, h: 0.32, fill: "paper", alpha: 0.6, stroke: true, label: "DRY QUAY (REAL SIDE)" },
        { kind: "line", x1: 0.06, y1: 0.5, x2: 0.94, y2: 0.5, tone: "accent", width: 3 },
        { kind: "rect", x: 0.08, y: 0.52, w: 0.84, h: 0.32, fill: "wash", alpha: 0.45, stroke: true, label: "INNER BASIN MIRROR (WATER SIDE)" },
      ];
      for (const it of items) {
        // Top dry side solid only when stolen from water
        primitives.push({
          kind: "rect",
          x: it.x - 0.09,
          y: 0.28,
          w: 0.18,
          h: 0.16,
          fill: it.stolen ? "accent" : "void",
          alpha: it.stolen ? 0.82 : 0.22,
          stroke: true,
          dashed: !it.stolen,
          label: it.stolen ? it.name : "BROKEN",
        });
        // Bottom water side becomes ragged blank once stolen
        primitives.push({
          kind: "rect",
          x: it.x - 0.09,
          y: 0.58,
          w: 0.18,
          h: 0.16,
          fill: it.stolen ? "void" : "wash2",
          alpha: it.stolen ? 0.15 : 0.72,
          stroke: true,
          dashed: it.stolen,
          label: it.stolen ? "SCARRED BLANK" : it.name,
        });
      }
      return {
        id: "symmetry_thief",
        progress: Math.min(1, stolenCount / 2),
        readyToResolve: moves >= 1,
        chapterComplete: items[1]!.stolen,
        goalCurrent: Math.min(2, stolenCount),
        goalTarget: 2,
        suggestedChoiceId: items[1]!.stolen ? "accept_flawed_reflection" : "protect_the_mirror",
        liveEmotion: items[1]!.stolen ? "grounded" : "unspoken_storm",
        statusLine: items[1]!.stolen
          ? `${stolenCount} reflection(s) pulled onto the dry quay — the footbridge holds, and the water keeps its honest scar.`
          : "The water mirror is spotless, yet the dry footbridge remains missing its planks.",
        meters: [{ label: "Bridge Restored", value: stolenCount / 3, display: `${stolenCount}/3 pulled`, tone: items[1]!.stolen ? "accent" : "ink" }],
        buttons: [
          { id: "steal_bridge", label: "Pull Bridge & Lamp From Water (Space)", emphasis: "primary", active: items[1]!.stolen },
          { id: "restore_mirror", label: "Return Reflections to Water", active: stolenCount === 0 },
        ],
        liveDialogue: SCENE_NARRATIVE.symmetry_thief.dialogue,
        primitives,
        bloomFocus: [0.5, 0.5],
        targetHint: (() => {
          const nextUnlifted = items.find((i) => !i.stolen);
          return nextUnlifted ? [nextUnlifted.x, 0.5] : [0.5, 0.5];
        })(),
        interactionKind: "tap",
        mirrorSplit: 0.5,
        audioHints: {
          mirrorStolenCount: stolenCount,
        },
      };
    },
  };
}

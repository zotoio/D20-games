import type { SeededRng } from "@demos/core";
import { clamp } from "@demos/core";
import type { EmotionalState } from "../../content/index.ts";
import { SCENE_NARRATIVE } from "../../narrative/index.ts";
import type { NarrativeState } from "../narrative.ts";
import type { DrawPrimitive, FoleyCue, SceneInput, SceneSim, SceneSnapshot } from "../types.ts";

/** 1. Booked Floor — The Harbour Diner: tables hold weight only while reserved. */
export function createBookedFloor(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const cols = 4;
  const rows = 3;
  const slots = ["19:30", "20:00", "20:30", "21:00", "21:15", "21:30", "21:45", "22:00", "22:15", "22:30", "22:45", "23:00"];
  const reserved = new Array<boolean>(cols * rows).fill(true);
  const fallen = new Array<number>(cols * rows).fill(0);
  let cursor = 5;
  let moves = 0;
  let clock = 0;

  const toggle = (index: number, emitFoley: (cue: FoleyCue) => void) => {
    const i = clamp(index, 0, cols * rows - 1);
    reserved[i] = !reserved[i];
    moves += 1;
    emitFoley(reserved[i] ? "brass" : "brush");
  };

  return {
    id: "booked_floor",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      clock += dt;
      if (input.clicked) {
        // Nearest booth rect center matching emitted primitives (x=0.14+c*0.18, w=0.16; y=0.22+r*0.2, h=0.17)
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const cx = 0.14 + c * 0.18 + 0.08;
            const cy = 0.22 + r * 0.2 + 0.085;
            const d = Math.hypot(input.clickX - cx, input.clickY - cy);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = r * cols + c;
            }
          }
        }
        cursor = bestIdx;
        toggle(cursor, emitFoley);
      }
      if (input.moveX !== 0 && Math.floor(clock * 8) !== Math.floor((clock - dt) * 8)) {
        cursor = (cursor + (input.moveX > 0 ? 1 : cols * rows - 1)) % (cols * rows);
      }
      if (input.moveY !== 0 && Math.floor(clock * 8) !== Math.floor((clock - dt) * 8)) {
        cursor = (cursor + (input.moveY > 0 ? cols : cols * rows - cols)) % (cols * rows);
      }
      if (input.primaryPressed) toggle(cursor, emitFoley);

      for (let i = 0; i < reserved.length; i++) {
        const target = reserved[i] ? 0 : 1;
        fallen[i] = fallen[i]! + (target - fallen[i]!) * Math.min(1, dt * 6);
      }
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "toggle_selected") toggle(cursor, emitFoley);
      if (actionId === "release_three") {
        for (const i of [1, 5, 10]) reserved[i] = false;
        moves += 3;
        emitFoley("brush");
      }
      if (actionId === "fill_all") {
        reserved.fill(true);
        moves += 1;
        emitFoley("brass");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        reserved[1] = false;
        reserved[5] = false;
        reserved[9] = false;
        moves = 3;
        emitFoley("brush");
      } else {
        reserved.fill(true);
        moves = 2;
        emitFoley("brass");
      }
    },
    snapshot(): SceneSnapshot {
      const openCount = reserved.filter((r) => !r).length;
      const burnout = reserved.filter(Boolean).length / reserved.length;
      const emotion: EmotionalState = openCount >= 3 ? "grounded" : "overbooked";
      const primitives: DrawPrimitive[] = [
        { kind: "text", x: 0.5, y: 0.12, text: "THE HARBOUR DINER · RESERVATION FLOORPLAN", size: "md", align: "center", tone: "muted" },
      ];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const x = 0.14 + c * 0.18;
          const y = 0.22 + r * 0.2;
          const isReserved = reserved[i]!;
          const drop = fallen[i]!;
          primitives.push({
            kind: "rect",
            x,
            y,
            w: 0.16,
            h: 0.17,
            fill: isReserved ? "paper" : "void",
            alpha: isReserved ? 0.92 : 0.35 + drop * 0.3,
            stroke: true,
            dashed: !isReserved,
            active: i === cursor,
            fallen: drop,
            label: isReserved ? slots[i]! : "OPEN AIR",
            sublabel: isReserved ? "M.S." : "Unbooked",
          });
        }
      }
      const nextBoothIdx = reserved.findIndex((r, idx) => r && (idx === 1 || idx === 5 || idx === 9));
      const hintIdx = openCount >= 3 ? cursor : nextBoothIdx >= 0 ? nextBoothIdx : Math.max(0, reserved.findIndex(Boolean));
      const hx = 0.14 + (hintIdx % cols) * 0.18 + 0.08;
      const hy = 0.22 + Math.floor(hintIdx / cols) * 0.2 + 0.085;
      return {
        id: "booked_floor",
        progress: Math.min(1, openCount / 3),
        readyToResolve: moves >= 1,
        chapterComplete: openCount >= 3,
        goalCurrent: Math.min(3, openCount),
        goalTarget: 3,
        suggestedChoiceId: openCount >= 3 ? "honest_gaps" : "cram_every_seat",
        liveEmotion: emotion,
        statusLine:
          openCount >= 3
            ? `${openCount} honest gaps open in the lino — the remaining joists hold steady.`
            : `${reserved.filter(Boolean).length} of 12 booths held under Mara's initials. The floorboards hum with strain.`,
        meters: [
          { label: "Floor Load", value: burnout, display: `${reserved.filter(Boolean).length}/12 booked`, tone: burnout > 0.8 ? "warn" : "accent" },
          { label: "Open Air", value: openCount / 6, display: `${openCount} holes`, tone: "ink" },
        ],
        buttons: [
          { id: "toggle_selected", label: "Toggle Selected Booth (Space)", emphasis: "primary" },
          { id: "release_three", label: "Release 3 Phantom Bookings" },
          { id: "fill_all", label: "Initial All 12 Booths" },
        ],
        liveDialogue: SCENE_NARRATIVE.booked_floor.dialogue,
        primitives,
        bloomFocus: [hx, hy],
        targetHint: [hx, hy],
        interactionKind: "tap",
      };
    },
  };
}

/** 2. Split Shift — Double-booked at 21:00: control Voice-Mara & Hands-Mara, or clear the clash to reunite. */
export function createSplitShift(_rng: SeededRng, _state: NarrativeState): SceneSim {
  let activeHalf: "voice" | "hands" = "voice";
  let voiceX = 0.26;
  let voiceY = 0.56;
  let handsX = 0.74;
  let handsY = 0.56;
  let voiceDone = false;
  let handsDone = false;
  let reunited = false;

  const checkTasks = (emitFoley: (cue: FoleyCue) => void) => {
    if (!voiceDone && Math.hypot(voiceX - 0.26, voiceY - 0.34) < 0.15) {
      voiceDone = true;
      emitFoley("brass");
    }
    if (!handsDone && Math.hypot(handsX - 0.74, handsY - 0.34) < 0.15) {
      handsDone = true;
      emitFoley("press");
    }
  };

  return {
    id: "split_shift",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.secondaryPressed) {
        activeHalf = activeHalf === "voice" ? "hands" : "voice";
        emitFoley("brush");
      }
      if (reunited) {
        voiceX += (0.5 - voiceX) * Math.min(1, dt * 6);
        handsX += (0.5 - handsX) * Math.min(1, dt * 6);
        voiceY += (0.5 - voiceY) * Math.min(1, dt * 6);
        handsY += (0.5 - handsY) * Math.min(1, dt * 6);
        return;
      }

      const speed = 0.34 * dt;
      if (activeHalf === "voice") {
        voiceX = clamp(voiceX + input.moveX * speed, 0.12, 0.44);
        voiceY = clamp(voiceY + input.moveY * speed, 0.24, 0.78);
      } else {
        handsX = clamp(handsX + input.moveX * speed, 0.56, 0.88);
        handsY = clamp(handsY + input.moveY * speed, 0.24, 0.78);
      }

      if (input.clicked) {
        if (input.clickX < 0.48) {
          activeHalf = "voice";
          voiceX = clamp(input.clickX, 0.12, 0.44);
          voiceY = clamp(input.clickY, 0.24, 0.78);
        } else if (input.clickX > 0.52) {
          activeHalf = "hands";
          handsX = clamp(input.clickX, 0.56, 0.88);
          handsY = clamp(input.clickY, 0.24, 0.78);
        } else {
          reunited = true;
          emitFoley("bloom");
        }
        checkTasks(emitFoley);
      }
      if (input.primaryPressed) {
        if (activeHalf === "voice") {
          voiceX = 0.26;
          voiceY = 0.34;
        } else {
          handsX = 0.74;
          handsY = 0.34;
        }
        checkTasks(emitFoley);
      }
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "switch_half") {
        activeHalf = activeHalf === "voice" ? "hands" : "voice";
        emitFoley("brush");
      } else if (actionId === "work_active") {
        if (activeHalf === "voice") {
          voiceX = 0.26;
          voiceY = 0.34;
          voiceDone = true;
        } else {
          handsX = 0.74;
          handsY = 0.34;
          handsDone = true;
        }
        emitFoley("brass");
      } else if (actionId === "cancel_clash") {
        reunited = true;
        emitFoley("bloom");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        reunited = true;
        emitFoley("bloom");
      } else {
        reunited = false;
        voiceDone = true;
        handsDone = true;
        voiceX = 0.26;
        voiceY = 0.34;
        handsX = 0.74;
        handsY = 0.34;
        emitFoley("press");
      }
    },
    snapshot(): SceneSnapshot {
      const emotion: EmotionalState = reunited ? "grounded" : voiceDone && handsDone ? "dissociated" : "overbooked";
      const primitives: DrawPrimitive[] = [
        { kind: "rect", x: 0.08, y: 0.18, w: 0.38, h: 0.66, fill: "paper", alpha: 0.65, stroke: true, label: "FRONT COUNTER · 21:00" },
        { kind: "rect", x: 0.54, y: 0.18, w: 0.38, h: 0.66, fill: "paper", alpha: 0.65, stroke: true, label: "BOILER SAFE · 21:00" },
        { kind: "line", x1: 0.5, y1: 0.15, x2: 0.5, y2: 0.85, tone: reunited ? "accent" : "danger", dashed: !reunited, width: 2 },
        { kind: "circle", x: 0.26, y: 0.34, r: 0.055, fill: voiceDone ? "accent" : "wash", alpha: 0.65, stroke: true, label: voiceDone ? "RENEWED" : "LICENCE" },
        { kind: "circle", x: 0.74, y: 0.34, r: 0.055, fill: handsDone ? "accent" : "wash2", alpha: 0.65, stroke: true, label: handsDone ? "SEALED" : "VALVE" },
        {
          kind: "circle",
          x: voiceX,
          y: voiceY,
          r: 0.04,
          fill: "ink",
          alpha: 0.9,
          stroke: true,
          active: !reunited && activeHalf === "voice",
          label: reunited ? "MARA" : "VOICE",
        },
        ...(reunited
          ? []
          : ([
              {
                kind: "circle",
                x: handsX,
                y: handsY,
                r: 0.04,
                fill: "accent",
                alpha: 0.9,
                stroke: true,
                active: activeHalf === "hands",
                label: "HANDS",
              },
            ] satisfies DrawPrimitive[])),
      ];
      return {
        id: "split_shift",
        progress: reunited ? 1 : (Number(voiceDone) + Number(handsDone)) / 2,
        readyToResolve: reunited || (voiceDone && handsDone),
        chapterComplete: reunited || (voiceDone && handsDone),
        goalCurrent: reunited ? 2 : Number(voiceDone) + Number(handsDone),
        goalTarget: 2,
        suggestedChoiceId: reunited ? "reunite_shift" : "keep_split",
        liveEmotion: emotion,
        statusLine: reunited
          ? "Duplicate 21:00 slip crossed out. Voice-Mara and Hands-Mara share one coat again."
          : `Controlling ${activeHalf === "voice" ? "Voice-Mara (Counter)" : "Hands-Mara (Boiler)"} · Tasks: ${Number(voiceDone) + Number(handsDone)}/2.`,
        meters: [
          { label: "Front Counter", value: voiceDone ? 1 : 0.2, display: voiceDone ? "Handled" : "Waiting", tone: "ink" },
          { label: "Boiler Valve", value: handsDone ? 1 : 0.2, display: handsDone ? "Shut" : "Leaking", tone: "accent" },
        ],
        buttons: [
          { id: "switch_half", label: `Switch Half (Tab: ${activeHalf === "voice" ? "Voice" : "Hands"})` },
          { id: "work_active", label: "Complete Active Room", emphasis: "primary" },
          { id: "cancel_clash", label: "Cancel 21:00 Clash & Reunite", active: reunited },
        ],
        liveDialogue: SCENE_NARRATIVE.split_shift.dialogue,
        primitives,
        bloomFocus: reunited ? [0.5, 0.5] : activeHalf === "voice" ? [voiceX, voiceY] : [handsX, handsY],
        targetHint: reunited ? [0.5, 0.5] : !voiceDone ? [0.26, 0.34] : !handsDone ? [0.74, 0.34] : [0.5, 0.5],
        playerPos: reunited ? [0.5, 0.56] : activeHalf === "voice" ? [voiceX, voiceY] : [handsX, handsY],
        interactionKind: "tap",
      };
    },
  };
}

/** 3. The Drifting Stop — Bus stop slides along Harbour Road to meet false printed timetables. */
export function createDriftingStop(_rng: SeededRng, _state: NarrativeState): SceneSim {
  // Real coastal bus arrives at 22:10 (minute index 1330). Starts with comforting lie 21:40 (1300).
  const REAL_MIN = 22 * 60 + 10;
  let boardMin = 21 * 60 + 40;
  let stopX = 0.72;
  let touched = false;
  let clock = 0;

  const formatTime = (mins: number) => {
    const h = Math.floor(mins / 60) % 24;
    const m = mins % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };

  const shiftBoard = (delta: number, emitFoley: (cue: FoleyCue) => void) => {
    boardMin = clamp(boardMin + delta, 21 * 60 + 30, 22 * 60 + 20);
    touched = true;
    emitFoley("brass");
  };

  return {
    id: "drifting_stop",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      clock += dt;
      if (input.clicked) {
        if (input.clickX >= 0.2 && input.clickX <= 0.38 && input.clickY >= 0.4 && input.clickY <= 0.7) {
          // Clicking the kerb anchor snaps Stop 7 straight to true 22:10
          boardMin = REAL_MIN;
          touched = true;
          emitFoley("bloom");
        } else if (input.clickX >= 0.68 && input.clickX <= 0.9 && input.clickY >= 0.48 && input.clickY <= 0.72) {
          // Clicking Mrs. Hale's hydrangeas pulls the board back early (-10m)
          shiftBoard(-10, emitFoley);
        } else if (Math.hypot(input.clickX - 0.5, input.clickY - 0.25) < 0.14) {
          // Clicking the pocket watch dial steps forward cleanly (+10m toward 22:10)
          shiftBoard(boardMin < REAL_MIN ? 10 : -10, emitFoley);
        } else if (input.clickX < 0.5) {
          shiftBoard(5, emitFoley);
        } else {
          shiftBoard(-5, emitFoley);
        }
      }
      if (input.moveX !== 0 && Math.floor(clock * 5) !== Math.floor((clock - dt) * 5)) {
        shiftBoard(input.moveX > 0 ? 5 : -5, emitFoley);
      }
      if (input.primaryPressed) shiftBoard(10, emitFoley);

      // Dishonesty pulls Stop 7 rightward into Mrs. Hale's hydrangea garden (0.78).
      const lieMinutes = Math.max(0, REAL_MIN - boardMin);
      const targetX = clamp(0.28 + (lieMinutes / 40) * 0.5, 0.24, 0.8);
      stopX += (targetX - stopX) * Math.min(1, dt * 4.5);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "plus_ten") shiftBoard(10, emitFoley);
      if (actionId === "minus_ten") shiftBoard(-10, emitFoley);
      if (actionId === "set_real") {
        boardMin = REAL_MIN;
        touched = true;
        emitFoley("bloom");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      boardMin = stance === "honest" ? REAL_MIN : 21 * 60 + 40;
      touched = true;
      emitFoley("brass");
    },
    snapshot(): SceneSnapshot {
      const honest = Math.abs(boardMin - REAL_MIN) <= 5;
      const inGarden = stopX > 0.6;
      const emotion: EmotionalState = honest ? "grounded" : inGarden ? "dissociated" : "overbooked";
      const primitives: DrawPrimitive[] = [
        { kind: "rect", x: 0.08, y: 0.62, w: 0.84, h: 0.12, fill: "wash", alpha: 0.35, stroke: true, label: "HARBOUR ROAD KERB" },
        { kind: "rect", x: 0.64, y: 0.36, w: 0.26, h: 0.26, fill: "wash2", alpha: 0.45, stroke: true, dashed: true, label: "MRS. HALE'S HYDRANGEAS" },
        { kind: "rect", x: 0.22, y: 0.42, w: 0.14, h: 0.2, fill: "paper", alpha: 0.5, stroke: true, dashed: true, label: "KERB ANCHOR" },
        { kind: "rect", x: stopX - 0.09, y: 0.4, w: 0.18, h: 0.22, fill: honest ? "accent" : "danger", alpha: 0.55, stroke: true, label: "STOP 7", sublabel: formatTime(boardMin) },
        { kind: "rect", x: 0.34, y: 0.15, w: 0.32, h: 0.15, fill: "paper", alpha: 0.92, stroke: true, label: `BOARD: ${formatTime(boardMin)}`, sublabel: "Actual bus: 22:10" },
      ];
      return {
        id: "drifting_stop",
        progress: honest ? 1 : touched ? 0.65 : 0.15,
        readyToResolve: touched,
        chapterComplete: honest,
        goalCurrent: honest ? 1 : 0,
        goalTarget: 1,
        suggestedChoiceId: honest ? "honest_timetable" : "comforting_lie",
        liveEmotion: emotion,
        statusLine: honest
          ? "Board reads 22:10. Stop 7 scrapes back squarely onto the kerb."
          : inGarden
            ? `Board promises ${formatTime(boardMin)} — Stop 7 has wandered straight into Mrs. Hale's flowerbed.`
            : `Board reads ${formatTime(boardMin)} (${REAL_MIN - boardMin} min early). The iron shelter shudders eastward.`,
        meters: [
          { label: "Schedule Honesty", value: 1 - Math.min(1, Math.abs(REAL_MIN - boardMin) / 40), display: formatTime(boardMin), tone: honest ? "accent" : "warn" },
        ],
        buttons: [
          { id: "minus_ten", label: "Earlier (-10m)" },
          { id: "plus_ten", label: "Later (+10m)" },
          { id: "set_real", label: "Post True 22:10 (Anchor)", emphasis: "primary", active: honest },
        ],
        liveDialogue: SCENE_NARRATIVE.drifting_stop.dialogue,
        primitives,
        bloomFocus: [stopX, 0.5],
        targetHint: honest ? [0.29, 0.52] : [0.5, 0.22],
        interactionKind: "dial",
      };
    },
  };
}

/** 4. Choir of Machines — Night printworks rhythm conductor; missed beats sprout new instruments instead of failing. */
export function createChoirOfMachines(rng: SeededRng, _state: NarrativeState): SceneSim {
  const laneNames = ["PRESS", "FOLDER", "GUILLOTINE", "INK ROLLER"];
  const instrumentNames = ["Fog-Horn", "Reed Pipe", "Buoy Bell", "Tin Whistle"];
  interface BeatNote {
    lane: number;
    y: number;
    hit: boolean;
    missed: boolean;
  }
  const notes: BeatNote[] = [];
  for (let i = 0; i < 12; i++) {
    notes.push({ lane: rng.int(0, 3), y: 0.1 - i * 0.14, hit: false, missed: false });
  }
  let hits = 0;
  let strayInstruments = 0;
  let lastFlashLane = -1;
  let flashTimer = 0;

  const triggerLane = (lane: number, emitFoley: (cue: FoleyCue) => void) => {
    lastFlashLane = lane;
    flashTimer = 0.2;
    const candidate = notes.find((n) => !n.hit && !n.missed && n.lane === lane && Math.abs(n.y - 0.74) < 0.18);
    if (candidate) {
      candidate.hit = true;
      hits += 1;
      emitFoley("press");
    } else {
      // Off-beat taps also coax a quiet stray instrument rather than punishing the player.
      strayInstruments = Math.min(8, strayInstruments + 1);
      emitFoley("bloom");
    }
  };

  return {
    id: "choir_of_machines",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      flashTimer = Math.max(0, flashTimer - dt);
      for (const n of notes) {
        if (n.hit || n.missed) continue;
        n.y += dt * 0.24;
        if (n.y > 0.86) {
          n.missed = true;
          strayInstruments = Math.min(8, strayInstruments + 1);
          emitFoley("bloom");
        }
      }
      if (input.lanePressed >= 0 && input.lanePressed < 4) {
        triggerLane(input.lanePressed, emitFoley);
      } else if (input.primaryPressed) {
        const nearest = notes.find((n) => !n.hit && !n.missed && n.y > 0.55);
        triggerLane(nearest ? nearest.lane : 0, emitFoley);
      } else if (input.clicked) {
        // Exact nearest lane center matching emitted note centers (0.215 + i * 0.18)
        let bestLane = 0;
        let bestDist = Infinity;
        for (let i = 0; i < 4; i++) {
          const d = Math.abs(input.clickX - (0.215 + i * 0.18));
          if (d < bestDist) {
            bestDist = d;
            bestLane = i;
          }
        }
        triggerLane(bestLane, emitFoley);
      }
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId.startsWith("lane_")) {
        triggerLane(Number(actionId.slice(5)), emitFoley);
      } else if (actionId === "let_choir_bloom") {
        for (const n of notes) {
          if (!n.hit && !n.missed) {
            n.missed = true;
            strayInstruments = Math.min(8, strayInstruments + 1);
          }
        }
        emitFoley("bloom");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      for (const n of notes) {
        if (stance === "honest") {
          n.missed = true;
          strayInstruments = Math.min(8, strayInstruments + 1);
        } else {
          n.hit = true;
          hits += 1;
        }
      }
      emitFoley(stance === "honest" ? "bloom" : "press");
    },
    snapshot(): SceneSnapshot {
      const done = notes.filter((n) => n.hit || n.missed).length;
      const emotion: EmotionalState = strayInstruments >= 3 ? "grounded" : "overbooked";
      const primitives: DrawPrimitive[] = [
        { kind: "line", x1: 0.12, y1: 0.74, x2: 0.88, y2: 0.74, tone: "accent", width: 3, alpha: 0.85 },
      ];
      for (let i = 0; i < 4; i++) {
        const x = 0.14 + i * 0.18;
        primitives.push({
          kind: "rect",
          x,
          y: 0.18,
          w: 0.15,
          h: 0.68,
          fill: lastFlashLane === i && flashTimer > 0 ? "accent" : "paper",
          alpha: lastFlashLane === i && flashTimer > 0 ? 0.5 : 0.45,
          stroke: true,
          label: laneNames[i]!,
        });
      }
      for (const n of notes) {
        if (n.hit || n.missed || n.y < 0.15) continue;
        primitives.push({
          kind: "circle",
          x: 0.215 + n.lane * 0.18,
          y: n.y,
          r: 0.032,
          fill: "ink",
          alpha: 0.88,
          stroke: true,
        });
      }
      for (let s = 0; s < strayInstruments; s++) {
        const x = 0.18 + (s % 4) * 0.2;
        const y = 0.28 + Math.floor(s / 4) * 0.18;
        primitives.push({
          kind: "wash_bloom",
          x,
          y,
          r: 0.09,
          tone: "secondary",
          alpha: 0.42,
        });
        primitives.push({
          kind: "text",
          x,
          y,
          text: instrumentNames[s % instrumentNames.length]!,
          size: "sm",
          align: "center",
          tone: "accent",
        });
      }
      return {
        id: "choir_of_machines",
        progress: done / notes.length,
        readyToResolve: done >= 4,
        chapterComplete: done >= 6,
        goalCurrent: Math.min(6, done),
        goalTarget: 6,
        suggestedChoiceId: strayInstruments >= 3 ? "embrace_choir" : "drill_perfection",
        liveEmotion: emotion,
        statusLine:
          strayInstruments > 0
            ? `${hits} crisp strokes · ${strayInstruments} unexpected instrument${strayInstruments === 1 ? "" : "s"} harmonizing in the iron.`
            : `${hits} strict beats struck. The rollers keep rigid 4/4 time.`,
        meters: [
          { label: "Print Run", value: done / notes.length, display: `${done}/${notes.length}`, tone: "ink" },
          { label: "Stray Choir", value: strayInstruments / 8, display: `${strayInstruments} voices`, tone: "accent" },
        ],
        buttons: [
          { id: "lane_0", label: "Press (A)" },
          { id: "lane_1", label: "Folder (S)" },
          { id: "lane_2", label: "Guillotine (D)" },
          { id: "lane_3", label: "Roller (F)" },
          { id: "let_choir_bloom", label: "Let Stray Choir Finish", emphasis: "primary" },
        ],
        liveDialogue: SCENE_NARRATIVE.choir_of_machines.dialogue,
        primitives,
        bloomFocus: [0.5, 0.56],
        targetHint: [
          0.215 +
            (notes.find((n) => !n.hit && !n.missed && n.y > 0.25)?.lane ?? 1) * 0.18,
          0.74,
        ],
        interactionKind: "tap",
        audioHints: {
          strayVoices: strayInstruments,
        },
      };
    },
  };
}

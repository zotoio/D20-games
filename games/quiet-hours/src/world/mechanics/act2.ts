import type { SeededRng } from "@demos/core";
import { clamp } from "@demos/core";
import { SCENE_NARRATIVE } from "../../narrative/index.ts";
import type { NarrativeState } from "../narrative.ts";
import type { DrawPrimitive, FoleyCue, SceneInput, SceneSim, SceneSnapshot } from "../types.ts";

/** 5. Misheard Street — Toggle between Misheard and Real terrace verses to reshape Salt Terrace. */
export function createMisheardStreet(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const verses = [
    { misheard: "“Hold the lantern by the pier”", real: "“Leave the ledger on the stair”" },
    { misheard: "“Gold brass gutters catch the foam”", real: "“Salt rust splits the mortar seam”" },
    { misheard: "“Nobody waits behind the glass”", real: "“Nora leaves the porch latch stiff”" },
  ];
  const isReal = [false, false, false];
  let selected = 0;
  let flips = 0;
  let rippleAge = 1;

  const flip = (idx: number, emitFoley: (cue: FoleyCue) => void) => {
    const i = clamp(idx, 0, 2);
    isReal[i] = !isReal[i];
    selected = i;
    flips += 1;
    rippleAge = 0;
    emitFoley(isReal[i] ? "brass" : "brush");
  };

  return {
    id: "misheard_street",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      rippleAge = Math.min(1, rippleAge + dt * 1.4);
      if (input.clicked) {
        const idx = clamp(Math.floor((input.clickY - 0.12) / 0.17), 0, 2);
        flip(idx, emitFoley);
      }
      if (input.digitPressed >= 1 && input.digitPressed <= 3) flip(input.digitPressed - 1, emitFoley);
      if (input.primaryPressed) flip(selected, emitFoley);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "toggle_0") flip(0, emitFoley);
      if (actionId === "toggle_1") flip(1, emitFoley);
      if (actionId === "toggle_2") flip(2, emitFoley);
      if (actionId === "all_real") {
        isReal[0] = true;
        isReal[1] = true;
        isReal[2] = true;
        flips += 3;
        rippleAge = 0;
        emitFoley("bloom");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      const val = stance === "honest";
      isReal[0] = val;
      isReal[1] = val;
      isReal[2] = val;
      flips = 3;
      emitFoley("brass");
    },
    snapshot(): SceneSnapshot {
      const realCount = isReal.filter(Boolean).length;
      const primitives: DrawPrimitive[] = [];
      for (let i = 0; i < 3; i++) {
        const y = 0.16 + i * 0.15;
        primitives.push({
          kind: "rect",
          x: 0.12,
          y,
          w: 0.76,
          h: 0.12,
          fill: isReal[i] ? "paper" : "wash",
          alpha: 0.85,
          stroke: true,
          dashed: !isReal[i],
          active: selected === i,
          label: isReal[i] ? `REAL VERSE: ${verses[i]!.real}` : `MISHEARD: ${verses[i]!.misheard}`,
        });
      }
      // Terrace silhouettes morph below based on each verse.
      for (let i = 0; i < 3; i++) {
        const x = 0.18 + i * 0.25;
        primitives.push({
          kind: "rect",
          x,
          y: 0.65,
          w: 0.18,
          h: 0.22,
          fill: isReal[i] ? "ink" : "wash2",
          alpha: isReal[i] ? 0.28 : 0.48,
          stroke: true,
          label: isReal[i] ? ["LEDGER", "SALT STONE", "NORA'S DOOR"][i]! : ["GILDED BUOY", "BRASS PIPE", "FROSTED GLASS"][i]!,
        });
      }
      if (rippleAge < 1) {
        primitives.push({ kind: "ripple", x: 0.5, y: 0.22 + selected * 0.15, r: 0.06 + rippleAge * 0.25, alpha: 1 - rippleAge, tone: "accent" });
      }
      const nextVerse = isReal.findIndex((v) => !v);
      return {
        id: "misheard_street",
        progress: Math.min(1, flips / 3),
        readyToResolve: flips >= 1,
        chapterComplete: realCount === 3,
        goalCurrent: realCount,
        goalTarget: 3,
        suggestedChoiceId: realCount >= 2 ? "sing_real_street" : "keep_misheard_charm",
        liveEmotion: realCount >= 2 ? "unspoken_storm" : "dissociated",
        statusLine: `${realCount}/3 verses set to the real coastal ballad. Both streets tug at the mortar.`,
        meters: [{ label: "Real Street", value: realCount / 3, display: `${realCount}/3 verses`, tone: realCount >= 2 ? "accent" : "ink" }],
        buttons: [
          { id: "toggle_0", label: "Flip Verse 1" },
          { id: "toggle_1", label: "Flip Verse 2" },
          { id: "toggle_2", label: "Flip Verse 3" },
          { id: "all_real", label: "Hold All Real Verses", emphasis: "primary" },
        ],
        liveDialogue: SCENE_NARRATIVE.misheard_street.dialogue,
        primitives,
        bloomFocus: [0.5, 0.72],
        targetHint: [0.27 + (nextVerse >= 0 ? nextVerse : selected) * 0.23, 0.32],
        interactionKind: "tap",
      };
    },
  };
}

/** 6. Wrong Lyric Weather — Sky obeys the terrace chorus; clear the storm or intentionally flood the lane for the cellar key. */
export function createWrongLyricWeather(_rng: SeededRng, _state: NarrativeState): SceneSim {
  // 0 = Clear, 1 = Misheard Squall, 2 = Flood Chorus
  const chorus = [1, 1, 1];
  const labels = [
    ["“Dry wind over slate”", "“Cold mist round the grate”", "“Pour the channel up the lane”"],
    ["“Keep the gutter low”", "“Cloud hangs on the row”", "“Lift the iron cellar lid”"],
    ["“Sun dries every boot”", "“Drizzle down the chute”", "“Float the brass tag to the step”"],
  ];
  let floodLevel = 0.28;
  let changes = 0;

  const cycle = (i: number, emitFoley: (cue: FoleyCue) => void) => {
    const idx = clamp(i, 0, 2);
    chorus[idx] = (chorus[idx]! + 1) % 3;
    changes += 1;
    emitFoley(chorus[idx] === 2 ? "rain" : "water");
  };

  return {
    id: "wrong_lyric_weather",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.clicked) {
        const idx = clamp(Math.floor((input.clickY - 0.12) / 0.16), 0, 2);
        cycle(idx, emitFoley);
      }
      if (input.primaryPressed) cycle(changes % 3, emitFoley);
      const stormScore = chorus.reduce((sum, v) => sum + v, 0) / 6;
      floodLevel += (stormScore - floodLevel) * Math.min(1, dt * 3.2);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId.startsWith("line_")) cycle(Number(actionId.slice(5)), emitFoley);
      if (actionId === "clear_all") {
        chorus[0] = 0;
        chorus[1] = 0;
        chorus[2] = 0;
        changes += 2;
        emitFoley("bloom");
      }
      if (actionId === "flood_all") {
        chorus[0] = 2;
        chorus[1] = 2;
        chorus[2] = 2;
        changes += 2;
        emitFoley("rain");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      const target = stance === "honest" ? 0 : 2;
      chorus[0] = target;
      chorus[1] = target;
      chorus[2] = target;
      floodLevel = target / 2;
      changes = 3;
      emitFoley(stance === "honest" ? "bloom" : "rain");
    },
    snapshot(): SceneSnapshot {
      const clear = floodLevel < 0.25;
      const keyFloated = floodLevel > 0.72;
      const waterY = 0.88 - floodLevel * 0.26;
      const primitives: DrawPrimitive[] = [];
      for (let i = 0; i < 3; i++) {
        const mode = chorus[i]!;
        primitives.push({
          kind: "rect",
          x: 0.14,
          y: 0.16 + i * 0.14,
          w: 0.72,
          h: 0.11,
          fill: mode === 0 ? "accent" : mode === 2 ? "danger" : "wash",
          alpha: 0.55,
          stroke: true,
          label: `${["CLEAR", "SQUALL", "FLOOD"][mode]!}: ${labels[i]![mode]!}`,
        });
      }
      primitives.push({
        kind: "rect",
        x: 0.08,
        y: waterY,
        w: 0.84,
        h: 0.9 - waterY,
        fill: keyFloated ? "danger" : "wash",
        alpha: 0.55,
        stroke: true,
        label: keyFloated ? "LANE FLOODED — CELLAR KEY AFLOAT" : "TERRACE GUTTER",
      });
      primitives.push({
        kind: "circle",
        x: 0.72,
        y: Math.min(0.84, waterY + 0.03),
        r: 0.034,
        fill: keyFloated ? "accent" : "ink",
        alpha: keyFloated ? 0.95 : 0.45,
        stroke: true,
        label: "KEY",
      });
      const clearedClouds = chorus.filter((m) => m === 0).length;
      return {
        id: "wrong_lyric_weather",
        progress: Math.min(1, changes / 2),
        readyToResolve: changes >= 1,
        chapterComplete: clear || keyFloated,
        goalCurrent: keyFloated ? 3 : clearedClouds,
        goalTarget: 3,
        suggestedChoiceId: keyFloated ? "flood_for_cellar" : "clear_the_squall",
        liveEmotion: clear ? "grounded" : "unspoken_storm",
        statusLine: keyFloated
          ? "Rainwater fills the gutter — Father's brass cellar key bobs right up to Mara's boot."
          : clear
            ? "The chorus settles. Rain thins off the Salt Terrace slates."
            : "Ochre squall over the roofs. Cycle lines to clear the air or flood the grate.",
        meters: [
          { label: "Rain & Flood", value: floodLevel, display: `${Math.round(floodLevel * 100)}%`, tone: keyFloated ? "warn" : "accent" },
        ],
        buttons: [
          { id: "line_0", label: "Cycle Line 1" },
          { id: "line_1", label: "Cycle Line 2" },
          { id: "clear_all", label: "Correct All (Clear Sky)", emphasis: "primary" },
          { id: "flood_all", label: "Flood Lane for Key", emphasis: "warn" },
        ],
        liveDialogue: SCENE_NARRATIVE.wrong_lyric_weather.dialogue,
        primitives,
        bloomFocus: [0.72, waterY],
        targetHint: [0.5, 0.28 + Math.max(0, chorus.findIndex((m) => m !== 0)) * 0.11],
        interactionKind: "tap",
        rainOverride: floodLevel,
      };
    },
  };
}

/** 7. Peeled Number — Peel and swap brass numerals 14, 15, 16 so houses trade interiors & debts. */
export function createPeeledNumber(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const plates: [string, string, string] = ["14", "15", "16"];
  let heldIndex: number | null = null;
  let swaps = 0;

  const interiors: Record<string, string> = {
    "14": "Solis Hallway · Moulding Harbour Receipts",
    "15": "Mrs. Kemp's Parlour · Lavender & Quiet Tea",
    "16": "Empty Corner Flat · Rolled Dust Sheets",
  };

  const clickDoor = (idx: number, emitFoley: (cue: FoleyCue) => void) => {
    const i = clamp(idx, 0, 2);
    if (heldIndex === null) {
      heldIndex = i;
      emitFoley("brass");
    } else if (heldIndex === i) {
      heldIndex = null;
      emitFoley("brush");
    } else {
      const tmp = plates[heldIndex]!;
      plates[heldIndex] = plates[i]!;
      plates[i] = tmp;
      heldIndex = null;
      swaps += 1;
      emitFoley("brass");
    }
  };

  return {
    id: "peeled_number",
    step(_dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.clicked) {
        const idx = clamp(Math.floor((input.clickX - 0.08) / 0.28), 0, 2);
        clickDoor(idx, emitFoley);
      }
      if (input.digitPressed >= 1 && input.digitPressed <= 3) clickDoor(input.digitPressed - 1, emitFoley);
      if (input.primaryPressed) clickDoor(heldIndex === null ? 0 : (heldIndex + 1) % 3, emitFoley);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "swap_14_15") {
        const tmp = plates[0];
        plates[0] = plates[1];
        plates[1] = tmp;
        swaps += 1;
        heldIndex = null;
        emitFoley("brass");
      } else if (actionId === "restore_original") {
        plates[0] = "14";
        plates[1] = "15";
        plates[2] = "16";
        swaps += 1;
        heldIndex = null;
        emitFoley("bloom");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        plates[0] = "14";
        plates[1] = "15";
        plates[2] = "16";
      } else {
        plates[0] = "15";
        plates[1] = "14";
        plates[2] = "16";
      }
      swaps = 2;
      emitFoley("brass");
    },
    snapshot(): SceneSnapshot {
      const solisHome = plates[0] === "14";
      const primitives: DrawPrimitive[] = [];
      for (let i = 0; i < 3; i++) {
        const x = 0.1 + i * 0.27;
        const plate = plates[i]!;
        primitives.push({
          kind: "rect",
          x,
          y: 0.22,
          w: 0.24,
          h: 0.62,
          fill: i === 0 && !solisHome ? "wash2" : "paper",
          alpha: 0.88,
          stroke: true,
          active: heldIndex === i,
          label: `NO. ${plate}`,
          sublabel: i === 0 ? "Solis Porch" : i === 1 ? "Middle Door" : "Corner Door",
        });
        primitives.push({
          kind: "text",
          x: x + 0.12,
          y: 0.72,
          text: interiors[plate]!,
          size: "sm",
          align: "center",
          tone: "muted",
        });
      }
      return {
        id: "peeled_number",
        progress: swaps > 0 ? 1 : 0.35,
        readyToResolve: swaps >= 1,
        chapterComplete: swaps >= 1,
        goalCurrent: solisHome ? 1 : 0,
        goalTarget: 1,
        suggestedChoiceId: solisHome ? "restore_fourteen" : "swap_homes",
        liveEmotion: solisHome ? "grounded" : "dissociated",
        statusLine:
          heldIndex !== null
            ? `Holding brass '${plates[heldIndex]}' — click another door to trade interiors.`
            : solisHome
              ? "Brass 14 sits on the Solis door. The original hallway and debts remain yours."
              : `No. ${plates[0]} sits on the Solis porch — Mara borrowed ${interiors[plates[0]]!}.`,
        meters: [{ label: "Solis Porch Plate", value: solisHome ? 1 : 0.35, display: `No. ${plates[0]}`, tone: solisHome ? "accent" : "warn" }],
        buttons: [
          { id: "swap_14_15", label: "Peel & Swap 14 ↔ 15" },
          { id: "restore_original", label: "Press Brass 14 Back Home", emphasis: "primary", active: solisHome },
        ],
        liveDialogue: SCENE_NARRATIVE.peeled_number.dialogue,
        primitives,
        bloomFocus: [0.22 + (heldIndex ?? 0) * 0.27, 0.5],
        targetHint: [0.22 + (heldIndex === null ? 0 : (heldIndex + 1) % 3) * 0.27, 0.52],
        interactionKind: "tap",
      };
    },
  };
}

/** 8. One Digit — Edit one digit of postcode 4182 to relocate the terrace inland or over the sea-wall. */
export function createOneDigit(_rng: SeededRng, _state: NarrativeState): SceneSim {
  const digits = [4, 1, 8, 2];
  let selected = 2;
  let edited = false;

  const bump = (idx: number, delta: number, emitFoley: (cue: FoleyCue) => void) => {
    const i = clamp(idx, 0, 3);
    selected = i;
    digits[i] = (digits[i]! + delta + 10) % 10;
    edited = true;
    emitFoley(digits[3]! >= 8 ? "foghorn" : "brass");
  };

  return {
    id: "one_digit",
    step(_dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.clicked) {
        const idx = clamp(Math.floor((input.clickX - 0.14) / 0.18), 0, 3);
        bump(idx, input.clickY < 0.38 ? 1 : -1, emitFoley);
      }
      if (input.primaryPressed) bump(selected, 1, emitFoley);
      if (input.secondaryPressed) selected = (selected + 1) % 4;
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "inland_bakery") {
        digits[0] = 4;
        digits[1] = 1;
        digits[2] = 6;
        digits[3] = 2;
        edited = true;
        emitFoley("bloom");
      } else if (actionId === "sea_cliff") {
        digits[0] = 4;
        digits[1] = 1;
        digits[2] = 8;
        digits[3] = 9;
        edited = true;
        emitFoley("foghorn");
      } else if (actionId === "step_digit") {
        bump(selected, 1, emitFoley);
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        digits[2] = 6;
        digits[3] = 2;
      } else {
        digits[2] = 8;
        digits[3] = 9;
      }
      edited = true;
      emitFoley("brass");
    },
    snapshot(): SceneSnapshot {
      const code = digits.join("");
      const seaRisk = digits[3]! >= 8 || digits[2]! >= 9;
      const houseX = seaRisk ? 0.78 : clamp(0.28 + ((digits[2]! - 5) / 5) * 0.25 + ((digits[3]! - 2) / 10) * 0.2, 0.2, 0.78);
      const primitives: DrawPrimitive[] = [];
      for (let i = 0; i < 4; i++) {
        primitives.push({
          kind: "rect",
          x: 0.18 + i * 0.16,
          y: 0.18,
          w: 0.13,
          h: 0.24,
          fill: i === selected ? "accent" : "paper",
          alpha: i === selected ? 0.45 : 0.9,
          stroke: true,
          active: i === selected,
          label: String(digits[i]),
          sublabel: ["REG", "ZONE", "ROW", "CLIFF"][i]!,
        });
      }
      primitives.push({ kind: "rect", x: 0.08, y: 0.68, w: 0.64, h: 0.18, fill: "wash", alpha: 0.45, stroke: true, label: "BAKERY ROW · SOLID CHALK" });
      primitives.push({ kind: "rect", x: 0.72, y: 0.72, w: 0.2, h: 0.16, fill: "danger", alpha: 0.45, stroke: true, dashed: true, label: "TIDE DROP" });
      primitives.push({
        kind: "rect",
        x: houseX - 0.08,
        y: seaRisk ? 0.56 : 0.52,
        w: 0.16,
        h: 0.16,
        fill: seaRisk ? "danger" : "accent",
        alpha: 0.65,
        stroke: true,
        label: `NO. 14`,
        sublabel: code,
      });
      return {
        id: "one_digit",
        progress: edited ? 1 : 0.25,
        readyToResolve: edited,
        chapterComplete: edited,
        goalCurrent: edited ? 1 : 0,
        goalTarget: 1,
        suggestedChoiceId: seaRisk ? "edge_of_sea" : "steady_postcode",
        liveEmotion: seaRisk ? "unspoken_storm" : "grounded",
        statusLine: seaRisk
          ? `Postcode ${code} tilts No. 14 over the tide-wall — gravel slides into the surf!`
          : `Postcode ${code} steadies the terrace inland near the warm bakery ovens.`,
        meters: [{ label: "Cliff Margin", value: seaRisk ? 0.15 : 0.88, display: code, tone: seaRisk ? "warn" : "accent" }],
        buttons: [
          { id: "step_digit", label: "Turn Selected Tumbler (Space)" },
          { id: "inland_bakery", label: "Dial 4162 (Inland)", emphasis: "primary", active: !seaRisk },
          { id: "sea_cliff", label: "Dial 4189 (Cliff Edge)", emphasis: "warn", active: seaRisk },
        ],
        liveDialogue: SCENE_NARRATIVE.one_digit.dialogue,
        primitives,
        bloomFocus: [houseX, 0.58],
        targetHint: [0.245 + selected * 0.16, 0.3],
        interactionKind: "dial",
      };
    },
  };
}

/** 9. The Missing Stair — Play as the gap on step 4; choose who finally notices you and opens the attic. */
export function createMissingStair(_rng: SeededRng, _state: NarrativeState): SceneSim {
  let gapX = 0.5;
  let walkerT = 0.15;
  let walkerKind: "nora" | "clerk" = "nora";
  let caughtWho: "nora" | "clerk" | null = null;
  let creakPulse = 0;

  const tryCreak = (emitFoley: (cue: FoleyCue) => void) => {
    creakPulse = 1;
    emitFoley("creak");
    if (Math.abs(walkerT - 0.52) < 0.26) {
      caughtWho = walkerKind;
      emitFoley("bloom");
    }
  };

  return {
    id: "missing_stair",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      creakPulse = Math.max(0, creakPulse - dt * 2.2);
      gapX = clamp(gapX + input.moveX * dt * 0.45, 0.34, 0.66);
      walkerT += dt * 0.22;
      if (walkerT > 0.92) {
        walkerT = 0.12;
        walkerKind = walkerKind === "nora" ? "clerk" : "nora";
      }
      if (input.clicked) {
        gapX = clamp(input.clickX, 0.34, 0.66);
        tryCreak(emitFoley);
      }
      if (input.primaryPressed) tryCreak(emitFoley);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "creak_now") tryCreak(emitFoley);
      if (actionId === "catch_nora") {
        walkerKind = "nora";
        walkerT = 0.52;
        caughtWho = "nora";
        creakPulse = 1;
        emitFoley("creak");
      }
      if (actionId === "catch_clerk") {
        walkerKind = "clerk";
        walkerT = 0.52;
        caughtWho = "clerk";
        creakPulse = 1;
        emitFoley("creak");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      caughtWho = stance === "honest" ? "nora" : "clerk";
      emitFoley("creak");
    },
    snapshot(): SceneSnapshot {
      const primitives: DrawPrimitive[] = [];
      for (let step = 0; step < 7; step++) {
        const x = 0.14 + step * 0.1;
        const y = 0.72 - step * 0.08;
        const isGap = step === 3;
        primitives.push({
          kind: "rect",
          x,
          y,
          w: 0.1,
          h: 0.05,
          fill: isGap ? "void" : "ink",
          alpha: isGap ? 0.3 + creakPulse * 0.45 : 0.7,
          stroke: true,
          dashed: isGap,
          label: isGap ? "STEP 4 (YOU)" : undefined,
        });
      }
      const wx = 0.16 + walkerT * 0.68;
      const wy = 0.66 - walkerT * 0.52;
      primitives.push({
        kind: "circle",
        x: wx,
        y: wy,
        r: 0.042,
        fill: walkerKind === "nora" ? "accent" : "wash2",
        alpha: 0.9,
        stroke: true,
        label: walkerKind === "nora" ? "NORA" : "INSPECTOR",
      });
      primitives.push({
        kind: "rect",
        x: 0.38,
        y: 0.74,
        w: 0.26,
        h: 0.14,
        fill: caughtWho ? "accent" : "paper",
        alpha: caughtWho ? 0.55 : 0.35,
        stroke: true,
        dashed: !caughtWho,
        label: caughtWho ? `ATTIC OPEN (${caughtWho.toUpperCase()})` : "FORGOTTEN ATTIC",
      });
      if (creakPulse > 0) {
        primitives.push({ kind: "ripple", x: 0.49, y: 0.5, r: 0.04 + (1 - creakPulse) * 0.18, alpha: creakPulse, tone: "accent" });
      }
      return {
        id: "missing_stair",
        progress: caughtWho ? 1 : 0.3,
        readyToResolve: caughtWho !== null,
        chapterComplete: caughtWho !== null,
        goalCurrent: caughtWho ? 1 : 0,
        goalTarget: 1,
        suggestedChoiceId: caughtWho === "nora" ? "let_nora_notice" : "only_strangers_fall",
        liveEmotion: caughtWho === "nora" ? "grounded" : "unspoken_storm",
        statusLine:
          caughtWho === "nora"
            ? "Nora stops mid-stride on step 4 and pulls the attic latch open."
            : caughtWho === "clerk"
              ? "The county inspector tumbles into the attic while Nora glides cleanly over you."
              : `Step 4 waits in shadow. ${walkerKind === "nora" ? "Nora" : "The inspector"} approaches — press Space to creak.`,
        meters: [{ label: "Attic Latch", value: caughtWho ? 1 : 0.15, display: caughtWho ? "Unbolted" : "Hidden", tone: caughtWho === "nora" ? "accent" : "ink" }],
        buttons: [
          { id: "creak_now", label: "Creak Aloud (Space)", emphasis: "primary" },
          { id: "catch_nora", label: "Catch Nora's Boot", active: caughtWho === "nora" },
          { id: "catch_clerk", label: "Drop the Inspector", active: caughtWho === "clerk" },
        ],
        liveDialogue: SCENE_NARRATIVE.missing_stair.dialogue,
        primitives,
        bloomFocus: [0.49, 0.54],
        targetHint: [0.49, 0.5],
        interactionKind: "tap",
      };
    },
  };
}

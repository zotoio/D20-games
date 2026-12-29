import type { SeededRng } from "@demos/core";
import { clamp } from "@demos/core";
import { SCENE_NARRATIVE } from "../../narrative/index.ts";
import type { NarrativeState } from "../narrative.ts";
import type { DrawPrimitive, FoleyCue, SceneInput, SceneSim, SceneSnapshot } from "../types.ts";

/** 14. Salt and Silence — Finite jar of voice (100); speaking grows salt-reeds or wakes the Quiet-Drinker. */
export function createSaltAndSilence(_rng: SeededRng, _state: NarrativeState): SceneSim {
  let voice = 100;
  let maraX = 0.14;
  let drinkerX = 0.04;
  let drinkerAwake = false;
  const reeds: { x: number; h: number }[] = [{ x: 0.2, h: 0.08 }];
  let ripples: { x: number; r: number; alpha: number }[] = [];

  const speak = (loud: boolean, emitFoley: (cue: FoleyCue) => void) => {
    const cost = loud ? 32 : 14;
    if (voice <= 0) return;
    voice = Math.max(0, voice - cost);
    reeds.push({ x: clamp(maraX + 0.12, 0.18, 0.86), h: loud ? 0.15 : 0.1 });
    ripples.push({ x: maraX, r: 0.03, alpha: 1 });
    maraX = clamp(maraX + (loud ? 0.18 : 0.15), 0.12, 0.88);
    if (voice < 45 || loud) drinkerAwake = true;
    emitFoley(loud ? "foghorn" : "echo");
  };

  return {
    id: "salt_and_silence",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.moveX !== 0) {
        const furthestReed = reeds.reduce((m, r) => Math.max(m, r.x), 0.2);
        maraX = clamp(maraX + input.moveX * dt * 0.28, 0.12, Math.min(0.88, furthestReed + 0.08));
      }
      if (input.clicked) {
        speak(false, emitFoley);
      }
      if (input.primaryPressed) speak(false, emitFoley);
      if (drinkerAwake) {
        drinkerX = clamp(drinkerX + dt * 0.06, 0.04, maraX - 0.08);
      }
      ripples = ripples
        .map((r) => ({ ...r, r: r.r + dt * 0.22, alpha: r.alpha - dt * 0.8 }))
        .filter((r) => r.alpha > 0.02);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "speak_quiet") speak(false, emitFoley);
      if (actionId === "spend_all") {
        speak(true, emitFoley);
        speak(true, emitFoley);
        speak(true, emitFoley);
        maraX = 0.86;
      }
      if (actionId === "cross_quietly") {
        voice = 58;
        maraX = 0.86;
        drinkerAwake = false;
        reeds.push({ x: 0.42, h: 0.1 }, { x: 0.64, h: 0.1 }, { x: 0.82, h: 0.1 });
        emitFoley("bloom");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        voice = 58;
        maraX = 0.86;
        drinkerAwake = false;
        emitFoley("bloom");
      } else {
        voice = 8;
        maraX = 0.86;
        drinkerAwake = true;
        drinkerX = 0.72;
        emitFoley("foghorn");
      }
    },
    snapshot(): SceneSnapshot {
      const arrived = maraX >= 0.82;
      const primitives: DrawPrimitive[] = [
        { kind: "rect", x: 0.06, y: 0.62, w: 0.88, h: 0.2, fill: "wash", alpha: 0.35, stroke: true, label: "OUTER SALT FLATS" },
        { kind: "rect", x: 0.82, y: 0.36, w: 0.12, h: 0.26, fill: arrived ? "accent" : "paper", alpha: 0.82, stroke: true, label: "CALUM" },
        ...reeds.map(
          (r): DrawPrimitive => ({
            kind: "line",
            x1: r.x,
            y1: 0.62,
            x2: r.x,
            y2: 0.62 - r.h,
            tone: "accent",
            width: 3,
          }),
        ),
        ...ripples.map(
          (r): DrawPrimitive => ({
            kind: "ripple",
            x: r.x,
            y: 0.56,
            r: r.r,
            alpha: r.alpha,
            tone: drinkerAwake ? "danger" : "accent",
          }),
        ),
        { kind: "circle", x: maraX, y: 0.56, r: 0.036, fill: "ink", alpha: 0.9, stroke: true, label: "MARA" },
        ...(drinkerAwake
          ? ([{ kind: "circle", x: drinkerX, y: 0.58, r: 0.055, fill: "danger", alpha: 0.55, stroke: true, dashed: true, label: "QUIET-DRINKER" }] satisfies DrawPrimitive[])
          : []),
      ];
      return {
        id: "salt_and_silence",
        progress: clamp((maraX - 0.14) / 0.7, 0, 1),
        readyToResolve: arrived || voice <= 15,
        chapterComplete: arrived,
        goalCurrent: Math.round(clamp((maraX - 0.14) / 0.7, 0, 1) * 3),
        goalTarget: 3,
        playerPos: [maraX, 0.56],
        suggestedChoiceId: !drinkerAwake && voice >= 35 ? "measured_voice" : "empty_the_well",
        liveEmotion: drinkerAwake ? "unspoken_storm" : arrived ? "grounded" : "dissociated",
        statusLine: drinkerAwake
          ? `Voice jar at ${voice}/100 — the Quiet-Drinker stirs in the brine behind you.`
          : arrived
            ? `Reached Calum's lantern with ${voice}/100 voice still stoppered in the jar.`
            : `Voice jar: ${voice}/100. Press Space to speak a quiet syllable and grow stepping salt-reeds.`,
        meters: [
          { label: "Voice Jar", value: voice / 100, display: `${voice}/100`, tone: voice < 40 ? "warn" : "accent" },
          { label: "Flats Crossed", value: clamp((maraX - 0.14) / 0.7, 0, 1), display: `${Math.round(clamp((maraX - 0.14) / 0.7, 0, 1) * 100)}%`, tone: "ink" },
        ],
        buttons: [
          { id: "speak_quiet", label: "Speak Quietly (-14 Voice, Space)", emphasis: "primary" },
          { id: "cross_quietly", label: "Step Quietly to Boathouse" },
          { id: "spend_all", label: "Pour Out Whole Jar", emphasis: "warn" },
        ],
        liveDialogue: SCENE_NARRATIVE.salt_and_silence.dialogue,
        primitives,
        bloomFocus: [maraX, 0.56],
        targetHint: [Math.min(0.88, maraX + 0.14), 0.56],
        interactionKind: "tap",
        audioHints: {
          voiceScarcity: clamp(1 - voice / 100, 0, 1),
          caveDepth: 0.45,
        },
      };
    },
  };
}

/** 15. Echo Cartographer — Shout in sea-caves to paint charcoal contour walls while evading echo-hunters. */
export function createEchoCartographer(_rng: SeededRng, _state: NarrativeState): SceneSim {
  let px = 0.2;
  let py = 0.54;
  const cairns = [
    { x: 0.36, y: 0.3, found: false },
    { x: 0.58, y: 0.68, found: false },
    { x: 0.8, y: 0.38, found: false },
  ];
  const hunters = [
    { x: 0.5, y: 0.24, tx: 0.5, ty: 0.24 },
    { x: 0.74, y: 0.74, tx: 0.74, ty: 0.74 },
  ];
  let rings: { x: number; y: number; r: number; alpha: number }[] = [];
  let shouts = 0;
  let edgedQuiet = false;

  const emitShout = (emitFoley: (cue: FoleyCue) => void) => {
    shouts += 1;
    rings.push({ x: px, y: py, r: 0.03, alpha: 1 });
    for (const c of cairns) {
      if (Math.hypot(c.x - px, c.y - py) < 0.44) c.found = true;
    }
    // Echo-hunters glide directly toward where Mara shouted!
    for (const h of hunters) {
      h.tx = px;
      h.ty = py;
    }
    emitFoley("echo");
  };

  return {
    id: "echo_cartographer",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      px = clamp(px + input.moveX * dt * 0.35, 0.1, 0.9);
      py = clamp(py + input.moveY * dt * 0.35, 0.18, 0.82);
      if (input.clicked) {
        px = clamp(input.clickX, 0.1, 0.9);
        py = clamp(input.clickY, 0.18, 0.82);
        emitShout(emitFoley);
      }
      if (input.primaryPressed) emitShout(emitFoley);

      for (const h of hunters) {
        const dx = h.tx - h.x;
        const dy = h.ty - h.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.01) {
          h.x += (dx / d) * Math.min(d, dt * 0.16);
          h.y += (dy / d) * Math.min(d, dt * 0.16);
        }
      }
      rings = rings
        .map((r) => ({ ...r, r: r.r + dt * 0.36, alpha: r.alpha - dt * 0.72 }))
        .filter((r) => r.alpha > 0.02);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "shout") emitShout(emitFoley);
      if (actionId === "chart_all") {
        for (const c of cairns) c.found = true;
        shouts = Math.max(shouts, 3);
        px = 0.82;
        py = 0.4;
        rings.push({ x: px, y: py, r: 0.08, alpha: 0.9 });
        emitFoley("echo");
      }
      if (actionId === "edge_quiet") {
        for (const c of cairns) c.found = false;
        px = 0.14;
        py = 0.76;
        edgedQuiet = true;
        emitFoley("brush");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        for (const c of cairns) c.found = true;
        shouts = 3;
        edgedQuiet = false;
        emitFoley("echo");
      } else {
        for (const c of cairns) c.found = false;
        shouts = 0;
        edgedQuiet = true;
        emitFoley("brush");
      }
    },
    snapshot(): SceneSnapshot {
      const foundCount = cairns.filter((c) => c.found).length;
      const primitives: DrawPrimitive[] = [
        { kind: "rect", x: 0.08, y: 0.16, w: 0.84, h: 0.68, fill: "ink", alpha: 0.22, stroke: true, label: "SALTMERE HEAD SEA-CAVES" },
        ...cairns.map(
          (c, i): DrawPrimitive => ({
            kind: "circle",
            x: c.x,
            y: c.y,
            r: 0.04,
            fill: c.found ? "accent" : "void",
            alpha: c.found ? 0.9 : 0.25,
            stroke: true,
            dashed: !c.found,
            label: c.found ? `CAIRN ${i + 1}` : "?",
          }),
        ),
        ...hunters.map(
          (h): DrawPrimitive => ({
            kind: "circle",
            x: h.x,
            y: h.y,
            r: 0.032,
            fill: "danger",
            alpha: 0.7,
            stroke: true,
            dashed: true,
            label: "HUNTER",
          }),
        ),
        ...rings.map(
          (r): DrawPrimitive => ({
            kind: "ripple",
            x: r.x,
            y: r.y,
            r: r.r,
            alpha: r.alpha,
            tone: "accent",
          }),
        ),
        { kind: "circle", x: px, y: py, r: 0.034, fill: "ink", alpha: 0.95, stroke: true, label: "MARA" },
      ];
      return {
        id: "echo_cartographer",
        progress: foundCount / 3,
        readyToResolve: foundCount >= 2 || shouts >= 1 || edgedQuiet,
        chapterComplete: foundCount === 3,
        goalCurrent: foundCount,
        goalTarget: 3,
        playerPos: [px, py],
        suggestedChoiceId: foundCount >= 2 ? "map_every_cairn" : "hug_the_dark",
        liveEmotion: foundCount === 3 ? "grounded" : "unspoken_storm",
        statusLine: `${foundCount}/3 drowned cairns charted. Shout (Space) paints chalk walls — then step clear of hunters.`,
        meters: [{ label: "Cairns Mapped", value: foundCount / 3, display: `${foundCount}/3 cairns`, tone: foundCount === 3 ? "accent" : "ink" }],
        buttons: [
          { id: "shout", label: "Shout Echo Pulse (Space)", emphasis: "primary" },
          { id: "chart_all", label: "Complete Cave Survey" },
          { id: "edge_quiet", label: "Slip Out Silently" },
        ],
        liveDialogue: SCENE_NARRATIVE.echo_cartographer.dialogue,
        primitives,
        bloomFocus: [px, py],
        targetHint: (() => {
          const next = cairns.find((c) => !c.found);
          return next ? [next.x, next.y] : [px, py];
        })(),
        interactionKind: "tap",
        audioHints: {
          voiceScarcity: clamp(shouts / 4, 0, 1),
          caveDepth: 1.0,
        },
      };
    },
  };
}

/** 16. Tide Ledger — Balance Saltmere's ocean account (Herring, Salt, Salvage); over-drawing causes storm surge. */
export function createTideLedger(_rng: SeededRng, _state: NarrativeState): SceneSim {
  // Start over-drawn (-5 net debt) so the sea is surging.
  const rows = [
    { name: "HERRING CRATES", drawn: 6, owed: 4 },
    { name: "SALT PANS", drawn: 5, owed: 3 },
    { name: "DRIFT SALVAGE", drawn: 4, owed: 3 },
  ];
  let selected = 0;
  let edits = 0;
  let surgeLevel = 0.72;

  const adjust = (idx: number, delta: number, emitFoley: (cue: FoleyCue) => void) => {
    const r = rows[clamp(idx, 0, 2)]!;
    r.drawn = clamp(r.drawn + delta, 0, 9);
    edits += 1;
    emitFoley(delta < 0 ? "water" : "brass");
  };

  return {
    id: "tide_ledger",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.clicked) {
        // Exact nearest ledger row center matching emitted rows (y = 0.22 + i*0.17, h = 0.13 => centers 0.285, 0.455, 0.625)
        let bestRow = 0;
        let bestDist = Infinity;
        for (let i = 0; i < 3; i++) {
          const cy = 0.22 + i * 0.17 + 0.065;
          const d = Math.abs(input.clickY - cy);
          if (d < bestDist) {
            bestDist = d;
            bestRow = i;
          }
        }
        selected = bestRow;
        adjust(bestRow, input.clickX < 0.54 ? -1 : 1, emitFoley);
      }
      if (input.primaryPressed) adjust(selected, -1, emitFoley);
      if (input.secondaryPressed) selected = (selected + 1) % 3;

      const netBalance = rows.reduce((s, r) => s + (r.owed - r.drawn), 0);
      const targetSurge = netBalance >= 0 ? 0.15 : clamp(0.35 + Math.abs(netBalance) * 0.12, 0.2, 0.95);
      surgeLevel += (targetSurge - surgeLevel) * Math.min(1, dt * 3);
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "return_one") adjust(selected, -1, emitFoley);
      if (actionId === "balance_all") {
        for (const r of rows) r.drawn = r.owed;
        edits += 3;
        emitFoley("bloom");
      }
      if (actionId === "overdraw") {
        for (const r of rows) r.drawn = r.owed + 2;
        edits += 2;
        emitFoley("foghorn");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      for (const r of rows) r.drawn = stance === "honest" ? r.owed : r.owed + 2;
      edits = 3;
      emitFoley(stance === "honest" ? "bloom" : "foghorn");
    },
    snapshot(): SceneSnapshot {
      const net = rows.reduce((s, r) => s + (r.owed - r.drawn), 0);
      const balanced = net >= 0;
      const primitives: DrawPrimitive[] = [
        { kind: "text", x: 0.5, y: 0.13, text: "SALTMERE TIDE LEDGER · DOUBLE-ENTRY BAY ACCOUNT", size: "md", align: "center", tone: "muted" },
      ];
      rows.forEach((r, i) => {
        const y = 0.22 + i * 0.17;
        const diff = r.owed - r.drawn;
        primitives.push({
          kind: "rect",
          x: 0.12,
          y,
          w: 0.76,
          h: 0.13,
          fill: diff < 0 ? "danger" : "paper",
          alpha: diff < 0 ? 0.35 : 0.85,
          stroke: true,
          active: i === selected,
          label: `${r.name}: TAKEN ${r.drawn} / SEA OWES ${r.owed}`,
          sublabel: diff < 0 ? `DEBT ${diff}` : "SQUARE",
        });
      });
      const tideY = 0.88 - surgeLevel * 0.16;
      primitives.push({
        kind: "rect",
        x: 0.08,
        y: tideY,
        w: 0.84,
        h: 0.9 - tideY,
        fill: balanced ? "accent" : "danger",
        alpha: 0.45,
        stroke: true,
        label: balanced ? "CALM HARBOUR TIDE" : `STORM SURGE · RED DEFICIT (${net})`,
      });
      return {
        id: "tide_ledger",
        progress: balanced ? 1 : clamp((net + 5) / 5, 0.1, 0.9),
        readyToResolve: edits >= 1,
        chapterComplete: balanced,
        goalCurrent: rows.filter((r) => r.owed - r.drawn >= 0).length,
        goalTarget: 3,
        suggestedChoiceId: balanced ? "settle_the_ledger" : "defer_the_debt",
        liveEmotion: balanced ? "grounded" : "unspoken_storm",
        statusLine: balanced
          ? "Net sea balance sits square at 0. The harbour surge drops away from the slipway."
          : `Saltmere owes the bay ${Math.abs(net)} unit(s) — red ochre bleeds down the folio as waves mount.`,
        meters: [
          { label: "Bay Balance", value: clamp((net + 6) / 6, 0, 1), display: net >= 0 ? `+${net} square` : `${net} owed`, tone: balanced ? "accent" : "warn" },
        ],
        buttons: [
          { id: "return_one", label: "Return 1 Unit on Row (Space)" },
          { id: "balance_all", label: "Square All Columns", emphasis: "primary", active: balanced },
          { id: "overdraw", label: "Over-Draw for Winter", emphasis: "warn", active: !balanced },
        ],
        liveDialogue: SCENE_NARRATIVE.tide_ledger.dialogue,
        primitives,
        bloomFocus: [0.5, tideY],
        targetHint: (() => {
          const debtIdx = rows.findIndex((r) => r.owed - r.drawn < 0);
          const idx = debtIdx >= 0 ? debtIdx : selected;
          return [0.36, 0.22 + idx * 0.17 + 0.065];
        })(),
        interactionKind: "dial",
        rainOverride: balanced ? 0.05 : surgeLevel,
      };
    },
  };
}

/** 17. The Unreliable Lighthouse — Ships exist only while lit; save one ferry cleanly or strain the lens to hold all three. */
export function createUnreliableLighthouse(_rng: SeededRng, _state: NarrativeState): SceneSim {
  let beamAngle = -Math.PI * 0.5;
  let wideMode = false;
  let lampStrain = 0;
  const ships = [
    { name: "MAIL FERRY", angle: -Math.PI * 0.56, dist: 0.54, visibility: 0.8, progress: 0 },
    { name: "TRAWLER NORTH", angle: -Math.PI * 0.32, dist: 0.62, visibility: 0.2, progress: 0 },
    { name: "TRAWLER WEST", angle: -Math.PI * 0.76, dist: 0.6, visibility: 0.2, progress: 0 },
  ];

  return {
    id: "unreliable_lighthouse",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.primaryPressed) {
        wideMode = !wideMode;
        emitFoley("brass");
      }
      if (input.pointerDown || input.clicked || Math.hypot(input.pointerX - 0.5, input.pointerY - 0.5) > 0.04) {
        beamAngle = clamp(Math.atan2(input.pointerY - 0.82, input.pointerX - 0.5), -Math.PI * 0.88, -Math.PI * 0.12);
      } else if (input.moveX !== 0) {
        beamAngle = clamp(beamAngle + input.moveX * dt * 1.15, -Math.PI * 0.88, -Math.PI * 0.12);
      }

      const spread = wideMode ? 0.68 : 0.2;
      lampStrain = wideMode ? Math.min(1, lampStrain + dt * 0.22) : Math.max(0, lampStrain - dt * 0.3);

      for (const s of ships) {
        const lit = Math.abs(s.angle - beamAngle) <= spread;
        s.visibility = clamp(s.visibility + (lit ? dt * 1.8 : -dt * 0.9), 0.05, 1);
        if (lit) {
          s.progress = Math.min(1, s.progress + dt * (wideMode ? 0.16 : 0.34));
          s.dist = Math.max(0.24, s.dist - dt * (wideMode ? 0.03 : 0.08));
        }
      }
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "toggle_beam") {
        wideMode = !wideMode;
        emitFoley("brass");
      } else if (actionId === "guide_ferry") {
        wideMode = false;
        beamAngle = ships[0]!.angle;
        ships[0]!.visibility = 1;
        ships[0]!.progress = 1;
        ships[0]!.dist = 0.24;
        emitFoley("foghorn");
      } else if (actionId === "light_all") {
        wideMode = true;
        beamAngle = -Math.PI * 0.5;
        lampStrain = 0.88;
        for (const s of ships) {
          s.visibility = 0.95;
          s.progress = 0.65;
        }
        emitFoley("foghorn");
      }
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        wideMode = false;
        beamAngle = ships[0]!.angle;
        ships[0]!.progress = 1;
        ships[0]!.visibility = 1;
        lampStrain = 0.1;
      } else {
        wideMode = true;
        lampStrain = 0.92;
        for (const s of ships) {
          s.visibility = 0.95;
          s.progress = 0.6;
        }
      }
      emitFoley("foghorn");
    },
    snapshot(): SceneSnapshot {
      const ferryHome = ships[0]!.progress >= 0.85;
      const allLit = ships.every((s) => s.visibility > 0.7);
      const spread = wideMode ? 0.68 : 0.2;
      const primitives: DrawPrimitive[] = [
        { kind: "beam", ox: 0.5, oy: 0.82, angle: beamAngle, spread, length: 0.74, alpha: 0.42, hot: lampStrain > 0.6 },
        { kind: "circle", x: 0.5, y: 0.82, r: 0.048, fill: "ink", alpha: 0.92, stroke: true, label: "LANTERN" },
      ];
      for (const s of ships) {
        const sx = 0.5 + Math.cos(s.angle) * s.dist;
        const sy = 0.82 + Math.sin(s.angle) * s.dist;
        primitives.push({
          kind: "rect",
          x: sx - 0.07,
          y: sy - 0.035,
          w: 0.14,
          h: 0.07,
          fill: s.visibility > 0.6 ? "accent" : "wash",
          alpha: s.visibility,
          stroke: s.visibility > 0.35,
          dashed: s.visibility <= 0.35,
          label: s.visibility > 0.3 ? s.name : "MIST",
        });
      }
      return {
        id: "unreliable_lighthouse",
        progress: ferryHome || allLit ? 1 : ships[0]!.progress,
        readyToResolve: ferryHome || allLit || lampStrain > 0.5,
        chapterComplete: ferryHome || allLit,
        goalCurrent: ferryHome ? 1 : allLit ? 1 : 0,
        goalTarget: 1,
        suggestedChoiceId: wideMode && lampStrain > 0.5 ? "hold_whole_harbour" : "bring_one_home",
        liveEmotion: ferryHome ? "grounded" : wideMode ? "overbooked" : "dissociated",
        statusLine: wideMode
          ? `Wide fragile sweep holds all 3 vessels real — brass reflector heat ${Math.round(lampStrain * 100)}%.`
          : ferryHome
            ? "Mail Ferry reaches the stone pier safely under a steady narrow beam."
            : "Narrow beam locked — sweep Left/Right or pointer to keep the Mail Ferry solid to the pier.",
        meters: [
          { label: "Ferry Guided", value: ships[0]!.progress, display: `${Math.round(ships[0]!.progress * 100)}%`, tone: "accent" },
          { label: "Lens Strain", value: lampStrain, display: `${Math.round(lampStrain * 100)}%`, tone: lampStrain > 0.6 ? "warn" : "ink" },
        ],
        buttons: [
          { id: "toggle_beam", label: wideMode ? "Wide Fragile Sweep" : "Narrow Steady Beam", active: wideMode },
          { id: "guide_ferry", label: "Guide Mail Ferry Home", emphasis: "primary", active: ferryHome && !wideMode },
          { id: "light_all", label: "Hold Whole Harbour Real", emphasis: "warn", active: wideMode && allLit },
        ],
        liveDialogue: SCENE_NARRATIVE.unreliable_lighthouse.dialogue,
        primitives,
        bloomFocus: [0.5 + Math.cos(beamAngle) * 0.32, 0.82 + Math.sin(beamAngle) * 0.32],
        targetHint: [
          0.5 + Math.cos(ships[0]!.angle) * ships[0]!.dist,
          0.82 + Math.sin(ships[0]!.angle) * ships[0]!.dist,
        ],
        interactionKind: "drag",
      };
    },
  };
}

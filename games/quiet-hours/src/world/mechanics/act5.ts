import type { SeededRng } from "@demos/core";
import { clamp } from "@demos/core";
import type { EmotionalState } from "../../content/index.ts";
import {
  BORROWED_BEATS,
  type DialogueLine,
  SCENE_NARRATIVE,
  buildBorrowedContextLines,
  getNoraBeatOpening,
  getNoraBeatReply,
} from "../../narrative/index.ts";
import type { NarrativeState } from "../narrative.ts";
import type { DrawPrimitive, FoleyCue, SceneInput, SceneSim, SceneSnapshot } from "../types.ts";

/**
 * 18. Borrowed Hours — Kitchen table conversation with Nora.
 * Mara can spend borrowed minutes to rewind any beat — and Nora remembers EVERY rewind,
 * calling Mara out specifically so the second attempt never plays the same way.
 */
export function createBorrowedHours(_rng: SeededRng, initialState: NarrativeState): SceneSim {
  let beatIndex = 0;
  let localRewinds = initialState.npcMemories.nora?.rewindsWitnessed ?? 0;
  let watchAngle = 0;
  let rewindFlash = 0;
  let candidCount = 0;
  let finishedBeats = false;
  let lastOptionReply: { mara: string; nora: string } | null = null;
  let onRewindCallback: (() => void) | null = null;

  const ctxFlags = {
    halvesReunited: initialState.halvesReunited,
    swappedFourteen: initialState.sceneOutcomes.peeled_number?.choiceId === "swap_homes",
    floodedCellar: initialState.sceneOutcomes.wrong_lyric_weather?.choiceId === "flood_for_cellar",
    noraNoticedStair: initialState.sceneOutcomes.missing_stair?.choiceId === "let_nora_notice",
    tideBalanced: initialState.sceneOutcomes.tide_ledger?.choiceId === "settle_the_ledger",
  };

  const answerBeat = (optIdx: number, emitFoley: (cue: FoleyCue) => void) => {
    const beat = BORROWED_BEATS[beatIndex];
    if (!beat) return;
    const opt = beat.options[clamp(optIdx, 0, 1)]!;
    if (opt.candid) candidCount += 1;
    lastOptionReply = {
      mara: opt.maraLine,
      nora: getNoraBeatReply(opt, localRewinds),
    };
    if (beatIndex + 1 < BORROWED_BEATS.length) {
      beatIndex += 1;
    } else {
      finishedBeats = true;
    }
    emitFoley(opt.candid ? "bloom" : "brass");
  };

  const triggerRewind = (emitFoley: (cue: FoleyCue) => void) => {
    localRewinds += 1;
    rewindFlash = 1;
    watchAngle -= Math.PI * 0.7;
    beatIndex = Math.max(0, beatIndex - 1);
    finishedBeats = false;
    lastOptionReply = null;
    onRewindCallback?.();
    emitFoley("rewind");
  };

  const sim: SceneSim & { setRewindHandler?: (fn: () => void) => void; getRewindsUsed?: () => number } = {
    id: "borrowed_hours",
    setRewindHandler(fn: () => void) {
      onRewindCallback = fn;
    },
    getRewindsUsed() {
      return localRewinds;
    },
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      watchAngle += dt * 0.55;
      rewindFlash = Math.max(0, rewindFlash - dt * 1.4);
      if (input.primaryPressed) triggerRewind(emitFoley);
      if (input.digitPressed === 1) answerBeat(0, emitFoley);
      if (input.digitPressed === 2) answerBeat(1, emitFoley);
      if (input.clicked) {
        if (Math.hypot(input.clickX - 0.5, input.clickY - 0.48) < 0.17) {
          triggerRewind(emitFoley);
        } else if (input.clickX < 0.5) {
          answerBeat(0, emitFoley);
        } else {
          answerBeat(1, emitFoley);
        }
      }
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "answer_candid") answerBeat(0, emitFoley);
      if (actionId === "answer_guarded") answerBeat(1, emitFoley);
      if (actionId === "rewind_15m") triggerRewind(emitFoley);
    },
    driveForStance(stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      if (stance === "honest") {
        beatIndex = 0;
        answerBeat(0, emitFoley);
        answerBeat(0, emitFoley);
        answerBeat(0, emitFoley);
      } else {
        beatIndex = 0;
        answerBeat(1, emitFoley);
        triggerRewind(emitFoley);
        answerBeat(1, emitFoley);
        triggerRewind(emitFoley);
        answerBeat(1, emitFoley);
        triggerRewind(emitFoley);
        answerBeat(1, emitFoley);
        answerBeat(1, emitFoley);
        answerBeat(1, emitFoley);
      }
    },
    snapshot(): SceneSnapshot {
      const beat = BORROWED_BEATS[beatIndex] ?? BORROWED_BEATS[BORROWED_BEATS.length - 1]!;
      const contextLines = buildBorrowedContextLines({ ...ctxFlags, rewinds: localRewinds });
      const liveDialogue: DialogueLine[] = [
        ...(beatIndex === 0 ? contextLines : []),
        { speaker: "nora", text: getNoraBeatOpening(beat, localRewinds) },
        ...(lastOptionReply
          ? ([
              { speaker: "mara", text: lastOptionReply.mara },
              { speaker: "nora", text: lastOptionReply.nora },
            ] satisfies DialogueLine[])
          : []),
      ];

      const handX = 0.5 + Math.cos(watchAngle) * 0.095;
      const handY = 0.48 + Math.sin(watchAngle) * 0.095;
      const primitives: DrawPrimitive[] = [
        { kind: "rect", x: 0.1, y: 0.22, w: 0.8, h: 0.58, fill: "paper", alpha: 0.82, stroke: true, label: "NO. 14 KITCHEN TABLE · 02:30" },
        { kind: "circle", x: 0.26, y: 0.48, r: 0.065, fill: "wash", alpha: 0.65, stroke: true, label: "MARA'S MUG" },
        { kind: "circle", x: 0.74, y: 0.48, r: 0.065, fill: "wash2", alpha: 0.65, stroke: true, label: "NORA'S MUG" },
        { kind: "circle", x: 0.5, y: 0.48, r: 0.13, fill: rewindFlash > 0 ? "danger" : "paper", alpha: 0.92, stroke: true, active: true, label: `WATCH (${localRewinds}x)` },
        { kind: "line", x1: 0.5, y1: 0.48, x2: handX, y2: handY, tone: localRewinds > 0 ? "danger" : "ink", width: 3 },
        { kind: "text", x: 0.5, y: 0.72, text: `BEAT ${beatIndex + 1}/3 · NORA REMEMBERS ${localRewinds} REWIND${localRewinds === 1 ? "" : "S"}`, size: "sm", align: "center", tone: localRewinds > 0 ? "danger" : "muted" },
      ];
      if (rewindFlash > 0) {
        primitives.push({ kind: "ripple", x: 0.5, y: 0.48, r: 0.13 + (1 - rewindFlash) * 0.28, alpha: rewindFlash, tone: "danger" });
      }

      const emotion: EmotionalState =
        localRewinds >= 2 ? "dissociated" : finishedBeats && candidCount >= 2 ? "grounded" : "unspoken_storm";

      return {
        id: "borrowed_hours",
        progress: finishedBeats ? 1 : (beatIndex + 0.5) / 3,
        readyToResolve: finishedBeats || localRewinds >= 2,
        chapterComplete: finishedBeats,
        goalCurrent: finishedBeats ? 3 : beatIndex,
        goalTarget: 3,
        suggestedChoiceId: localRewinds >= 2 || candidCount < 2 ? "rewind_until_safe" : "stay_in_present_talk",
        liveEmotion: emotion,
        statusLine:
          localRewinds > 0
            ? `Pocket watch wound back ${localRewinds} time${localRewinds === 1 ? "" : "s"} — Nora remembers every earlier draft.`
            : finishedBeats
              ? "All three beats spoken across the table without touching the brass crown."
              : beat.prompt,
        meters: [
          { label: "Kitchen Beats", value: finishedBeats ? 1 : beatIndex / 3, display: `${finishedBeats ? 3 : beatIndex}/3`, tone: "accent" },
          { label: "Nora's Déjà Vu", value: Math.min(1, localRewinds / 3), display: `${localRewinds} rewinds`, tone: localRewinds > 0 ? "warn" : "ink" },
        ],
        buttons: [
          { id: "answer_candid", label: `1: ${beat.options[0].label}`, emphasis: "primary" },
          { id: "answer_guarded", label: `2: ${beat.options[1].label}` },
          { id: "rewind_15m", label: `Rewind -15m (Space · Nora Remembers)`, emphasis: "warn" },
        ],
        liveDialogue,
        primitives,
        bloomFocus: [0.5, 0.48],
        targetHint: [0.5, 0.48],
        interactionKind: "hold",
        audioHints: {
          rewindCount: localRewinds,
        },
      };
    },
  };
  return sim;
}

/**
 * 19. Local Gravity Garden — Rooftop clay lantern planetoid.
 * Place beach stones, rainwater drops, and winter thyme seeds into stable orbits;
 * crowded/rushed drops spiral into the lantern wick. Holding 3+ stable orbits harvests the ending.
 */
export function createLocalGravityGarden(_rng: SeededRng, state: NarrativeState): SceneSim {
  type BodyKind = "stone" | "rain" | "seed";
  interface OrbitBody {
    kind: BodyKind;
    radius: number;
    angle: number;
    speed: number;
    spiraling: boolean;
  }
  const honestRoute =
    state.emotionalState === "grounded" ||
    (state.halvesReunited && state.truthsSpoken >= 5 && state.hoursBorrowed <= 3);
  let selectedKind: BodyKind = "stone";
  const bodies: OrbitBody[] = [];
  let spirals = 0;

  const launchBody = (radiusNorm: number, angle: number, emitFoley: (cue: FoleyCue) => void) => {
    const r = clamp(radiusNorm, 0.08, 0.36);
    const crowded = r < 0.13 || bodies.some((b) => !b.spiraling && Math.abs(b.radius - r) < 0.045);
    bodies.push({
      kind: selectedKind,
      radius: r,
      angle,
      speed: 0.45 / Math.sqrt(r),
      spiraling: crowded,
    });
    if (crowded) {
      spirals += 1;
      emitFoley("brush");
    } else {
      emitFoley("bloom");
    }
    selectedKind = selectedKind === "stone" ? "rain" : selectedKind === "rain" ? "seed" : "stone";
  };

  return {
    id: "local_gravity_garden",
    step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void) {
      if (input.digitPressed === 1) selectedKind = "stone";
      if (input.digitPressed === 2) selectedKind = "rain";
      if (input.digitPressed === 3) selectedKind = "seed";

      if (input.clicked) {
        // Match rendered circular orbits (drawn with radius * min(stageW, stageH)) on any aspect ratio
        const aspect = input.stageAspect && input.stageAspect > 0 ? input.stageAspect : 1;
        const dx = (input.clickX - 0.5) * (aspect >= 1 ? aspect : 1);
        const dy = (input.clickY - 0.5) * (aspect < 1 ? 1 / aspect : 1);
        const rawR = Math.hypot(dx, dy);
        // Gentle snap-to-orbit rings (0.17, 0.245, 0.32) so building constellations feels calm and poetic
        const rings = [0.17, 0.245, 0.32];
        let bestR = rawR;
        if (rawR >= 0.13) {
          bestR = rings.reduce((best, ring) => (Math.abs(ring - rawR) < Math.abs(best - rawR) ? ring : best), rings[0]!);
        }
        launchBody(bestR, Math.atan2(dy, dx), emitFoley);
      }
      if (input.primaryPressed) {
        const stableCount = bodies.filter((b) => !b.spiraling).length;
        const nextRadius = 0.17 + stableCount * 0.07;
        launchBody(nextRadius, stableCount * 2.1, emitFoley);
      }

      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i]!;
        b.angle += b.speed * dt;
        if (b.spiraling) {
          b.radius -= dt * 0.12;
          if (b.radius < 0.045) bodies.splice(i, 1);
        }
      }
    },
    invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void) {
      if (actionId === "pick_stone") selectedKind = "stone";
      if (actionId === "pick_rain") selectedKind = "rain";
      if (actionId === "pick_seed") selectedKind = "seed";
      if (actionId === "launch_stable") {
        const stableCount = bodies.filter((b) => !b.spiraling).length;
        launchBody(0.17 + (stableCount % 3) * 0.075, stableCount * 2.1, emitFoley);
      }
    },
    driveForStance(_stance: "honest" | "avoidant", emitFoley: (cue: FoleyCue) => void) {
      bodies.length = 0;
      selectedKind = "stone";
      launchBody(0.17, 0.2, emitFoley);
      selectedKind = "rain";
      launchBody(0.245, 2.3, emitFoley);
      selectedKind = "seed";
      launchBody(0.32, 4.4, emitFoley);
    },
    snapshot(): SceneSnapshot {
      const stable = bodies.filter((b) => !b.spiraling);
      const ready = stable.length >= 3;
      const primitives: DrawPrimitive[] = [
        { kind: "wash_bloom", x: 0.5, y: 0.5, r: 0.26, tone: "secondary", alpha: 0.36 },
        { kind: "circle", x: 0.5, y: 0.5, r: 0.17, stroke: true, dashed: true, alpha: 0.35 },
        { kind: "circle", x: 0.5, y: 0.5, r: 0.245, stroke: true, dashed: true, alpha: 0.35 },
        { kind: "circle", x: 0.5, y: 0.5, r: 0.32, stroke: true, dashed: true, alpha: 0.35 },
        { kind: "circle", x: 0.5, y: 0.5, r: 0.065, fill: "accent", alpha: 0.88, stroke: true, label: "LANTERN" },
      ];
      for (const b of bodies) {
        const bx = 0.5 + Math.cos(b.angle) * b.radius;
        const by = 0.5 + Math.sin(b.angle) * b.radius;
        primitives.push({
          kind: "circle",
          x: bx,
          y: by,
          r: b.kind === "stone" ? 0.032 : 0.026,
          fill: b.spiraling ? "danger" : b.kind === "stone" ? "ink" : b.kind === "rain" ? "wash" : "accent",
          alpha: 0.92,
          stroke: true,
          label: b.kind.toUpperCase(),
        });
      }
      return {
        id: "local_gravity_garden",
        progress: Math.min(1, stable.length / 3),
        readyToResolve: ready,
        chapterComplete: ready,
        goalCurrent: Math.min(3, stable.length),
        goalTarget: 3,
        suggestedChoiceId: "harvest_constellation",
        liveEmotion: ready || honestRoute ? "grounded" : state.emotionalState,
        statusLine: ready
          ? `${stable.length} steady orbits turning around the clay lantern. Ready to harvest morning.`
          : `Selected: ${selectedKind.toUpperCase()} · Click an outer ring or press Space (${stable.length}/3 stable · ${spirals} dropped into wick).`,
        meters: [
          { label: "Stable Orbits", value: Math.min(1, stable.length / 3), display: `${stable.length}/3 turning`, tone: ready ? "accent" : "ink" },
        ],
        buttons: [
          { id: "pick_stone", label: "1: Beach Stone", active: selectedKind === "stone" },
          { id: "pick_rain", label: "2: Rainwater", active: selectedKind === "rain" },
          { id: "pick_seed", label: "3: Winter Thyme", active: selectedKind === "seed" },
          { id: "launch_stable", label: "Place Into Orbit", emphasis: "primary" },
        ],
        liveDialogue: SCENE_NARRATIVE.local_gravity_garden.dialogue,
        primitives,
        bloomFocus: [0.5, 0.5],
        targetHint: [0.5 + 0.17 + (stable.length % 3) * 0.075, 0.5],
        interactionKind: "tap",
        audioHints: {
          orbits: bodies.map((b) => ({
            kind: b.kind,
            radius: b.radius,
            angle: b.angle,
            spiraling: b.spiraling,
          })),
        },
      };
    },
  };
}

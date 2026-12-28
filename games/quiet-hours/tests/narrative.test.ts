import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BANNED_CLICHE_PATTERNS,
  BORROWED_BEATS,
  ENDING_COPY,
  SCENE_DENSITY_COPY,
  SCENE_NARRATIVE,
  buildBorrowedContextLines,
  collectAllNarrativeStrings,
  getNoraBeatOpening,
  getNoraBeatReply,
  renderDialogueScriptMarkdown,
  resolveBeatPresentation,
} from "../src/narrative/index.ts";
import {
  MECHANIC_REGISTRY,
  QuietHoursSession,
  createInitialNarrativeState,
  safeParseNarrativeState,
  safeParseSettings,
} from "../src/world/index.ts";
import { SeededRng } from "@demos/core";

const root = path.resolve(import.meta.dirname, "..");

describe("narrative & editorial craft", () => {
  it("contains zero therapy-speak or clinical clichés across every line of dialogue, prose, journal, and endings", () => {
    const entries = collectAllNarrativeStrings();
    expect(entries.length).toBeGreaterThan(150);
    const hits: string[] = [];
    for (const entry of entries) {
      for (const rule of BANNED_CLICHE_PATTERNS) {
        if (rule.pattern.test(entry.text)) {
          hits.push(`${entry.source} matched [${rule.label}]: ${entry.text}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("keeps DIALOGUE_SCRIPT.md 100% synchronized with src/narrative/", () => {
    const onDisk = readFileSync(path.join(root, "DIALOGUE_SCRIPT.md"), "utf8");
    expect(onDisk).toBe(renderDialogueScriptMarkdown());
  });

  it("mutates Nora's dialogue in Borrowed Hours when Mara rewinds and records rewinds in npcMemories", () => {
    const beat0 = BORROWED_BEATS[0]!;
    const pass0 = getNoraBeatOpening(beat0, 0);
    const pass1 = getNoraBeatOpening(beat0, 1);
    const pass2 = getNoraBeatOpening(beat0, 2);
    const pass3 = getNoraBeatOpening(beat0, 3);
    expect(new Set([pass0, pass1, pass2, pass3]).size).toBe(4);

    const opt = beat0.options[0];
    expect(getNoraBeatReply(opt, 0)).not.toBe(getNoraBeatReply(opt, 1));
    expect(getNoraBeatReply(opt, 1)).not.toBe(getNoraBeatReply(opt, 2));

    const session = new QuietHoursSession(createInitialNarrativeState(1984));
    session.jumpToScene("borrowed_hours");
    const firstSnap = session.snapshot();
    const firstNoraLine = firstSnap.liveDialogue.find((d) => d.speaker === "nora")?.text;

    session.invokeAction("rewind_15m", () => {});
    const afterOne = session.snapshot();
    const secondNoraLine = afterOne.liveDialogue.find((d) => d.speaker === "nora")?.text;

    expect(session.state.hoursBorrowed).toBe(1);
    expect(session.state.npcMemories.nora?.rewindsWitnessed).toBe(1);
    expect(secondNoraLine).toBeTruthy();
    expect(secondNoraLine).not.toBe(firstNoraLine);
  });

  it("recalls ALL accumulated earlier-act memory lines in Borrowed Hours instead of slicing to 1", () => {
    const base = createInitialNarrativeState(1984);
    const richState = {
      ...base,
      halvesReunited: false,
      sceneOutcomes: {
        peeled_number: { choiceId: "swap_homes", stance: "avoidant" as const, emotionAfter: "dissociated" as const, rewindsUsed: 0 },
        tide_ledger: { choiceId: "settle_the_ledger", stance: "reconciled" as const, emotionAfter: "grounded" as const, rewindsUsed: 0 },
      },
    };
    const expectedContext = buildBorrowedContextLines({
      rewinds: 0,
      halvesReunited: false,
      swappedFourteen: true,
      floodedCellar: false,
      noraNoticedStair: false,
      tideBalanced: true,
    });
    expect(expectedContext).toHaveLength(3);

    const sim = MECHANIC_REGISTRY.borrowed_hours(new SeededRng(1984), richState);
    const snap = sim.snapshot();
    // All 3 earlier-act context lines + Beat 0 opening = 4 Nora lines on Beat 0
    expect(snap.liveDialogue).toHaveLength(4);
    for (const ctxLine of expectedContext) {
      expect(snap.liveDialogue.some((d) => d.text === ctxLine.text)).toBe(true);
    }
  });

  it("reflects the player's honest/grounded route palette immediately in Local Gravity Garden", () => {
    const honestState = {
      ...createInitialNarrativeState(1984),
      emotionalState: "grounded" as const,
      halvesReunited: true,
      truthsSpoken: 8,
      hoursBorrowed: 0,
    };
    const honestGarden = MECHANIC_REGISTRY.local_gravity_garden(new SeededRng(7), honestState);
    expect(honestGarden.snapshot().liveEmotion).toBe("grounded");

    const avoidantState = {
      ...createInitialNarrativeState(1984),
      emotionalState: "dissociated" as const,
      halvesReunited: false,
      truthsSpoken: 1,
      hoursBorrowed: 5,
    };
    const avoidantGarden = MECHANIC_REGISTRY.local_gravity_garden(new SeededRng(7), avoidantState);
    expect(avoidantGarden.snapshot().liveEmotion).toBe("dissociated");
    avoidantGarden.driveForStance("honest", () => {});
    expect(avoidantGarden.snapshot().liveEmotion).toBe("grounded");
  });

  it("leaves a hopeful open door and human warmth in all four endings, including harder branches", () => {
    for (const copy of Object.values(ENDING_COPY)) {
      const fullText = [copy.summary, ...copy.paragraphs, copy.closingLine].join(" ");
      expect(fullText.length).toBeGreaterThan(200);
      expect(fullText).not.toMatch(/\bhopeless\b|\bno way out\b|\bnever recover\b/i);
    }
    expect(ENDING_COPY.quiet_fracture.closingLine).toMatch(/return stub|porch light/i);
    expect(ENDING_COPY.borrowed_loop.closingLine).toMatch(/ready|porch light/i);
  });

  it("renders concise minimal captions, balanced excerpts, full prose, and preserves live Borrowed Hours dialogue", () => {
    const booked = SCENE_NARRATIVE.booked_floor;
    const minPres = resolveBeatPresentation("booked_floor", "minimal", true, booked.dialogue, false);
    const balPres = resolveBeatPresentation("booked_floor", "balanced", true, booked.dialogue, false);
    const fullPres = resolveBeatPresentation("booked_floor", "full", true, booked.dialogue, false);
    const expandedMin = resolveBeatPresentation("booked_floor", "minimal", true, booked.dialogue, true);

    expect(minPres.leadText).toBe(SCENE_DENSITY_COPY.booked_floor.minimalCaption);
    expect(minPres.leadText.length).toBeLessThan(booked.opening.length);
    expect(minPres.dialogue).toHaveLength(0);
    expect(minPres.showChoiceDetail).toBe(false);
    expect(minPres.canExpand).toBe(true);

    expect(balPres.leadText).toBe(booked.opening);
    expect(balPres.dialogue).toHaveLength(2);
    expect(balPres.showChoiceDetail).toBe(false);

    expect(fullPres.leadText).toBe(booked.opening);
    expect(fullPres.dialogue).toHaveLength(booked.dialogue.length);
    expect(fullPres.showChoiceDetail).toBe(true);
    expect(fullPres.canExpand).toBe(false);

    // Expanding Read More in minimal mode reveals the complete literary beat
    expect(expandedMin.leadText).toBe(fullPres.leadText);
    expect(expandedMin.dialogue).toHaveLength(booked.dialogue.length);
    expect(expandedMin.showChoiceDetail).toBe(true);

    // In Borrowed Hours, Nora's dynamic rewind dialogue still surfaces in minimal mode
    const session = new QuietHoursSession(createInitialNarrativeState(1984));
    session.jumpToScene("borrowed_hours");
    session.invokeAction("rewind_15m", () => {});
    const borrowedMin = resolveBeatPresentation(
      "borrowed_hours",
      "minimal",
      true,
      session.snapshot().liveDialogue,
      false,
    );
    expect(borrowedMin.dialogue.length).toBeGreaterThan(0);
    expect(borrowedMin.dialogue[0]!.speaker).toBe("nora");
  });
});

describe("strict Zod storage validation", () => {
  it("defaults graphics quality to ultra, textDensity to minimal, and ambientIntensity to 0.75, and rejects tampered settings", () => {
    const fresh = safeParseSettings(null, false);
    expect(fresh.graphicsQuality).toBe("ultra");
    expect(fresh.textDensity).toBe("minimal");
    expect(fresh.ambientIntensity).toBe(0.75);
    expect(fresh.reducedMotion).toBe(false);

    const legacy = safeParseSettings(
      JSON.stringify({
        muted: false,
        masterVolume: 0.5,
        graphicsQuality: "high",
        dyslexiaFont: false,
        highContrastInk: false,
        reducedMotion: false,
      }),
      false,
    );
    expect(legacy.ambientIntensity).toBe(0.75);
    expect(legacy.textDensity).toBe("minimal");
    expect(legacy.masterVolume).toBe(0.5);

    // Round-trips every valid textDensity value cleanly
    for (const density of ["minimal", "balanced", "full"] as const) {
      const parsed = safeParseSettings(JSON.stringify({ ...fresh, textDensity: density }), false);
      expect(parsed.textDensity).toBe(density);
    }

    const reduced = safeParseSettings(null, true);
    expect(reduced.reducedMotion).toBe(true);

    const tampered = safeParseSettings(
      '{"graphicsQuality":"<script>","textDensity":"verbose","muted":"yes","ambientIntensity":99}',
      false,
    );
    expect(tampered.graphicsQuality).toBe("ultra");
    expect(tampered.textDensity).toBe("minimal");
    expect(tampered.ambientIntensity).toBe(0.75);
    expect(tampered.muted).toBe(false);
  });

  it("round-trips valid narrative state and rejects corrupted JSON cleanly", () => {
    const state = createInitialNarrativeState(2026);
    const parsed = safeParseNarrativeState(JSON.stringify(state));
    expect(parsed).toEqual(state);

    expect(safeParseNarrativeState("{not-json")).toBeNull();
    expect(safeParseNarrativeState('{"version":999,"currentSceneId":"hack"}')).toBeNull();
  });
});

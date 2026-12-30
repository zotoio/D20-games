import fs from "node:fs";
import path from "node:path";
import { SeededRng } from "@demos/core";
import { describe, expect, it } from "vitest";
import {
  CAMERA_PROFILES,
  CHAPTER_CAMERA_ARC,
  CHAPTER_MEANINGS,
  CHAPTER_VISUALS,
  MECHANIC_IDS,
  type MechanicId,
} from "../src/content/index.ts";
import {
  MECHANIC_REGISTRY,
  createInitialNarrativeState,
  emptyInput,
  type SceneInput,
  type SceneSim,
} from "../src/world/index.ts";

function tap(sim: SceneSim, x: number, y: number, aspect?: number): void {
  const input: SceneInput = {
    ...emptyInput(),
    clicked: true,
    clickX: x,
    clickY: y,
    pointerX: x,
    pointerY: y,
    stageAspect: aspect,
  };
  sim.step(1 / 60, input, () => {});
}

function makeSim(id: MechanicId): SceneSim {
  return MECHANIC_REGISTRY[id](new SeededRng(42), createInitialNarrativeState());
}

describe("Per-stage hit-target alignment", () => {
  it("Crowded Table: tapping one piece does not place the others", () => {
    const sim = makeSim("crowded_table");
    tap(sim, 0.32, 0.52);
    tap(sim, 0.82, 0.34);
    expect(sim.snapshot().goalCurrent).toBe(1);
    expect(sim.snapshot().chapterComplete).toBe(false);
  });

  it("Crowded Table: pieces set down out of order hide only those pieces and the stage completes", () => {
    const sim = makeSim("crowded_table");
    const order = [2, 0, 3, 1];
    const seen: number[] = [];
    for (const id of order) {
      sim.invokeAction(`place_${id}`, () => {});
      seen.push(id);
      const snap = sim.snapshot();
      expect([...(snap.completedGoalIds ?? [])].sort((a, b) => a - b)).toEqual([...seen].sort((a, b) => a - b));
      expect(snap.goalCurrent).toBe(seen.length);
      for (let piece = 0; piece < 4; piece++) {
        expect(snap.completedGoalIds?.includes(piece) ?? false).toBe(seen.includes(piece));
      }
    }
    expect(sim.snapshot().chapterComplete).toBe(true);
  });

  it("Crowded Table: clicking pieces in random order, then the shelf, completes the stage", () => {
    const sim = makeSim("crowded_table");
    const items = [
      [0.32, 0.52],
      [0.46, 0.58],
      [0.58, 0.5],
      [0.7, 0.56],
    ] as const;
    for (const id of [3, 1, 0, 2]) {
      const item = items[id]!;
      tap(sim, item[0], item[1]);
      tap(sim, 0.82, 0.34);
      expect(sim.snapshot().completedGoalIds).toContain(id);
    }
    expect(sim.snapshot().chapterComplete).toBe(true);
  });

  it("Dark Hall: tapping one window lights only that window", () => {
    const sim = makeSim("dark_hall");
    tap(sim, 0.76, 0.34);
    expect(sim.snapshot().goalCurrent).toBe(1);
    const rects = sim.snapshot().primitives.filter((p) => p.kind === "rect" && p.label);
    expect(rects.filter((r) => r.kind === "rect" && r.label === "lit")).toHaveLength(1);
  });
});

describe("Touch-only Minimal mode accessibility", () => {
  it("views.ts enforces minimal action visibility via content metadata with zero scene-ID checks", () => {
    const viewsPath = path.resolve(import.meta.dirname, "../src/ui/views.ts");
    const src = fs.readFileSync(viewsPath, "utf8");
    for (const id of MECHANIC_IDS) {
      expect(src.includes(`"${id}"`), `views.ts must not hardcode mechanic id "${id}"`).toBe(false);
      expect(src.includes(`'${id}'`), `views.ts must not hardcode mechanic id '${id}'`).toBe(false);
    }
  });

  it("Every stage is completable by touch-equivalent actions in Minimal mode", () => {
    const playTouch: Record<MechanicId, (sim: SceneSim) => void> = {
      unquiet_bed: (s) => {
        s.invokeAction("arrive_window", () => {});
        s.invokeAction("breathe", () => {});
        s.invokeAction("breathe", () => {});
        s.invokeAction("breathe", () => {});
      },
      crowded_table: (s) => {
        for (let i = 0; i < 4; i++) s.invokeAction(`place_${i}`, () => {});
      },
      dark_hall: (s) => {
        tap(s, 0.24, 0.34);
        tap(s, 0.5, 0.3);
        tap(s, 0.76, 0.34);
      },
      storm_pane: (s) => {
        for (let i = 0; i < 4; i++) s.invokeAction("breathe", () => {});
      },
      open_door: (s) => {
        tap(s, 0.5, 0.3);
      },
    };

    for (const id of MECHANIC_IDS) {
      const sim = makeSim(id);
      playTouch[id](sim);
      expect(sim.snapshot().chapterComplete, `Stage ${id} must complete via touch alone in Minimal mode`).toBe(true);
    }
  });

  it("defines emotional meaning, whyMechanic, hopefulMessage, and concise completionLine for all stages", () => {
    for (const id of MECHANIC_IDS) {
      const m = CHAPTER_MEANINGS[id];
      expect(m.experience.length, `${id}.experience`).toBeGreaterThan(8);
      expect(m.whyMechanic.length, `${id}.whyMechanic`).toBeGreaterThan(12);
      expect(m.hopefulMessage.length, `${id}.hopefulMessage`).toBeGreaterThan(12);
      expect(m.completionLine.length, `${id}.completionLine`).toBeGreaterThan(6);
      expect(m.completionLine.split(/\s+/).length, `${id}.completionLine must be concise`).toBeLessThanOrEqual(8);
    }
  });

  it("keeps Mara in true first-person across all stages with varied FP framing profiles", () => {
    const usedProfiles = new Set<string>();
    for (const id of MECHANIC_IDS) {
      const arc = CHAPTER_CAMERA_ARC[id];
      expect(arc).toBeDefined();
      const def = CAMERA_PROFILES[arc.profile];
      expect(def.whyFraming.length).toBeGreaterThan(12);
      expect(def.fpPresence, `${id} must stay in true first-person`).toBeGreaterThanOrEqual(0.88);
      usedProfiles.add(arc.profile);
    }
    expect(usedProfiles.size).toBeGreaterThanOrEqual(5);
    expect(CHAPTER_VISUALS.unquiet_bed.goalShort.length).toBeGreaterThan(4);
  });

  it("widens portrait framing on stages whose furniture sits on the side walls", () => {
    for (const id of ["unquiet_bed", "dark_hall", "open_door"] as const) {
      const arc = CHAPTER_CAMERA_ARC[id];
      const profile = CAMERA_PROFILES[arc.profile];
      expect(arc.portraitFov, `${id} portrait FOV`).toBeGreaterThan(profile.fovPortrait);
      expect(arc.portraitPosOffset?.[2], `${id} portrait pullback`).toBeGreaterThan(arc.posOffset?.[2] ?? 0);
    }
    expect(CHAPTER_CAMERA_ARC.dark_hall.portraitFov).toBeGreaterThanOrEqual(100);
    expect(CHAPTER_CAMERA_ARC.dark_hall.portraitPosOffset?.[2]).toBeGreaterThanOrEqual(2.4);
    expect(CHAPTER_CAMERA_ARC.unquiet_bed.portraitYaw).toBeGreaterThan(0.3);
    expect(CHAPTER_CAMERA_ARC.dark_hall.portraitYaw).toBeGreaterThan(0);
    expect(CHAPTER_CAMERA_ARC.open_door.portraitYaw).toBeLessThan(0);
    expect(CHAPTER_CAMERA_ARC.crowded_table.portraitFov).toBeUndefined();
    expect(CHAPTER_CAMERA_ARC.storm_pane.portraitPosOffset).toBeUndefined();
  });
});

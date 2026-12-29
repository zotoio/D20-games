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

function dragTo(sim: SceneSim, x: number, y: number, frames = 40): void {
  for (let i = 0; i < frames; i++) {
    sim.step(
      1 / 60,
      { ...emptyInput(), pointerDown: true, pointerX: x, pointerY: y },
      () => {},
    );
  }
}

function makeSim(id: MechanicId): SceneSim {
  return MECHANIC_REGISTRY[id](new SeededRng(42), createInitialNarrativeState());
}

describe("Per-chapter hit-target alignment (tap object i changes exactly object i)", () => {
  it("Misheard Street: tapping each horizontal sign flips only that exact verse (0, 1, 2)", () => {
    const sim = makeSim("misheard_street");
    const signXs = [0.265, 0.505, 0.745];
    const signY = 0.36;

    // Tap sign 0 -> only verse 0 becomes real
    tap(sim, signXs[0]!, signY);
    let rects = sim.snapshot().primitives.filter((p) => p.kind === "rect").slice(0, 3);
    expect(rects.map((r) => r.fill)).toEqual(["paper", "wash", "wash"]);

    // Tap sign 2 -> verses 0 and 2 real, verse 1 untouched
    tap(sim, signXs[2]!, signY);
    rects = sim.snapshot().primitives.filter((p) => p.kind === "rect").slice(0, 3);
    expect(rects.map((r) => r.fill)).toEqual(["paper", "wash", "paper"]);

    // Tap sign 1 -> all 3 real and chapter complete
    tap(sim, signXs[1]!, signY);
    rects = sim.snapshot().primitives.filter((p) => p.kind === "rect").slice(0, 3);
    expect(rects.map((r) => r.fill)).toEqual(["paper", "paper", "paper"]);
    expect(sim.snapshot().chapterComplete).toBe(true);
  });

  it("Wrong Lyric Weather: tapping each horizontal cloud cycles only that exact cloud (0, 1, 2)", () => {
    const sim = makeSim("wrong_lyric_weather");
    const cloudCenters: readonly [number, number][] = [
      [0.28, 0.22],
      [0.5, 0.3],
      [0.72, 0.22],
    ];
    // Starts [squall(wash), squall(wash), squall(wash)]
    tap(sim, cloudCenters[2]![0], cloudCenters[2]![1]);
    let clouds = sim.snapshot().primitives.filter((p) => p.kind === "rect").slice(0, 3);
    expect(clouds.map((c) => c.fill)).toEqual(["wash", "wash", "danger"]);

    tap(sim, cloudCenters[0]![0], cloudCenters[0]![1]);
    clouds = sim.snapshot().primitives.filter((p) => p.kind === "rect").slice(0, 3);
    expect(clouds.map((c) => c.fill)).toEqual(["danger", "wash", "danger"]);

    // Cycle cloud 2 once more -> clear (accent)
    tap(sim, cloudCenters[2]![0], cloudCenters[2]![1]);
    clouds = sim.snapshot().primitives.filter((p) => p.kind === "rect").slice(0, 3);
    expect(clouds.map((c) => c.fill)).toEqual(["danger", "wash", "accent"]);
  });

  it("Booked Floor: tapping specific booth (row, col) toggles only that exact booth", () => {
    const sim = makeSim("booked_floor");
    const targets = [
      [0.14 + 0 * 0.18 + 0.08, 0.22 + 0 * 0.2 + 0.085], // idx 0
      [0.14 + 3 * 0.18 + 0.08, 0.22 + 1 * 0.2 + 0.085], // idx 7
      [0.14 + 2 * 0.18 + 0.08, 0.22 + 2 * 0.2 + 0.085], // idx 10
    ] as const;
    for (const [x, y] of targets) tap(sim, x, y);
    const booths = sim.snapshot().primitives.filter((p) => p.kind === "rect");
    expect(booths[0]!.fill).toBe("void");
    expect(booths[7]!.fill).toBe("void");
    expect(booths[10]!.fill).toBe("void");
    expect(booths[1]!.fill).toBe("paper");
    expect(booths[5]!.fill).toBe("paper");
    expect(sim.snapshot().chapterComplete).toBe(true);
  });

  it("Peeled Number: tapping door 0 then door 2 swaps exactly plates 14 and 16", () => {
    const sim = makeSim("peeled_number");
    tap(sim, 0.14 + 0 * 0.25 + 0.105, 0.5);
    tap(sim, 0.14 + 2 * 0.25 + 0.105, 0.5);
    const doors = sim.snapshot().primitives.filter((p) => p.kind === "rect");
    expect(doors.map((d) => d.label)).toEqual(["NO. 16", "NO. 15", "NO. 14"]);
  });

  it("One Digit: top half of dial increments (+1), bottom half decrements (-1) on the exact dial", () => {
    const sim = makeSim("one_digit"); // starts 4182
    tap(sim, 0.25 + 0 * 0.16, 0.22); // dial 0 top -> 5
    tap(sim, 0.25 + 3 * 0.16, 0.34); // dial 3 bottom -> 1
    const digits = sim.snapshot().primitives.filter((p) => p.kind === "rect").slice(0, 4);
    expect(digits.map((d) => d.label)).toEqual(["5", "1", "8", "1"]);
  });

  it("Tide Ledger: tapping row minus lowers only that row's red debt", () => {
    const sim = makeSim("tide_ledger");
    tap(sim, 0.36, 0.22 + 2 * 0.17 + 0.065); // row 2 (drift salvage) -1 -> square
    const rows = sim.snapshot().primitives.filter((p) => p.kind === "rect").slice(0, 3);
    expect(rows.map((r) => r.fill)).toEqual(["danger", "danger", "paper"]);
  });

  it("Switchboard City: tapping top jack then matching bottom jack straightens only that pair", () => {
    const sim = makeSim("switchboard_city"); // starts [2, 3, 0, 1]
    tap(sim, 0.14 + 0 * 0.1, 0.3); // select top 0
    tap(sim, 0.14 + 0 * 0.1, 0.68); // plug into bottom 0
    const lines = sim.snapshot().primitives.filter((p) => p.kind === "line");
    expect(lines[0]!.tone).toBe("accent");
    expect(lines[2]!.tone).toBe("accent"); // displaced swap fixes index 2 too
    expect(lines[1]!.tone).toBe("danger");
  });

  it("Symmetry Thief: tapping each quay column toggles only that exact reflection", () => {
    const sim = makeSim("symmetry_thief");
    tap(sim, 0.74, 0.5);
    const dry = sim
      .snapshot()
      .primitives.filter(
        (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect" && p.y < 0.45 && p.h < 0.2,
      );
    expect(dry.map((d) => d.fill)).toEqual(["void", "void", "accent"]);
  });

  it("Choir of Machines: tapping lane centers flashes the exact lane tapped", () => {
    const sim = makeSim("choir_of_machines");
    for (let lane = 0; lane < 4; lane++) {
      tap(sim, 0.215 + lane * 0.18, 0.74);
      const laneRects = sim.snapshot().primitives.filter((p) => p.kind === "rect");
      expect(laneRects[lane]!.fill).toBe("accent");
      expect(laneRects[(lane + 1) % 4]!.fill).toBe("paper");
    }
  });

  it("Local Gravity Garden: rendered circular orbit clicks snap accurately on wide 16:9 and tall mobile aspects", () => {
    for (const aspect of [1.76, 1.0, 0.62]) {
      const sim = makeSim("local_gravity_garden");
      const outerR = 0.32;
      const clickX = 0.5 + (aspect >= 1 ? outerR / aspect : outerR);
      tap(sim, clickX, 0.5, aspect);
      const orbits = sim.snapshot().audioHints?.orbits ?? [];
      expect(orbits.length).toBe(1);
      expect(orbits[0]!.spiraling).toBe(false);
      expect(Math.abs(orbits[0]!.radius - outerR)).toBeLessThan(0.01);
    }
  });
});

describe("Touch-only Minimal mode accessibility (all 19 chapters + zero scene-ID checks in views.ts)", () => {
  it("views.ts enforces minimal action visibility via content metadata with zero scene-ID checks", () => {
    const viewsPath = path.resolve(import.meta.dirname, "../src/ui/views.ts");
    const src = fs.readFileSync(viewsPath, "utf8");
    for (const id of MECHANIC_IDS) {
      expect(src.includes(`"${id}"`), `views.ts must not hardcode mechanic id "${id}"`).toBe(false);
      expect(src.includes(`'${id}'`), `views.ts must not hardcode mechanic id '${id}'`).toBe(false);
    }
  });

  it("Unreliable Lighthouse exposes toggle_beam in minimalActions so touch players can widen/narrow the beam", () => {
    const actions = CHAPTER_VISUALS.unreliable_lighthouse.minimalActions ?? [];
    expect(actions).toContain("toggle_beam");

    const sim = makeSim("unreliable_lighthouse");
    const before = sim.snapshot().primitives.find((p) => p.kind === "beam");
    expect(before && before.kind === "beam" ? before.spread : 0).toBeLessThan(0.3);

    sim.invokeAction("toggle_beam", () => {});
    const after = sim.snapshot().primitives.find((p) => p.kind === "beam");
    expect(after && after.kind === "beam" ? after.spread : 0).toBeGreaterThan(0.5);
  });

  it("Every chapter in all 5 Acts is completable by touch alone in Minimal mode", () => {
    const playTouch: Record<MechanicId, (sim: SceneSim) => void> = {
      booked_floor: (s) => {
        tap(s, 0.22, 0.305);
        tap(s, 0.4, 0.305);
        tap(s, 0.58, 0.305);
      },
      split_shift: (s) => {
        s.invokeAction("cancel_clash", () => {});
      },
      drifting_stop: (s) => {
        tap(s, 0.29, 0.52); // tap kerb anchor
      },
      choir_of_machines: (s) => {
        for (let i = 0; i < 20 && !s.snapshot().chapterComplete; i++) {
          s.step(0.5, emptyInput(), () => {});
        }
      },
      misheard_street: (s) => {
        tap(s, 0.265, 0.36);
        tap(s, 0.505, 0.36);
        tap(s, 0.745, 0.36);
      },
      wrong_lyric_weather: (s) => {
        for (const [cx, cy] of [
          [0.28, 0.22],
          [0.5, 0.3],
          [0.72, 0.22],
        ] as const) {
          tap(s, cx, cy);
          tap(s, cx, cy);
        }
        for (let i = 0; i < 60; i++) s.step(1 / 60, emptyInput(), () => {});
      },
      peeled_number: (s) => {
        tap(s, 0.245, 0.5);
        tap(s, 0.495, 0.5);
      },
      one_digit: (s) => {
        tap(s, 0.57, 0.22);
      },
      missing_stair: (s) => {
        // Advance Nora onto step 4 then tap step 4
        for (let i = 0; i < 110; i++) s.step(1 / 60, emptyInput(), () => {});
        tap(s, 0.49, 0.5);
      },
      switchboard_city: (s) => {
        for (let i = 0; i < 4; i++) {
          tap(s, 0.14 + i * 0.1, 0.3);
          tap(s, 0.14 + i * 0.1, 0.68);
        }
      },
      you_are_the_smell: (s) => {
        dragTo(s, 0.85, 0.58, 60);
      },
      ink_ground: (s) => {
        s.invokeAction("toggle_erase", () => {});
        tap(s, 0.1 + 4.5 * 0.08, 0.2 + 2.5 * 0.1);
        tap(s, 0.1 + 7.5 * 0.08, 0.2 + 2.5 * 0.1);
        s.invokeAction("toggle_erase", () => {});
        dragTo(s, 0.1 + 8.5 * 0.08, 0.2 + 2.5 * 0.1, 4);
      },
      symmetry_thief: (s) => {
        tap(s, 0.5, 0.5);
      },
      salt_and_silence: (s) => {
        for (let i = 0; i < 6; i++) tap(s, 0.5, 0.5);
      },
      echo_cartographer: (s) => {
        tap(s, 0.36, 0.3);
        tap(s, 0.58, 0.68);
        tap(s, 0.8, 0.38);
      },
      tide_ledger: (s) => {
        for (let i = 0; i < 2; i++) tap(s, 0.36, 0.285);
        for (let i = 0; i < 2; i++) tap(s, 0.36, 0.455);
        tap(s, 0.36, 0.625);
      },
      unreliable_lighthouse: (s) => {
        s.invokeAction("toggle_beam", () => {});
        const ship = s.snapshot().targetHint ?? [0.4, 0.35];
        dragTo(s, ship[0], ship[1], 180);
        // Switch to focused beam and finish guiding ferry
        s.invokeAction("toggle_beam", () => {});
        dragTo(s, ship[0], ship[1], 120);
      },
      borrowed_hours: (s) => {
        for (let i = 0; i < 3; i++) s.invokeAction("answer_candid", () => {});
      },
      local_gravity_garden: (s) => {
        for (let i = 0; i < 3; i++) s.invokeAction("launch_stable", () => {});
      },
    };

    for (const id of MECHANIC_IDS) {
      const sim = makeSim(id);
      playTouch[id](sim);
      expect(sim.snapshot().chapterComplete, `Chapter ${id} must complete via touch alone in Minimal mode`).toBe(true);
    }
  });

  it("defines emotional meaning, whyMechanic, hopefulMessage, and concise completionLine for all 19 chapters", () => {
    for (const id of MECHANIC_IDS) {
      const m = CHAPTER_MEANINGS[id];
      expect(m.experience.length, `${id}.experience`).toBeGreaterThan(8);
      expect(m.whyMechanic.length, `${id}.whyMechanic`).toBeGreaterThan(12);
      expect(m.hopefulMessage.length, `${id}.hopefulMessage`).toBeGreaterThan(12);
      expect(m.completionLine.length, `${id}.completionLine`).toBeGreaterThan(6);
      expect(m.completionLine.split(/\s+/).length, `${id}.completionLine must be concise`).toBeLessThanOrEqual(8);
    }
  });

  it("assigns an intentional camera arc profile across all 19 chapters with non-FP views for stepped-back acts", () => {
    const usedProfiles = new Set<string>();
    for (const id of MECHANIC_IDS) {
      const arc = CHAPTER_CAMERA_ARC[id];
      expect(arc).toBeDefined();
      const def = CAMERA_PROFILES[arc.profile];
      expect(def.whyFraming.length).toBeGreaterThan(12);
      usedProfiles.add(arc.profile);
    }
    expect(usedProfiles.size).toBeGreaterThanOrEqual(5);
    expect(CAMERA_PROFILES[CHAPTER_CAMERA_ARC.booked_floor.profile].fpPresence).toBeGreaterThan(0.5);
    expect(CAMERA_PROFILES[CHAPTER_CAMERA_ARC.misheard_street.profile].fpPresence).toBe(0);
    expect(CAMERA_PROFILES[CHAPTER_CAMERA_ARC.unreliable_lighthouse.profile].fpPresence).toBe(0);
    expect(CAMERA_PROFILES[CHAPTER_CAMERA_ARC.local_gravity_garden.profile].fpPresence).toBe(0);
  });
});

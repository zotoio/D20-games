import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CHAPTER_HELP, CHAPTER_MEANINGS, MECHANIC_IDS, MECHANICS } from "../src/content/index.ts";
import { QuietHoursEngine } from "../src/game/index.ts";
import {
  DEFAULT_GUIDANCE_CONFIG,
  EMOTION_PARTICLE_PROFILES,
  GuidanceEnvelope,
  QUALITY_PARTICLE_BUDGETS,
} from "../src/render/guidance.ts";
import { isDrawOnRevealed, isEffectivelyVisible } from "../src/render/renderer.ts";
import { tagInteractable } from "../src/render/sketch-kit.ts";

function stepEnvelope(
  env: GuidanceEnvelope,
  seconds: number,
  params: Omit<Parameters<GuidanceEnvelope["step"]>[0], "dt">,
  dt = 0.1,
) {
  let last = env.step({ dt: 0, ...params });
  const steps = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < steps; i++) {
    last = env.step({ dt, ...params });
  }
  return last;
}

describe("Event-driven lantern guidance envelope", () => {
  it("is strictly zero off-play (title / ending)", () => {
    const env = new GuidanceEnvelope();
    env.pulse(1.0);
    const state = env.step({
      dt: 0.5,
      isPlay: false,
      drawProgress: 1,
      idleSeconds: 20,
      alignDot: -1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(state.rawIntensity).toBe(0);
    expect(state.visualIntensity).toBe(0);
    expect(state.streamActive).toBe(false);
    expect(state.lookAwaySeconds).toBe(0);
  });

  it("rises for the ~4s intro window after draw-on completes, then decays smoothly to resting state", () => {
    const env = new GuidanceEnvelope();
    // During early draw-on, intro has not fired yet
    env.step({
      dt: 0.1,
      isPlay: true,
      drawProgress: 0.2,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(env.currentIntensity).toBeLessThan(0.3);

    // Draw-on settles -> intro window arms & rises strongly
    const introPeak = stepEnvelope(env, 1.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(introPeak.introActive).toBe(true);
    expect(introPeak.rawIntensity).toBeGreaterThan(0.7);
    expect(introPeak.streamActive).toBe(true);

    // Engaged & facing goal after ~7s -> smoothly decays down to near-zero rest floor
    const rested = stepEnvelope(env, 7.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(rested.introActive).toBe(false);
    expect(rested.rawIntensity).toBeLessThanOrEqual(DEFAULT_GUIDANCE_CONFIG.restFloor + 0.005);
    expect(rested.streamActive).toBe(false);
  });

  it("rises after >6s idle and decays back once the player engages again", () => {
    const env = new GuidanceEnvelope();
    // Burn through intro window while actively playing
    stepEnvelope(env, 8.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(env.currentIntensity).toBeLessThanOrEqual(DEFAULT_GUIDANCE_CONFIG.restFloor + 0.005);

    // Idle > 6s ramps guidance up
    const idleUp = stepEnvelope(env, 2.5, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 8.5,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(idleUp.rawIntensity).toBeGreaterThan(0.7);
    expect(idleUp.streamActive).toBe(true);

    // Player moves/interacts -> decays cleanly back to rest
    const backToRest = stepEnvelope(env, 4.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(backToRest.rawIntensity).toBeLessThanOrEqual(DEFAULT_GUIDANCE_CONFIG.restFloor + 0.005);
    expect(backToRest.streamActive).toBe(false);
  });

  it("rises after >6s looking away and clears when the player looks back at the goal", () => {
    const env = new GuidanceEnvelope();
    stepEnvelope(env, 8.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });

    // Looking away for 4s (< 6s threshold) stays quiet
    const earlyAway = stepEnvelope(env, 4.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 0.1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(earlyAway.streamActive).toBe(false);

    // Sustained >6s look-away wakes the lantern ribbon
    const lateAway = stepEnvelope(env, 4.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 0.1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(lateAway.lookAwaySeconds).toBeGreaterThan(6);
    expect(lateAway.rawIntensity).toBeGreaterThan(0.7);
    expect(lateAway.streamActive).toBe(true);

    // Looking back resets lookAwaySeconds immediately and decays
    const lookedBack = stepEnvelope(env, 0.2, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 0.96,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(lookedBack.lookAwaySeconds).toBe(0);
  });

  it("pulses on interaction moments, holds high during help, and respects reducedMotion", () => {
    const env = new GuidanceEnvelope();
    stepEnvelope(env, 8.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });

    env.pulse(0.75);
    const pulsed = env.step({
      dt: 0.05,
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(pulsed.rawIntensity).toBeGreaterThan(0.65);
    expect(pulsed.streamActive).toBe(true);

    const helpFull = stepEnvelope(env, 1.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: true,
      reducedMotion: false,
    });
    expect(helpFull.rawIntensity).toBeGreaterThan(0.95);

    const helpReduced = env.step({
      dt: 0.1,
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: false,
      helpOpen: true,
      reducedMotion: true,
    });
    expect(helpReduced.visualIntensity).toBeLessThan(helpFull.visualIntensity * 0.6);

    // Completed chapters settle to an even quieter rest floor
    const doneRest = stepEnvelope(env, 5.0, {
      isPlay: true,
      drawProgress: 1.0,
      idleSeconds: 0,
      alignDot: 1,
      chapterComplete: true,
      helpOpen: false,
      reducedMotion: false,
    });
    expect(doneRest.rawIntensity).toBeLessThanOrEqual(DEFAULT_GUIDANCE_CONFIG.completeRestFloor + 0.005);
  });

  it("differentiates emotion profiles and scales budgets monotonically across quality presets", () => {
    const calm = EMOTION_PARTICLE_PROFILES.grounded;
    const anxious = EMOTION_PARTICLE_PROFILES.overbooked;
    const storm = EMOTION_PARTICLE_PROFILES.unspoken_storm;
    expect(calm.speedScale).toBeLessThan(anxious.speedScale);
    expect(calm.turbulence).toBeLessThan(anxious.turbulence);
    expect(calm.flicker).toBeLessThan(storm.flicker);
    expect(calm.countScale).toBeLessThan(anxious.countScale);

    expect(QUALITY_PARTICLE_BUDGETS.ultra.maxStreamMotes).toBeGreaterThan(QUALITY_PARTICLE_BUDGETS.high.maxStreamMotes);
    expect(QUALITY_PARTICLE_BUDGETS.high.maxStreamMotes).toBeGreaterThan(QUALITY_PARTICLE_BUDGETS.standard.maxStreamMotes);
    expect(QUALITY_PARTICLE_BUDGETS.standard.showInkRibbon).toBe(false);
    expect(QUALITY_PARTICLE_BUDGETS.ultra.showInkRibbon).toBe(true);
  });
});

describe("Per-chapter help content (all five stages)", () => {
  it("defines unique, non-empty, chapter-specific help entries matching all MECHANIC_IDS", () => {
    expect(MECHANIC_IDS.length).toBe(5);
    const seenObjectGlyphs = new Set<string>();
    const seenGoalGlyphs = new Set<string>();
    const seenShortLines = new Set<string>();

    for (const id of MECHANIC_IDS) {
      expect(MECHANICS[id], `missing mechanic ${id}`).toBeDefined();
      const h = CHAPTER_HELP[id];
      expect(h, `missing CHAPTER_HELP[${id}]`).toBeDefined();
      expect(h.objectLabel.trim().length, `${id}.objectLabel`).toBeGreaterThan(3);
      expect(h.goalLabel.trim().length, `${id}.goalLabel`).toBeGreaterThan(3);
      expect(h.shortLine.trim().length, `${id}.shortLine`).toBeGreaterThan(10);
      expect(h.shortLine.trim().split(/\s+/).length, `${id}.shortLine must be concise`).toBeLessThanOrEqual(12);
      expect(CHAPTER_MEANINGS[id].whyMechanic.length, `${id} meaning must exist for full density`).toBeGreaterThan(12);

      seenObjectGlyphs.add(h.objectGlyph);
      seenGoalGlyphs.add(h.goalGlyph);
      seenShortLines.add(h.shortLine);
    }

    expect(seenObjectGlyphs.size).toBe(5);
    expect(seenGoalGlyphs.size).toBe(5);
    expect(seenShortLines.size).toBe(5);
  });

  it("gates help overlay prose strictly by textDensity and pauses gameplay input while open", () => {
    const viewsPath = path.resolve(import.meta.dirname, "../src/ui/views.ts");
    const src = fs.readFileSync(viewsPath, "utf8");
    expect(src).toContain('if (density === "balanced" || density === "full")');
    expect(src).toContain('if (density === "full")');
    expect(src).toContain("CHAPTER_HELP[id]");
    expect(src).toContain("CHAPTER_MEANINGS[id]");

    const engine = new QuietHoursEngine(false);
    engine.startNewJourney();
    expect(engine.modal).toBe("none");

    // H opens help
    expect(engine.onKeyDown("KeyH", "h")).toBe(true);
    expect(engine.modal).toBe("help");

    // Gameplay simulation does not advance while help overlay is open
    const beforeSnap = engine.snapshot();
    engine.setPointer(0.22, 0.305, true, true);
    const afterSnap = engine.stepFixed(0.25);
    expect(afterSnap.goalCurrent).toBe(beforeSnap.goalCurrent);

    // H again closes help
    expect(engine.onKeyDown("KeyH", "h")).toBe(true);
    expect(engine.modal).toBe("none");

    // ? opens help, Escape dismisses it
    expect(engine.onKeyDown("Slash", "?")).toBe(true);
    expect(engine.modal).toBe("help");
    expect(engine.onKeyDown("Escape", "Escape")).toBe(true);
    expect(engine.modal).toBe("none");

    // High-contrast moved cleanly to KeyI
    const beforeHc = engine.settings.highContrastInk;
    expect(engine.onKeyDown("KeyI", "i")).toBe(true);
    expect(engine.settings.highContrastInk).toBe(!beforeHc);
  });
});

describe("Help glyph hit target & touch clearance", () => {
  it("keeps a >=44px safe-area-aware hit target clear of menu glyph and virtual thumbstick", () => {
    const cssPath = path.resolve(import.meta.dirname, "../src/ui/style.css");
    const css = fs.readFileSync(cssPath, "utf8");

    const helpBlock = /\.help-glyph\s*\{([^}]+)\}/.exec(css)?.[1] ?? "";
    expect(helpBlock.length).toBeGreaterThan(0);

    const wMatch = /width:\s*(\d+)px/.exec(helpBlock);
    const hMatch = /height:\s*(\d+)px/.exec(helpBlock);
    const minW = /min-width:\s*(\d+)px/.exec(helpBlock);
    const minH = /min-height:\s*(\d+)px/.exec(helpBlock);
    const topPx = Number(/top:\s*max\((\d+)px/.exec(helpBlock)?.[1] ?? 0);

    expect(Number(wMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(44);
    expect(Number(hMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(44);
    expect(Number(minW?.[1] ?? 0)).toBeGreaterThanOrEqual(44);
    expect(Number(minH?.[1] ?? 0)).toBeGreaterThanOrEqual(44);
    expect(helpBlock).toContain("env(safe-area-inset-top)");
    expect(helpBlock).toContain("env(safe-area-inset-right)");

    // Corner menu glyph sits at top 12px height 44px -> ends at 56px
    const menuBlock = /\.corner-glyph\s*\{([^}]+)\}/.exec(css)?.[1] ?? "";
    const menuTop = Number(/top:\s*max\((\d+)px/.exec(menuBlock)?.[1] ?? 0);
    const menuH = Number(/height:\s*(\d+)px/.exec(menuBlock)?.[1] ?? 0);
    expect(topPx).toBeGreaterThanOrEqual(menuTop + menuH + 4);

    // Thumbstick sits bottom-left (bottom: 18px, height: 78px -> occupies bottom 96px)
    const thumbBlock = /\.fp-thumbstick\s*\{([^}]+)\}/.exec(css)?.[1] ?? "";
    const thumbBottom = Number(/bottom:\s*max\((\d+)px/.exec(thumbBlock)?.[1] ?? 0);
    const thumbH = Number(/height:\s*(\d+)px/.exec(thumbBlock)?.[1] ?? 0);

    for (const vh of [844, 720, 390]) {
      const helpBottom = topPx + Number(hMatch?.[1] ?? 44);
      const thumbTop = vh - (thumbBottom + thumbH);
      expect(thumbTop - helpBottom, `vertical clearance at viewport height ${vh}`).toBeGreaterThanOrEqual(120);
    }

    // Reduced motion stops glint and draw animations
    expect(css).toContain(".help-glyph.is-glint");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain("body.reduced-motion .help-draw-stroke");
  });

  it("keeps help glyph persistently visible on play screens and fades colliding HUD layers when open", () => {
    const cssPath = path.resolve(import.meta.dirname, "../src/ui/style.css");
    const css = fs.readFileSync(cssPath, "utf8");
    const viewsPath = path.resolve(import.meta.dirname, "../src/ui/views.ts");
    const views = fs.readFileSync(viewsPath, "utf8");

    // Issue 1: body.help-open fades bottom-mist and top-whisper so prose/meaning never overprint
    expect(views).toContain('document.body.classList.toggle("help-open", this.engine.modal === "help")');
    expect(css).toContain("body.help-open .bottom-mist");
    expect(css).toContain("body.help-open .top-whisper");
    expect(css).toContain("opacity: 0 !important");

    // Issue 2: help glyph is always mounted on play and its SVG never animates away to hidden
    expect(views).toContain("this.root.appendChild(this.renderHelpGlyph());");
    expect(css).toMatch(/\.help-glyph \.help-draw-stroke[\s\S]*?animation:\s*none\s*!important/);
    expect(css).toMatch(/\.help-glyph \.help-draw-stroke[\s\S]*?stroke-dashoffset:\s*0\s*!important/);
    expect(css).toMatch(/\.help-glyph \.help-draw-stroke[\s\S]*?opacity:\s*1\s*!important/);
  });
});

describe("First-entry auto mechanic intro (non-blocking & persisted)", () => {
  it("waits for draw-on, opens non-blocking, persists per chapter, dismisses on gesture, and re-offers once after 10s", () => {
    const store = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });

    try {
      const engine = new QuietHoursEngine(false);
      engine.startNewJourney();
      expect(engine.modal).toBe("none");

      // Does not trigger while draw-on is incomplete
      expect(
        engine.updateHelpIntro(0.1, { drawProgress: 0.2, idleSeconds: 0, chapterComplete: false, progressed: false }),
      ).toBe(false);
      expect(engine.helpIntroActive).toBe(false);

      // Activates once the entry line work has drawn in (progress stays below 0.7 until completion)
      expect(
        engine.updateHelpIntro(0.1, { drawProgress: 0.4, idleSeconds: 0, chapterComplete: false, progressed: false }),
      ).toBe(true);
      expect(engine.helpIntroActive).toBe(true);
      expect(engine.helpIntroReason).toBe("first_entry");
      expect(engine.modal).toBe("none");
      expect(engine.seenHelpChapters.has("unquiet_bed")).toBe(true);

      // Dismisses when player performs a tap or gesture
      expect(engine.dismissHelpIntro()).toBe(true);
      expect(engine.helpIntroActive).toBe(false);

      // Re-offers once after >=10s idle without progress
      expect(
        engine.updateHelpIntro(1.0, { drawProgress: 1, idleSeconds: 5, chapterComplete: false, progressed: false }),
      ).toBe(false);
      expect(
        engine.updateHelpIntro(1.0, { drawProgress: 1, idleSeconds: 10.5, chapterComplete: false, progressed: false }),
      ).toBe(true);
      expect(engine.helpIntroActive).toBe(true);
      expect(engine.helpIntroReason).toBe("reoffer");

      // After dismissing re-offer, does NOT nag a third time
      engine.dismissHelpIntro();
      expect(
        engine.updateHelpIntro(12.0, { drawProgress: 1, idleSeconds: 25, chapterComplete: false, progressed: false }),
      ).toBe(false);
      expect(engine.helpIntroActive).toBe(false);

      // Persisted across a fresh engine instance (revisit does NOT auto-play first-entry intro)
      const revisited = new QuietHoursEngine(false);
      expect(revisited.seenHelpChapters.has("unquiet_bed")).toBe(true);
      revisited.jumpToScene("unquiet_bed");
      expect(
        revisited.updateHelpIntro(0.2, { drawProgress: 1, idleSeconds: 0, chapterComplete: false, progressed: false }),
      ).toBe(false);
      expect(revisited.helpIntroActive).toBe(false);

      // Unseen chapter still auto-plays on first entry
      revisited.jumpToScene("crowded_table");
      expect(
        revisited.updateHelpIntro(0.2, { drawProgress: 1, idleSeconds: 0, chapterComplete: false, progressed: false }),
      ).toBe(true);
      expect(revisited.helpIntroActive).toBe(true);
      expect(revisited.helpIntroReason).toBe("first_entry");
      // Dismissed automatically on scene progress
      revisited.updateHelpIntro(0.1, { drawProgress: 1, idleSeconds: 0, chapterComplete: false, progressed: true });
      expect(revisited.helpIntroActive).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: prevStorage });
    }
  });
});

describe("Touch drag, Ink Ground study columns, and hidden choice raycast/commit guards", () => {
  it("filters raycast hits by full ancestor visibility and draw-on opacity threshold", () => {
    const parent = new THREE.Group();
    const child = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9 }),
    );
    parent.add(child);
    expect(isEffectivelyVisible(child)).toBe(true);
    expect(isDrawOnRevealed(child, 0.2)).toBe(true);

    // Hidden parent must exclude visible child mesh
    parent.visible = false;
    expect(child.visible).toBe(true);
    expect(isEffectivelyVisible(child)).toBe(false);

    // Partially drawn-on ancestor (< 0.2) must exclude child
    parent.visible = true;
    parent.userData.drawProgress = 0.1;
    expect(isDrawOnRevealed(child, 0.2)).toBe(false);
    parent.userData.drawProgress = 0.6;
    expect(isDrawOnRevealed(child, 0.2)).toBe(true);

    // Transparent shader/material below threshold is excluded; hit proxy passes through when ancestor revealed
    (child.material as THREE.MeshBasicMaterial).opacity = 0.05;
    expect(isDrawOnRevealed(child, 0.2)).toBe(false);
    child.userData.isHitProxy = true;
    expect(isDrawOnRevealed(child, 0.2)).toBe(true);
  });

  it("gates engine.commitChoice on chapter readiness unless explicitly allowed", () => {
    const engine = new QuietHoursEngine(false);
    engine.jumpToScene("unquiet_bed");
    expect(engine.snapshot().readyToResolve).toBe(false);
    expect(engine.commitChoice("continue")).toBe(false);
    expect(engine.state.currentSceneId).toBe("unquiet_bed");

    engine.invokeSceneAction("arrive_window");
    engine.invokeSceneAction("breathe");
    engine.invokeSceneAction("breathe");
    engine.invokeSceneAction("breathe");
    expect(engine.snapshot().readyToResolve).toBe(true);
    expect(engine.commitChoice("continue")).toBe(true);
    expect(engine.state.currentSceneId).toBe("crowded_table");
  });

  it("builds night-house interactables for each stage and keeps pointer capture wiring", () => {
    const roomsPath = path.resolve(import.meta.dirname, "../src/render/night-rooms.ts");
    const rooms = fs.readFileSync(roomsPath, "utf8");
    expect(rooms).toContain('actionId: "arrive_window"');
    expect(rooms).toContain('actionId: "breathe"');
    expect(rooms).toContain("place_");
    expect(rooms).toContain("light_");
    expect(rooms).toContain('actionId: "walk_out"');

    const appPath = path.resolve(import.meta.dirname, "../src/app/app.ts");
    const appSrc = fs.readFileSync(appPath, "utf8");
    expect(appSrc).toContain("this.inkCanvas.setPointerCapture(ev.pointerId)");
    expect(appSrc).toContain("lostpointercapture");
    expect(appSrc).toContain("this.dragTarget?.dragMode");
    expect(appSrc).toContain("if (!snap.readyToResolve && !snap.chapterComplete)");
  });
});

describe("Follow-up HUD stack, Lighthouse tower raycast, and portrait title fixes", () => {
  it("tags LineSegments edge children alongside Mesh children in tagInteractable", () => {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
    group.add(mesh, lines);

    const meta = { kind: "target" as const, index: 11, dragMode: "beam" as const, label: "Lighthouse Beam" };
    tagInteractable(group, meta);

    expect(group.userData.sketchInteract).toEqual(meta);
    expect(mesh.userData.sketchInteract).toEqual(meta);
    expect(lines.userData.sketchInteract).toEqual(meta);
  });

  it("caps full dialogue to 2 lines, removes duplicate meaning in balanced, and prevents bottom-mist flex collapse", () => {
    const viewsPath = path.resolve(import.meta.dirname, "../src/ui/views.ts");
    const views = fs.readFileSync(viewsPath, "utf8");
    const balancedBlock = /else if \(density === "balanced"\) \{([\s\S]*?)\} else \{/.exec(views)?.[1] ?? "";
    expect(balancedBlock.length).toBeGreaterThan(0);
    expect(balancedBlock).not.toContain("whisper-meaning");
    expect(views).toContain("snapshot.liveDialogue.slice(-2)");
    expect(views).toContain("is-older");

    const cssPath = path.resolve(import.meta.dirname, "../src/ui/style.css");
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(/\.mist-prose\s*>\s*\*[\s\S]*?flex-shrink:\s*0/);
    expect(css).toMatch(/\.whisper-meaning\s*\{[\s\S]*?margin:\s*2px auto 0/);
    expect(css).toMatch(/\.whisper-dialogue\.is-older\s*\{[\s\S]*?opacity:\s*0\.56/);
    expect(css).toMatch(/\.scene-whisper-title\s*\{[\s\S]*?white-space:\s*normal/);
  });

  it("maps the five night stages onto distinct first-person rooms", () => {
    const roomsPath = path.resolve(import.meta.dirname, "../src/render/night-rooms.ts");
    const rooms = fs.readFileSync(roomsPath, "utf8");
    expect(rooms).toContain("buildUnquietBed");
    expect(rooms).toContain("buildCrowdedTable");
    expect(rooms).toContain("buildDarkHall");
    expect(rooms).toContain("buildStormPane");
    expect(rooms).toContain("buildOpenDoor");
    expect(rooms).toContain('wall: "#868e9e"');
    expect(rooms).not.toContain('wall: "#d6c7a8"');
    expect(rooms).toContain("makeRockingChair3D");
    const kit = fs.readFileSync(path.resolve(import.meta.dirname, "../src/render/sketch-kit.ts"), "utf8");
    expect(kit).toContain("TubeGeometry(rockerCurve, 28, rockerTube");
    expect(kit).toContain("rockerTube = 0.038");
  });
});

import {
  ACT_IDS,
  ACTS,
  ACT_VISUALS,
  CHAPTER_HELP,
  CHAPTER_MEANINGS,
  CHAPTER_VISUALS,
  ENDING_IDS,
  MECHANICS,
  type MechanicId,
  PALETTES,
} from "../content/index.ts";
import type { QuietHoursEngine } from "../game/index.ts";
import {
  ACT_COPY,
  ENDING_COPY,
  SCENE_NARRATIVE,
  SPEAKERS,
  buildEndingMemoryNotes,
} from "../narrative/index.ts";
import type { GraphicsQuality, SceneSnapshot, TextDensity } from "../world/index.ts";
import { clear, createCornerGlyphSvg, el } from "./dom.ts";
import {
  createBrushArrowSvg,
  createGesturePictogramSvg,
  createGoalPictogramSvg,
  createHelpGlyphSvg,
  createObjectPictogramSvg,
} from "./help-pictograms.ts";

export class QuietHoursUi {
  private readonly root: HTMLElement;
  private readonly engine: QuietHoursEngine;
  private readonly onUserGesture: () => void;
  private readonly onThumbstick?: (tx: number, ty: number) => void;
  private lastKey = "";
  private showFullLetter = false;
  private readonly glintedChapters = new Set<MechanicId>();
  private lastGlintChapter: MechanicId | null = null;

  constructor(
    root: HTMLElement,
    engine: QuietHoursEngine,
    onUserGesture: () => void,
    onThumbstick?: (tx: number, ty: number) => void,
  ) {
    this.root = root;
    this.engine = engine;
    this.onUserGesture = onUserGesture;
    this.onThumbstick = onThumbstick;
  }

  applyAccessibilityClasses(): void {
    document.body.classList.toggle("dyslexia", this.engine.settings.dyslexiaFont);
    document.body.classList.toggle("high-contrast", this.engine.settings.highContrastInk);
    document.body.classList.toggle("reduced-motion", this.engine.settings.reducedMotion);
    document.body.classList.toggle("help-open", this.engine.modal === "help");
    document.body.setAttribute("data-density", this.engine.settings.textDensity);
  }

  sync(snapshot: SceneSnapshot, force = false): void {
    this.applyAccessibilityClasses();
    const state = this.engine.state;
    const key = [
      this.engine.page,
      this.engine.modal,
      this.engine.hasSave,
      state.currentSceneId,
      state.activeEnding ?? "",
      state.halvesReunited,
      state.truthsSpoken,
      state.debtsSettled,
      state.hoursBorrowed,
      state.roomsRemembered.length,
      state.journalEntries.length,
      state.unlockedEndings.length,
      state.npcMemories.nora?.rewindsWitnessed ?? 0,
      snapshot.statusLine,
      snapshot.suggestedChoiceId,
      snapshot.readyToResolve,
      snapshot.liveEmotion,
      snapshot.liveDialogue.map((d) => d.text).join("|"),
      snapshot.buttons.map((b) => `${b.id}:${b.active ? 1 : 0}`).join(","),
      snapshot.meters.map((m) => m.display).join(","),
      this.engine.settings.muted,
      this.engine.settings.masterVolume,
      this.engine.settings.ambientIntensity,
      this.engine.settings.textDensity,
      this.engine.settings.graphicsQuality,
      this.engine.settings.dyslexiaFont,
      this.engine.settings.highContrastInk,
      this.engine.settings.reducedMotion,
      snapshot.goalCurrent ?? -1,
      snapshot.chapterComplete ? 1 : 0,
      this.showFullLetter ? 1 : 0,
      this.engine.helpIntroActive ? 1 : 0,
      this.engine.helpIntroReason ?? "",
    ].join("#");

    if (!force && key === this.lastKey) return;
    this.lastKey = key;

    clear(this.root);

    // Always mount the single tiny translucent corner glyph (never a bulky nav bar!)
    this.root.appendChild(this.renderCornerGlyph());

    if (this.engine.page === "title") {
      this.root.appendChild(this.renderTitle());
    } else if (this.engine.page === "ending" && state.activeEnding) {
      this.root.appendChild(this.renderEnding());
    } else {
      this.root.appendChild(this.renderHelpGlyph());
      this.root.appendChild(this.renderTopWhisper(snapshot));
      this.root.appendChild(this.renderBottomMist(snapshot));
      if (this.onThumbstick) {
        this.root.appendChild(this.renderThumbstick());
      }
    }

    if (this.engine.modal === "help") {
      this.root.appendChild(this.renderHelpOverlay());
    } else if (this.engine.modal !== "none") {
      this.root.appendChild(this.renderMistOverlay());
    } else if (this.engine.page === "play" && this.engine.helpIntroActive) {
      this.root.appendChild(this.renderHelpIntroStrip());
    }
  }

  /** Hand-drawn corner help glyph (`H` or `?`) etched cleanly beneath the menu sigil. */
  private renderHelpGlyph(): HTMLElement {
    const open = this.engine.modal === "help";
    const sceneId = this.engine.state.currentSceneId;
    const shouldGlint =
      !open &&
      !this.engine.settings.reducedMotion &&
      this.lastGlintChapter !== sceneId &&
      !this.glintedChapters.has(sceneId);
    if (shouldGlint) {
      this.glintedChapters.add(sceneId);
      this.lastGlintChapter = sceneId;
    } else if (this.lastGlintChapter !== sceneId) {
      this.lastGlintChapter = sceneId;
    }
    const helpBtn = el(
      "button",
      {
        className: `help-glyph ${open ? "is-open" : ""} ${shouldGlint ? "is-glint" : ""}`.trim(),
        ariaLabel: open ? "Close how to play overlay" : "How to play this chapter (H or ?)",
        ariaExpanded: open ? "true" : "false",
        title: "How to play (H or ?)",
        type: "button",
      },
      [createHelpGlyphSvg()],
    );
    helpBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.onUserGesture();
      this.engine.openModal(open ? "none" : "help");
    });
    return helpBtn;
  }

  private buildHelpPictoRow(id: MechanicId): HTMLElement {
    const help = CHAPTER_HELP[id];
    return el("div", { className: "help-picto-row" }, [
      el(
        "div",
        {
          className: "help-picto-step",
          ariaLabel: `Gesture: ${help.gesture}`,
        },
        [createGesturePictogramSvg(help.gesture)],
      ),
      createBrushArrowSvg(190),
      el(
        "div",
        {
          className: "help-picto-step",
          ariaLabel: `Object: ${help.objectLabel}`,
        },
        [createObjectPictogramSvg(help.objectGlyph)],
      ),
      createBrushArrowSvg(340),
      el(
        "div",
        {
          className: "help-picto-step is-goal",
          ariaLabel: `Goal: ${help.goalLabel}`,
        },
        [createGoalPictogramSvg(help.goalGlyph)],
      ),
    ]);
  }

  /**
   * Brief, non-blocking mechanic introduction strip played on first entry (or single 10s re-offer).
   * Pointer-events pass straight through to the 3D scene so gameplay is never paused or blocked.
   */
  private renderHelpIntroStrip(): HTMLElement {
    const id = this.engine.state.currentSceneId;
    const help = CHAPTER_HELP[id];
    const meaning = CHAPTER_MEANINGS[id];
    const density = this.engine.settings.textDensity;
    const kids: HTMLElement[] = [this.buildHelpPictoRow(id)];
    if (density === "balanced" || density === "full") {
      kids.push(el("p", { className: "help-short-line", text: help.shortLine }));
    }
    if (density === "full") {
      kids.push(el("p", { className: "help-hopeful-line", text: meaning.hopefulMessage }));
    }
    const strip = el(
      "aside",
      {
        className: `help-intro help-intro--${density}`,
        role: "status",
        ariaLabel: `How to play: ${help.shortLine}`,
        dataDensity: density,
      },
      [el("div", { className: `help-intro-band help-intro-band--${density}` }, kids)],
    );
    strip.setAttribute("aria-live", "polite");
    strip.dataset.reason = this.engine.helpIntroReason ?? "first_entry";
    return strip;
  }

  /**
   * Visual-first translucent charcoal help overlay for the CURRENT chapter.
   * Respects textDensity strictly:
   *   - minimal: pictograms ONLY (zero prose sentences)
   *   - balanced: pictograms + ONE short chapter-specific line
   *   - full: pictograms + short line + chapter's why/meaning from CHAPTER_MEANINGS
   */
  private renderHelpOverlay(): HTMLElement {
    const id = this.engine.state.currentSceneId;
    const meta = MECHANICS[id];
    const help = CHAPTER_HELP[id];
    const meaning = CHAPTER_MEANINGS[id];
    const density = this.engine.settings.textDensity;

    const kids: HTMLElement[] = [this.buildHelpPictoRow(id)];
    if (density === "balanced" || density === "full") {
      kids.push(el("p", { className: "help-short-line", text: help.shortLine }));
    }
    if (density === "full") {
      kids.push(
        el("p", {
          className: "help-meaning-line",
          text: `${meaning.experience}. ${meaning.whyMechanic}`,
        }),
      );
      kids.push(
        el("p", {
          className: "help-hopeful-line",
          text: meaning.hopefulMessage,
        }),
      );
    }

    const sheet = el(
      "div",
      {
        className: `help-sketch-band help-sketch-band--${density}`,
        dataDensity: density,
      },
      kids,
    );

    const overlay = el(
      "div",
      {
        className: "help-overlay",
        role: "dialog",
        ariaLabel: `How to play: ${meta.title}. Tap anywhere or press Escape to close.`,
        dataModal: "help",
        dataDensity: density,
      },
      [sheet],
    );
    overlay.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
    });
    overlay.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.onUserGesture();
      this.engine.openModal("none");
    });
    return overlay;
  }

  /** Single tiny translucent corner glyph that breathes gently and opens the feathered mist menu. */
  private renderCornerGlyph(): HTMLElement {
    const open = this.engine.modal !== "none";
    const glyphBtn = el(
      "button",
      {
        className: `corner-glyph ${open ? "is-open" : ""}`,
        ariaLabel: open ? "Close quiet menu" : "Open quiet menu and settings",
        ariaExpanded: open ? "true" : "false",
        title: "Menu, Sound & Care (Esc)",
        type: "button",
      },
      [createCornerGlyphSvg()],
    );
    glyphBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal(open ? "none" : "settings");
    });
    return glyphBtn;
  }

  private renderTitle(): HTMLElement {
    const enterBtn = el("button", {
      className: "ink-action ink-action--primary",
      text: "Begin the night",
      type: "button",
    });
    enterBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.startNewJourney();
    });

    const actions: HTMLElement[] = [enterBtn];
    if (this.engine.hasSave) {
      const resumeBtn = el("button", {
        className: "ink-action",
        text: "Continue your walk",
        type: "button",
      });
      resumeBtn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.resumeJourney();
      });
      actions.push(resumeBtn);
    }

    const chaptersBtn = el("button", {
      className: "ink-action ink-action--whisper",
      text: "Chapters",
      type: "button",
    });
    chaptersBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("chapters");
    });
    actions.push(chaptersBtn);

    return el("section", { className: "floating-title", dataPage: "title" }, [
      el("div", { className: "title-stack" }, [
        el("p", { className: "whisper-kicker", text: "ONE NIGHT" }),
        el("h1", { className: "title-display", text: "Quiet Hours" }),
        el("p", {
          className: "title-poetic",
          text: "A small coastal home, a restless night, and a walk toward dawn.",
        }),
        el("div", { className: "floating-actions" }, actions),
      ]),
      this.renderCareNote(true),
    ]);
  }

  private renderCareNote(compact = false): HTMLElement {
    const link = el("a", { className: "care-link", text: "findahelpline.com" });
    link.href = "https://findahelpline.com/";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return el(
      "aside",
      { className: `care-note ${compact ? "care-note--whisper" : ""}`, ariaLabel: "A quiet note" },
      [
        el("span", { className: "care-heading", text: "A quiet note" }),
        el("p", { className: "care-copy" }, [
          document.createTextNode(
            compact
              ? "If tonight feels heavy, quiet free support is always open at "
              : "If nights feel heavy right now, you do not have to carry them alone. Quiet, free, confidential support is always open at ",
          ),
          link,
          document.createTextNode(" · Lifeline 13\u00a011\u00a014 · 988."),
        ]),
      ],
    );
  }

  /** Borderless floating top-left act and scene whisper plus a five-lantern night journey rope. */
  private renderTopWhisper(snapshot: SceneSnapshot): HTMLElement {
    const meta = MECHANICS[this.engine.state.currentSceneId];
    const act = ACTS[meta.actId];
    const actVis = ACT_VISUALS[meta.actId];
    const pal = PALETTES[snapshot.liveEmotion];
    const density = this.engine.settings.textDensity;

    const titleKids: HTMLElement[] = [
      el("span", { className: "act-whisper", text: `${act.roman} · ${actVis.shortTitle}` }),
      el("h2", { className: "scene-whisper-title", text: meta.title }),
    ];
    if (density !== "minimal") {
      titleKids.push(el("span", { className: "scene-whisper-loc", text: `${meta.location} · ${pal.label}` }));
    }

    const goal = SCENE_NARRATIVE[this.engine.state.currentSceneId].objective;
    return el("header", { className: "top-whisper", dataPage: this.engine.page }, [
      el("div", { className: "top-whisper-title" }, titleKids),
      el("p", { className: "stage-goal-line", text: goal }),
      this.renderLanternRope(),
    ]);
  }

  /** Delicate feathered charcoal virtual thumbstick for mobile/touch movement (no opaque box!). */
  private renderThumbstick(): HTMLElement {
    const knob = el("span", { className: "fp-thumbstick-knob" });
    const base = el("div", { className: "fp-thumbstick", ariaLabel: "Move Mara" }, [knob]);
    let activeId: number | null = null;
    let cx = 0;
    let cy = 0;
    const maxR = 32;

    const reset = () => {
      activeId = null;
      knob.style.transform = "translate(0px, 0px)";
      this.onThumbstick?.(0, 0);
    };

    base.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
      this.onUserGesture();
      activeId = ev.pointerId;
      const r = base.getBoundingClientRect();
      cx = r.left + r.width * 0.5;
      cy = r.top + r.height * 0.5;
      base.setPointerCapture(ev.pointerId);
    });
    base.addEventListener("pointermove", (ev) => {
      if (activeId !== ev.pointerId) return;
      ev.stopPropagation();
      const dx = ev.clientX - cx;
      const dy = ev.clientY - cy;
      const dist = Math.hypot(dx, dy);
      const scale = dist > maxR ? maxR / dist : 1;
      const sx = dx * scale;
      const sy = dy * scale;
      knob.style.transform = `translate(${sx}px, ${sy}px)`;
      this.onThumbstick?.(sx / maxR, sy / maxR);
    });
    base.addEventListener("pointerup", (ev) => {
      if (activeId === ev.pointerId) reset();
    });
    base.addEventListener("pointercancel", (ev) => {
      if (activeId === ev.pointerId) reset();
    });
    return base;
  }

  /** Delicate hanging rope of five lanterns, one per room, showing progress toward dawn. */
  private renderLanternRope(): HTMLElement {
    const s = this.engine.state;
    const groups: HTMLElement[] = [];
    for (const actId of ACT_IDS) {
      const act = ACTS[actId];
      const pips = act.scenes.map((sceneId) => {
        const outcome = s.sceneOutcomes[sceneId];
        const current = s.currentSceneId === sceneId;
        const tone = outcome
          ? outcome.stance === "honest" || outcome.stance === "reconciled"
            ? "is-warm"
            : "is-drift"
          : "";
        const btn = el("button", {
          className: `rope-lantern ${current ? "is-current" : ""} ${tone}`,
          type: "button",
          ariaLabel: `${MECHANICS[sceneId].number}. ${MECHANICS[sceneId].title}`,
          title: `${MECHANICS[sceneId].number}. ${MECHANICS[sceneId].title}`,
        });
        btn.addEventListener("click", () => {
          this.onUserGesture();
          this.engine.openModal("chapters");
        });
        return btn;
      });
      groups.push(
        el("span", { className: "rope-group" }, [
          el("span", { className: "rope-numeral", text: act.roman.replace("Act ", "") }),
          ...pips,
        ]),
      );
    }
    return el("nav", { className: "lantern-rope", ariaLabel: "Journey progress" }, groups);
  }

  /**
   * Borderless floating objective & choice mist zone.
   * Minimal (default): crisp icon + 2–4 word goal chip + concise icon choices.
   * Balanced / Full: reveals full opening prose & live dialogue transcript.
   */
  private renderBottomMist(snapshot: SceneSnapshot): HTMLElement {
    const id = this.engine.state.currentSceneId;
    const meta = MECHANICS[id];
    const vis = CHAPTER_VISUALS[id];
    const meaning = CHAPTER_MEANINGS[id];
    const narrative = SCENE_NARRATIVE[id];
    const density = this.engine.settings.textDensity;
    const openingText =
      !this.engine.state.halvesReunited && narrative.splitOpening ? narrative.splitOpening : narrative.opening;

    const textStack: HTMLElement[] = [];

    // Diegetic concise goal chip (always crystal clear at a glance!)
    const done = Boolean(snapshot.chapterComplete);
    const goalText = done
      ? `${vis.doneShort}`
      : snapshot.goalTarget && snapshot.goalTarget >= 2
        ? `${vis.goalShort} · ${snapshot.goalCurrent ?? 0}/${snapshot.goalTarget}`
        : vis.goalShort;
    textStack.push(
      el("div", { className: `goal-chip ${done ? "is-done" : ""}` }, [
        el("span", { className: "goal-chip-icon", text: done ? "✦" : vis.goalIcon }),
        el("span", { className: "goal-chip-text", text: goalText }),
      ]),
    );

    // After completion, sketch the ONE short charcoal insight line naming the feeling/reframe.
    if (done) {
      textStack.push(el("p", { className: "completion-insight", text: meaning.completionLine }));
    }

    if (density === "minimal") {
      // Content-driven featured live line (e.g. Nora's rewind reply in Borrowed Hours)
      const featuredLine = vis.showFeaturedDialogue
        ? snapshot.liveDialogue[snapshot.liveDialogue.length - 1]
        : undefined;
      if (featuredLine) {
        textStack.push(
          el("p", { className: "whisper-dialogue" }, [
            el("span", { className: "speaker-whisper", text: `${SPEAKERS[featuredLine.speaker].name} · ` }),
            document.createTextNode(`“${featuredLine.text}”`),
          ]),
        );
      }
    } else if (density === "balanced") {
      const latestLine = snapshot.liveDialogue[snapshot.liveDialogue.length - 1];
      textStack.push(el("p", { className: "whisper-opening", text: openingText }));
      if (latestLine) {
        textStack.push(
          el("p", { className: "whisper-dialogue" }, [
            el("span", { className: "speaker-whisper", text: `${SPEAKERS[latestLine.speaker].name} · ` }),
            document.createTextNode(`“${latestLine.text}”`),
          ]),
        );
      }
      textStack.push(el("p", { className: "whisper-status", text: snapshot.statusLine }));
      textStack.push(this.renderMeterThreads(snapshot));
    } else {
      textStack.push(el("p", { className: "whisper-opening", text: openingText }));
      textStack.push(
        el("p", {
          className: "whisper-meaning",
          text: `${meaning.experience} · ${meaning.whyMechanic} ${meaning.hopefulMessage}`,
        }),
      );
      // Cap visible dialogue at the 2 most recent lines and softly fade the older one.
      const recentDialogue = snapshot.liveDialogue.slice(-2);
      if (recentDialogue.length > 0) {
        const dialogueList = recentDialogue.map((line, i) => {
          const isOlder = recentDialogue.length > 1 && i === 0;
          return el("p", { className: `whisper-dialogue ${isOlder ? "is-older" : ""}`.trim() }, [
            el("span", { className: "speaker-whisper", text: `${SPEAKERS[line.speaker].name} · ` }),
            document.createTextNode(`“${line.text}”`),
          ]);
        });
        textStack.push(el("div", { className: "whisper-dialogue-stack" }, dialogueList));
      }
      textStack.push(el("p", { className: "whisper-status", text: snapshot.statusLine }));
      textStack.push(this.renderMeterThreads(snapshot));
    }

    // Content-driven minimal action visibility: keep every action without a direct
    // canvas pointer equivalent reachable by touch alone in minimal mode (zero scene-ID checks).
    const allowedMinimal = vis.minimalActions;
    const visibleButtons =
      density === "minimal"
        ? allowedMinimal && allowedMinimal.length > 0
          ? snapshot.buttons.filter((b) => allowedMinimal.includes(b.id))
          : []
        : snapshot.buttons;

    const actionWhispers = visibleButtons.map((b) => {
      const cls = [
        "ink-action",
        "ink-action--compact",
        b.emphasis === "primary" ? "ink-action--primary" : "",
        b.emphasis === "warn" ? "ink-action--warn" : "",
        b.active ? "is-active" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const btn = el("button", { className: cls, text: b.label, type: "button" });
      btn.dataset.action = b.id;
      btn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.invokeSceneAction(b.id);
      });
      return btn;
    });

    const choiceLinks = meta.effects.length <= 1 ? [] : meta.effects.map((eff) => {
      const copy = narrative.choices[eff.id];
      const cVis = vis.choices[eff.id];
      const suggested = snapshot.suggestedChoiceId === eff.id;
      const kids: HTMLElement[] =
        density === "minimal" && cVis
          ? [
              el("span", { className: "choice-icon", text: cVis.icon }),
              el("span", { className: "choice-whisper-label", text: cVis.shortLabel }),
              ...(suggested && done ? [el("span", { className: "choice-arrow", text: "→" })] : []),
            ]
          : [el("span", { className: "choice-whisper-label", text: copy?.label ?? eff.id })];
      if (density === "full" && copy?.detail) {
        kids.push(el("span", { className: "choice-whisper-detail", text: copy.detail }));
      }
      const btn = el(
        "button",
        {
          className: `choice-whisper choice-pebble ${suggested ? "is-suggested" : ""} ${suggested && done ? "is-ready" : ""}`,
          type: "button",
        },
        kids,
      );
      btn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.commitChoice(eff.id, { allowEarly: true });
      });
      return btn;
    });

    return el(
      "section",
      { className: `bottom-mist bottom-mist--${density}`, dataDensity: density },
      [
        el("div", { className: "mist-prose" }, textStack),
        el("div", { className: "mist-controls" }, [
          ...(actionWhispers.length > 0 ? [el("div", { className: "action-whispers" }, actionWhispers)] : []),
          el("div", { className: "choice-whispers" }, choiceLinks),
        ]),
      ],
    );
  }

  private renderMeterThreads(snapshot: SceneSnapshot): HTMLElement {
    const items = snapshot.meters.map((m) => {
      const fill = el("span", { className: `thread-fill ${m.tone === "warn" ? "is-warn" : ""}` });
      fill.style.width = `${Math.round(Math.max(0, Math.min(1, m.value)) * 100)}%`;
      return el("span", { className: "meter-thread" }, [
        el("span", { className: "thread-label", text: `${m.label} · ${m.display}` }),
        el("span", { className: "thread-track" }, [fill]),
      ]);
    });
    return el("div", { className: "meter-threads" }, items);
  }

  private renderEnding(): HTMLElement {
    const state = this.engine.state;
    const endingId = state.activeEnding ?? "dawn";
    const copy = ENDING_COPY[endingId];
    const density = this.engine.settings.textDensity;
    const expanded = this.showFullLetter || density !== "minimal";
    const notes = buildEndingMemoryNotes({
      truthsSpoken: state.truthsSpoken,
      debtsSettled: state.debtsSettled,
      halvesReunited: state.halvesReunited,
      hoursBorrowed: state.hoursBorrowed,
      roomsRemembered: state.roomsRemembered,
      noraRewinds: state.npcMemories.nora?.rewindsWitnessed ?? 0,
    });

    const medallions = el("div", { className: "ending-medallions" }, [
      el("span", { className: "ending-medallion" }, [
        el("span", { className: "medallion-icon", text: "✦" }),
        el("span", { className: "medallion-val", text: String(state.truthsSpoken) }),
        el("span", { className: "medallion-label", text: "Truths" }),
      ]),
      el("span", { className: "ending-medallion" }, [
        el("span", { className: "medallion-icon", text: "═" }),
        el("span", { className: "medallion-val", text: String(state.debtsSettled) }),
        el("span", { className: "medallion-label", text: "Mended" }),
      ]),
      el("span", { className: "ending-medallion" }, [
        el("span", { className: "medallion-icon", text: "⌂" }),
        el("span", { className: "medallion-val", text: String(state.roomsRemembered.length) }),
        el("span", { className: "medallion-label", text: "Rooms" }),
      ]),
      el("span", { className: "ending-medallion" }, [
        el("span", { className: "medallion-icon", text: "◷" }),
        el("span", { className: "medallion-val", text: String(state.hoursBorrowed) }),
        el("span", { className: "medallion-label", text: "Borrowed" }),
      ]),
    ]);

    const mapBtn = el("button", {
      className: "ink-action ink-action--primary",
      text: "Branches",
      type: "button",
    });
    mapBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("chapters");
    });

    const restartBtn = el("button", {
      className: "ink-action",
      text: "Play again",
      type: "button",
    });
    restartBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.showFullLetter = false;
      this.engine.startNewJourney();
    });

    const letterBtn =
      density === "minimal"
        ? el("button", {
            className: "ink-action ink-action--whisper",
            text: this.showFullLetter ? "Hide letter" : "Read letter",
            type: "button",
          })
        : null;
    if (letterBtn) {
      letterBtn.addEventListener("click", () => {
        this.onUserGesture();
        this.showFullLetter = !this.showFullLetter;
        this.sync(this.engine.snapshot(), true);
      });
    }

    return el("section", { className: "floating-ending", dataPage: "ending" }, [
      el("div", { className: "ending-scroll" }, [
        el("p", { className: "whisper-kicker", text: `ENDING · ${state.unlockedEndings.length}/${ENDING_IDS.length}` }),
        el("h1", { className: "title-display", text: copy.title }),
        el("blockquote", { className: "ending-whisper-quote", text: copy.closingLine }),
        medallions,
        ...(expanded
          ? [
              ...copy.paragraphs.map((p) => el("p", { className: "ending-paragraph", text: p })),
              el(
                "ul",
                { className: "memory-whispers" },
                notes.map((n) => el("li", { text: n })),
              ),
            ]
          : []),
        el("div", { className: "floating-actions" }, [mapBtn, restartBtn, ...(letterBtn ? [letterBtn] : [])]),
        this.renderCareNote(true),
      ]),
    ]);
  }

  /** Soft full-viewport feathered paper-mist overlay (ZERO rectangular modal card or border!). */
  private renderMistOverlay(): HTMLElement {
    const closeBtn = el("button", {
      className: "ink-action ink-action--whisper",
      text: "Return to the night",
      type: "button",
    });
    closeBtn.addEventListener("click", () => this.engine.openModal("none"));

    const tabBtn = (label: string, target: "settings" | "journal" | "chapters") => {
      const b = el("button", {
        className: `mist-tab ${this.engine.modal === target ? "is-active" : ""}`,
        text: label,
        type: "button",
      });
      b.addEventListener("click", () => {
        this.onUserGesture();
        if (this.engine.modal !== target) this.engine.openModal(target);
      });
      return b;
    };

    const bodyNodes: HTMLElement[] = [];
    if (this.engine.modal === "journal") {
      bodyNodes.push(...this.renderJournalBody());
    } else if (this.engine.modal === "chapters") {
      bodyNodes.push(...this.renderChaptersBody());
    } else if (this.engine.modal === "settings") {
      bodyNodes.push(...this.renderSettingsBody());
    }

    // Keep `.modal-card` semantic hook inside the borderless feathered mist sheet
    const sheet = el("div", { className: "mist-sheet modal-card", dataModal: this.engine.modal }, [
      el("div", { className: "mist-head" }, [
        el("nav", { className: "mist-tabs", ariaLabel: "Quiet menu sections" }, [
          tabBtn("Quiet Menu", "settings"),
          tabBtn("Memory Ledger", "journal"),
          tabBtn("Chapter Map", "chapters"),
        ]),
        closeBtn,
      ]),
      el("div", { className: "mist-body" }, bodyNodes),
    ]);

    const overlay = el("div", { className: "mist-overlay" }, [sheet]);
    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) this.engine.openModal("none");
    });
    return overlay;
  }

  private renderJournalBody(): HTMLElement[] {
    const s = this.engine.state;
    const noraRewinds = s.npcMemories.nora?.rewindsWitnessed ?? 0;
    const flags = el("div", { className: "flag-whispers" }, [
      this.flagWhisper("Truths spoken", String(s.truthsSpoken)),
      this.flagWhisper("Accounts settled", String(s.debtsSettled)),
      this.flagWhisper("Split shift", s.halvesReunited ? "Reunited" : "Split"),
      this.flagWhisper("Hours borrowed", String(s.hoursBorrowed)),
      this.flagWhisper("Rooms entered", String(s.roomsRemembered.length)),
      this.flagWhisper("Nora remembers", `${noraRewinds} rewind${noraRewinds === 1 ? "" : "s"}`),
      this.flagWhisper("Endings found", `${s.unlockedEndings.length}/${ENDING_IDS.length}`),
    ]);

    const entries =
      s.journalEntries.length > 0
        ? el(
            "ul",
            { className: "memory-whispers" },
            s.journalEntries.map((e) => el("li", { text: `${e.title} — ${e.line}` })),
          )
        : el("p", { className: "whisper-status", text: "The ledger pages are still waiting." });

    const npcNotes: HTMLElement[] = [];
    for (const [npcId, mem] of Object.entries(s.npcMemories)) {
      if (mem.notes.length === 0 && mem.rewindsWitnessed === 0) continue;
      const speaker = SPEAKERS[npcId as keyof typeof SPEAKERS];
      npcNotes.push(
        el("p", {
          className: "whisper-dialogue",
          text: `${speaker ? speaker.name : npcId} — ${mem.notes[mem.notes.length - 1] ?? ""}${mem.rewindsWitnessed > 0 ? ` (${mem.rewindsWitnessed} rewind${mem.rewindsWitnessed === 1 ? "" : "s"} remembered)` : ""}`,
        }),
      );
    }

    const curMeaning = CHAPTER_MEANINGS[s.currentSceneId];
    return [
      flags,
      el("h3", { className: "mist-subheading", text: `Why this chapter: ${MECHANICS[s.currentSceneId].title}` }),
      el("p", { className: "whisper-meaning", text: `${curMeaning.experience}. ${curMeaning.whyMechanic}` }),
      el("p", { className: "completion-insight", text: curMeaning.hopefulMessage }),
      el("h3", { className: "mist-subheading", text: "Pages written" }),
      entries,
      ...(npcNotes.length > 0
        ? [el("h3", { className: "mist-subheading", text: "What Saltmere remembers" }), ...npcNotes]
        : []),
    ];
  }

  private flagWhisper(label: string, val: string): HTMLElement {
    return el("div", { className: "flag-whisper" }, [
      el("span", { className: "flag-label", text: label }),
      el("span", { className: "flag-val", text: val }),
    ]);
  }

  private renderChaptersBody(): HTMLElement[] {
    const s = this.engine.state;
    return ACT_IDS.map((actId) => {
      const act = ACTS[actId];
      const copy = ACT_COPY[actId];
      const buttons = act.scenes.map((sceneId: MechanicId) => {
        const meta = MECHANICS[sceneId];
        const done = s.sceneOutcomes[sceneId];
        const current = s.currentSceneId === sceneId && this.engine.page === "play";
        const btn = el("button", {
          className: `chapter-whisper ${current ? "is-current" : done ? "is-visited" : ""}`,
          text: `${meta.number}. ${meta.title}`,
          type: "button",
        });
        btn.addEventListener("click", () => {
          this.onUserGesture();
          this.engine.jumpToScene(sceneId);
        });
        return btn;
      });
      return el("div", { className: "chapter-group" }, [
        el("h3", { className: "mist-subheading", text: `${act.roman} — ${act.title} · ${copy.theme}` }),
        el("div", { className: "chapter-list" }, buttons),
      ]);
    });
  }

  private renderSettingsBody(): HTMLElement[] {
    const st = this.engine.settings;
    const rows: HTMLElement[] = [];

    // Text Density (Default: Minimal)
    const densityBtns = (["minimal", "balanced", "full"] as readonly TextDensity[]).map((d) => {
      const b = el("button", {
        className: `mist-choice ${st.textDensity === d ? "is-active" : ""}`,
        text: d[0]!.toUpperCase() + d.slice(1),
        type: "button",
      });
      b.addEventListener("click", () => this.engine.updateSettings({ textDensity: d }));
      return b;
    });
    rows.push(
      el("div", { className: "setting-whisper" }, [
        el("span", { text: "Text Density" }),
        el("div", { className: "setting-choices" }, densityBtns),
      ]),
    );

    // Sound: Mute + Master Volume + Ambient Intensity
    const vol = el("input", { type: "range", ariaLabel: "Master volume", className: "hairline-slider" });
    vol.min = "0";
    vol.max = "1";
    vol.step = "0.05";
    vol.value = String(st.masterVolume);
    const volPct = el("span", { className: "setting-val", text: `${Math.round(st.masterVolume * 100)}%` });
    vol.addEventListener("input", () => {
      this.onUserGesture();
      const val = Number(vol.value);
      volPct.textContent = `${Math.round(val * 100)}%`;
      this.engine.updateSettings({ masterVolume: val, muted: false });
    });
    const muteToggle = el("button", {
      className: `mist-choice ${st.muted ? "is-warn" : "is-active"}`,
      text: st.muted ? "Muted" : "On",
      type: "button",
    });
    muteToggle.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.updateSettings({ muted: !st.muted });
    });
    rows.push(
      el("div", { className: "setting-whisper" }, [
        el("span", { text: "Sound" }),
        el("div", { className: "setting-choices" }, [vol, volPct, muteToggle]),
      ]),
    );

    const amb = el("input", { type: "range", ariaLabel: "Ambient intensity", className: "hairline-slider" });
    amb.min = "0";
    amb.max = "1";
    amb.step = "0.05";
    amb.value = String(st.ambientIntensity);
    const ambPct = el("span", { className: "setting-val", text: `${Math.round(st.ambientIntensity * 100)}%` });
    amb.addEventListener("input", () => {
      this.onUserGesture();
      const val = Number(amb.value);
      ambPct.textContent = `${Math.round(val * 100)}%`;
      this.engine.updateSettings({ ambientIntensity: val });
    });
    rows.push(
      el("div", { className: "setting-whisper" }, [
        el("span", { text: "Music & Rain" }),
        el("div", { className: "setting-choices" }, [amb, ambPct]),
      ]),
    );

    // Visual quality
    const qualityBtns = (["auto", "mobile", "low", "medium", "high", "ultra"] as readonly GraphicsQuality[]).map((q) => {
      const b = el("button", {
        className: `mist-choice ${st.graphicsQuality === q || (q === "low" && st.graphicsQuality === "standard") ? "is-active" : ""}`,
        text: q[0]!.toUpperCase() + q.slice(1),
        type: "button",
      });
      b.addEventListener("click", () => this.engine.updateSettings({ graphicsQuality: q }));
      return b;
    });
    rows.push(
      el("div", { className: "setting-whisper" }, [
        el("span", { text: "Sketch Detail" }),
        el("div", { className: "setting-choices" }, qualityBtns),
      ]),
    );

    const toggleRow = (label: string, on: boolean, onClick: () => void) => {
      const b = el("button", {
        className: `mist-choice ${on ? "is-active" : ""}`,
        text: on ? "On" : "Off",
        type: "button",
      });
      b.addEventListener("click", onClick);
      return el("div", { className: "setting-whisper" }, [el("span", { text: label }), b]);
    };

    rows.push(
      toggleRow("Dyslexia-Friendly Type", st.dyslexiaFont, () =>
        this.engine.updateSettings({ dyslexiaFont: !st.dyslexiaFont }),
      ),
      toggleRow("High-Contrast Ink", st.highContrastInk, () =>
        this.engine.updateSettings({ highContrastInk: !st.highContrastInk }),
      ),
      toggleRow("Reduced Motion", st.reducedMotion, () =>
        this.engine.updateSettings({ reducedMotion: !st.reducedMotion }),
      ),
      toggleRow("Blood WASM acceleration (experimental)", st.bloodWasm, () =>
        this.engine.updateSettings({ bloodWasm: !st.bloodWasm }),
      ),
    );

    const resetBtn = el("button", {
      className: "mist-choice is-warn",
      text: "Clear saved walk",
      type: "button",
    });
    resetBtn.addEventListener("click", () => this.engine.wipeSave());
    rows.push(
      el("div", { className: "setting-whisper" }, [el("span", { text: "Saved Progress" }), resetBtn]),
    );
    rows.push(this.renderCareNote(false));

    return rows;
  }
}

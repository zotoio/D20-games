import { ACT_IDS, ACTS, ENDING_IDS, MECHANICS, type MechanicId } from "../content/index.ts";
import type { QuietHoursEngine } from "../game/index.ts";
import {
  ACT_COPY,
  ENDING_COPY,
  SCENE_DENSITY_COPY,
  SCENE_NARRATIVE,
  SPEAKERS,
  buildEndingMemoryNotes,
  resolveBeatPresentation,
} from "../narrative/index.ts";
import {
  type GraphicsQuality,
  type SceneSnapshot,
  type TextDensity,
  TextDensitySchema,
} from "../world/index.ts";
import { clear, el } from "./dom.ts";

const DENSITY_LABELS: Readonly<Record<TextDensity, string>> = {
  minimal: "Minimal",
  balanced: "Balanced",
  full: "Full",
};

export class QuietHoursUi {
  private readonly root: HTMLElement;
  private readonly engine: QuietHoursEngine;
  private readonly onUserGesture: () => void;
  private readonly onChoiceHover: (normX: number) => void;
  private lastKey = "";
  private lastSceneId: MechanicId | null = null;
  private expandedBeat = false;
  private expandedEnding = false;
  private cornerMenuOpen = false;

  constructor(
    root: HTMLElement,
    engine: QuietHoursEngine,
    onUserGesture: () => void,
    onChoiceHover: (normX: number) => void = () => {},
  ) {
    this.root = root;
    this.engine = engine;
    this.onUserGesture = onUserGesture;
    this.onChoiceHover = onChoiceHover;
  }

  applyAccessibilityClasses(): void {
    document.body.classList.toggle("dyslexia", this.engine.settings.dyslexiaFont);
    document.body.classList.toggle("high-contrast", this.engine.settings.highContrastInk);
    document.body.classList.toggle("reduced-motion", this.engine.settings.reducedMotion);
    document.body.setAttribute("data-density", this.engine.settings.textDensity);
  }

  sync(snapshot: SceneSnapshot, force = false): void {
    this.applyAccessibilityClasses();
    const state = this.engine.state;
    if (this.lastSceneId !== state.currentSceneId) {
      this.lastSceneId = state.currentSceneId;
      this.expandedBeat = false;
      this.cornerMenuOpen = false;
    }
    if (this.engine.page !== "ending") {
      this.expandedEnding = false;
    }
    if (this.engine.modal !== "none") {
      this.cornerMenuOpen = false;
    }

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
      snapshot.readyToResolve,
      snapshot.statusLine,
      snapshot.suggestedChoiceId,
      snapshot.liveEmotion,
      snapshot.liveDialogue.map((d) => d.text).join("|"),
      snapshot.buttons.map((b) => `${b.id}:${b.active ? 1 : 0}`).join(","),
      snapshot.meters.map((m) => m.display).join(","),
      this.engine.settings.muted,
      this.engine.settings.graphicsQuality,
      this.engine.settings.textDensity,
      this.engine.settings.dyslexiaFont,
      this.engine.settings.highContrastInk,
      this.engine.settings.reducedMotion,
      this.expandedBeat,
      this.expandedEnding,
      this.cornerMenuOpen,
    ].join("#");

    if (!force && key === this.lastKey) return;
    this.lastKey = key;

    clear(this.root);

    if (this.engine.page === "title") {
      this.root.appendChild(this.renderTitle());
    } else if (this.engine.page === "ending" && state.activeEnding) {
      this.root.appendChild(this.renderTopBar(snapshot));
      this.root.appendChild(this.renderEnding());
    } else {
      this.root.appendChild(this.renderTopBar(snapshot));
      this.root.appendChild(this.renderDesk(snapshot));
    }

    if (this.cornerMenuOpen && this.engine.modal === "none") {
      this.root.appendChild(this.renderCornerMistMenu());
    }

    if (this.engine.modal !== "none") {
      this.root.appendChild(this.renderModal());
    }
  }

  private wireHoverResonance(btn: HTMLElement, normX: number): void {
    btn.addEventListener("pointerenter", () => {
      this.onChoiceHover(normX);
    });
  }

  private renderTitle(): HTMLElement {
    const startBtn = el("button", { className: "ink-entry enter-btn", text: "Step inside", type: "button" });
    this.wireHoverResonance(startBtn, 0.5);
    startBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.startNewJourney();
    });

    const primaryRow: HTMLElement[] = [startBtn];
    if (this.engine.hasSave) {
      const resumeBtn = el("button", { className: "ink-link", text: "Continue walk", type: "button" });
      this.wireHoverResonance(resumeBtn, 0.62);
      resumeBtn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.resumeJourney();
      });
      primaryRow.push(resumeBtn);
    }

    const chaptersLink = el("button", { className: "ink-whisper-link", text: "Chapters", type: "button" });
    chaptersLink.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("chapters");
    });

    const settingsLink = el("button", { className: "ink-whisper-link", text: "Sound & Settings", type: "button" });
    settingsLink.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("settings");
    });

    const subtitle = el("p", {
      className: "title-sub",
      text: "A quiet walk home through Saltmere — unhurried, tactile, and entirely at your own pace.",
    });

    const gentleWhisper = el("p", {
      className: "title-meta",
      text: "Glide across the paper to awaken the harbour · 5 Acts · 4 Endings",
    });

    return el(
      "section",
      { className: "title-overlay", ariaLabel: "Quiet Hours title screen", dataPage: "title" },
      [
        el("div", { className: "title-feather" }, [
          el("div", { className: "eyebrow", text: "SALTMERE · AN INTERACTIVE CHARCOAL SKETCHBOOK" }),
          el("h1", { text: "Quiet Hours" }),
          subtitle,
          el("div", { className: "title-entry-row" }, primaryRow),
          gentleWhisper,
          el("div", { className: "title-quiet-links" }, [
            chaptersLink,
            el("span", { className: "ink-dot", text: "·" }),
            settingsLink,
          ]),
          this.renderCareNote(true),
        ]),
      ],
    );
  }

  private renderTopBar(snapshot: SceneSnapshot): HTMLElement {
    const meta = MECHANICS[snapshot.id];
    const act = ACTS[meta.actId];

    const soundDot = el("span", {
      className: `corner-sound-dot${this.engine.settings.muted ? " muted" : ""}`,
    });
    soundDot.setAttribute("aria-hidden", "true");

    // Single unobtrusive translucent corner glyph/icon revealing feathered mist controls
    const cornerBtn = el(
      "button",
      {
        className: `corner-menu-btn${this.cornerMenuOpen ? " open" : ""}`,
        type: "button",
        ariaLabel: "Open menu, text density, sound, and quiet support note",
        title: "Menu · Text Density · Sound · Support",
      },
      [el("span", { className: "corner-glyph-lines", text: this.cornerMenuOpen ? "✕" : "≡" }), soundDot],
    );
    cornerBtn.setAttribute("aria-expanded", String(this.cornerMenuOpen));
    this.wireHoverResonance(cornerBtn, 0.92);
    cornerBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.cornerMenuOpen = !this.cornerMenuOpen;
      this.sync(snapshot, true);
    });

    return el("header", { className: "topbar" }, [
      el("div", { className: "topbar-left" }, [
        el("span", { className: "act-whisper", text: `${act.roman} · ${meta.number}/19` }),
        el("span", { className: "scene-title-whisper", text: meta.title }),
        el("span", { className: "scene-loc-whisper", text: meta.location }),
      ]),
      el("div", { className: "topbar-right" }, [cornerBtn]),
    ]);
  }

  /** Soft feathered cotton-mist menu tucked behind the single corner glyph — zero modal boxes! */
  private renderCornerMistMenu(): HTMLElement {
    const backdrop = el("div", {
      className: "mist-backdrop",
      role: "dialog",
      ariaLabel: "Quiet Hours menu",
    });
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        this.cornerMenuOpen = false;
        this.sync(this.engine.snapshot(), true);
      }
    });

    const densityItems = TextDensitySchema.options.map((d, idx) => {
      const active = this.engine.settings.textDensity === d;
      const b = el("button", {
        className: `ink-opt${active ? " active" : ""}`,
        text: DENSITY_LABELS[d],
        type: "button",
      });
      b.setAttribute("aria-pressed", String(active));
      b.setAttribute("data-density-opt", d);
      this.wireHoverResonance(b, 0.65 + idx * 0.12);
      b.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.updateSettings({ textDensity: d });
      });
      return b;
    });

    const soundBtn = el("button", {
      className: "ink-link",
      text: this.engine.settings.muted ? "Sound: Off (tap to awaken)" : "Sound: Breathing",
      type: "button",
    });
    soundBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.updateSettings({ muted: !this.engine.settings.muted });
    });

    const journalBtn = el("button", { className: "ink-link", text: "Memory Journal", type: "button" });
    journalBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.cornerMenuOpen = false;
      this.engine.openModal("journal");
    });

    const chaptersBtn = el("button", { className: "ink-link", text: "Chapter Map", type: "button" });
    chaptersBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.cornerMenuOpen = false;
      this.engine.openModal("chapters");
    });

    const settingsBtn = el("button", { className: "ink-link", text: "Audio & Accessibility", type: "button" });
    settingsBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.cornerMenuOpen = false;
      this.engine.openModal("settings");
    });

    const closeBtn = el("button", { className: "ink-whisper-link", text: "Return to paper", type: "button" });
    closeBtn.addEventListener("click", () => {
      this.cornerMenuOpen = false;
      this.sync(this.engine.snapshot(), true);
    });

    const panel = el("div", { className: "mist-menu" }, [
      el("div", { className: "mist-section" }, [
        el("div", { className: "eyebrow", text: "TEXT DENSITY (T)" }),
        el("div", { className: "mist-row" }, densityItems),
      ]),
      el("div", { className: "mist-section" }, [
        el("div", { className: "eyebrow", text: "SOUND & NAVIGATION" }),
        el("div", { className: "mist-stack" }, [soundBtn, journalBtn, chaptersBtn, settingsBtn]),
      ]),
      this.renderCareNote(true),
      el("div", { className: "mist-footer" }, [closeBtn]),
    ]);

    backdrop.appendChild(panel);
    return backdrop;
  }

  private renderDesk(snapshot: SceneSnapshot): HTMLElement {
    const meta = MECHANICS[snapshot.id];
    const nar = SCENE_NARRATIVE[snapshot.id];
    const densityCopy = SCENE_DENSITY_COPY[snapshot.id];
    const density = this.engine.settings.textDensity;
    const effectiveDensity: TextDensity = this.expandedBeat ? "full" : density;
    const pres = resolveBeatPresentation(
      snapshot.id,
      density,
      this.engine.state.halvesReunited,
      snapshot.liveDialogue,
      this.expandedBeat,
    );

    const narrativeCol: HTMLElement[] = [];

    // Floating borderless caption + subtle underlined "Read more" whisper
    const leadP = el("p", { className: "beat-lead" });
    leadP.appendChild(document.createTextNode(pres.leadText));
    if (pres.canExpand || this.expandedBeat) {
      leadP.appendChild(document.createTextNode(" "));
      const moreBtn = el("button", {
        className: "read-more-btn",
        text: this.expandedBeat ? "Less" : "Read more",
        type: "button",
      });
      moreBtn.setAttribute("aria-expanded", String(this.expandedBeat));
      moreBtn.addEventListener("click", () => {
        this.onUserGesture();
        this.expandedBeat = !this.expandedBeat;
        this.sync(snapshot, true);
      });
      leadP.appendChild(moreBtn);
    }
    narrativeCol.push(leadP);

    if (pres.dialogue.length > 0) {
      const dialogueList = el(
        "div",
        { className: "dialogue-list" },
        pres.dialogue.map((line) => {
          const sp = SPEAKERS[line.speaker];
          return el("div", { className: "dialogue-line" }, [
            el("span", { className: "speaker", text: `${sp.name}: ` }),
            el("span", { text: `“${line.text}”` }),
          ]);
        }),
      );
      narrativeCol.push(dialogueList);
    }

    narrativeCol.push(el("div", { className: "status-line", text: snapshot.statusLine }));

    if (snapshot.meters.length > 0) {
      const metersRow = el(
        "div",
        { className: "meters-row" },
        snapshot.meters.map((m) => {
          const fill = el("div", { className: `meter-fill ${m.tone}` });
          fill.style.width = `${Math.round(Math.max(0, Math.min(1, m.value)) * 100)}%`;
          return el("div", { className: "meter" }, [
            el("span", { className: "meter-label", text: m.label }),
            el("span", { className: "meter-sep", text: "·" }),
            el("span", { className: "meter-val", text: m.display }),
            el("div", { className: "meter-track" }, [fill]),
          ]);
        }),
      );
      narrativeCol.push(metersRow);
    }

    // Organic borderless underlined ink actions & choices (zero rectangular web buttons!)
    const actionElements: HTMLElement[] = [];

    snapshot.buttons.forEach((b, idx) => {
      const cls = `ink-action${b.emphasis === "warn" ? " warn" : b.emphasis === "primary" ? " primary" : ""}${b.active ? " active" : ""}`;
      const btn = el("button", { className: cls, text: b.label, type: "button" });
      this.wireHoverResonance(btn, 0.55 + (idx / Math.max(1, snapshot.buttons.length)) * 0.35);
      btn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.invokeSceneAction(b.id);
      });
      actionElements.push(btn);
    });

    meta.effects.forEach((eff, idx) => {
      const ch = nar.choices[eff.id];
      if (!ch) return;
      const suggested = snapshot.suggestedChoiceId === eff.id;
      const ready = snapshot.readyToResolve;
      const isNextStep = ready && suggested;
      const labelText = pres.showChoiceDetail ? ch.label : (densityCopy.shortChoices[eff.id] ?? ch.label);
      const displayLabel = isNextStep ? `Continue → ${labelText}` : labelText;

      const btn = el("button", {
        className: `ink-choice${isNextStep ? " ready-glow" : suggested ? " suggested" : ""}`,
        type: "button",
        title: ch.detail,
      });
      this.wireHoverResonance(btn, 0.6 + idx * 0.14);
      btn.appendChild(el("span", { className: "choice-title", text: displayLabel }));
      if (pres.showChoiceDetail) {
        btn.appendChild(el("span", { className: "choice-detail", text: ch.detail }));
      }
      btn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.commitChoice(eff.id);
      });
      actionElements.push(btn);
    });

    const desk = el("section", { className: "desk" }, [
      el("div", { className: "desk-narrative" }, narrativeCol),
      el("div", { className: "desk-actions" }, actionElements),
    ]);
    desk.setAttribute("data-density", effectiveDensity);
    return desk;
  }

  private renderEnding(): HTMLElement {
    const state = this.engine.state;
    const endingId = state.activeEnding ?? "shared_harbour";
    const copy = ENDING_COPY[endingId];
    const density = this.engine.settings.textDensity;
    const showFullEpilogue = density === "full" || this.expandedEnding;
    const notes = buildEndingMemoryNotes({
      truthsSpoken: state.truthsSpoken,
      debtsSettled: state.debtsSettled,
      halvesReunited: state.halvesReunited,
      hoursBorrowed: state.hoursBorrowed,
      roomsRemembered: state.roomsRemembered,
      noraRewinds: state.npcMemories.nora?.rewindsWitnessed ?? 0,
    });
    const visibleNotes = showFullEpilogue ? notes : notes.slice(0, 1);
    const visibleParagraphs = showFullEpilogue ? copy.paragraphs : copy.paragraphs.slice(0, 1);

    const branchBtn = el("button", { className: "ink-entry", text: "Explore another branch", type: "button" });
    this.wireHoverResonance(branchBtn, 0.4);
    branchBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("chapters");
    });

    const restartBtn = el("button", { className: "ink-link", text: "Walk Saltmere again", type: "button" });
    this.wireHoverResonance(restartBtn, 0.6);
    restartBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.startNewJourney();
    });

    const actions: HTMLElement[] = [branchBtn, restartBtn];
    if (density !== "full") {
      const epilogueToggle = el("button", {
        className: "ink-whisper-link",
        text: this.expandedEnding ? "Show less" : "Read full epilogue",
        type: "button",
      });
      epilogueToggle.addEventListener("click", () => {
        this.onUserGesture();
        this.expandedEnding = !this.expandedEnding;
        this.sync(this.engine.snapshot(), true);
      });
      actions.push(epilogueToggle);
    }

    return el("section", { className: "ending-overlay", ariaLabel: copy.title, dataPage: "ending" }, [
      el("div", { className: "ending-feather" }, [
        el("div", { className: "eyebrow", text: copy.subtitle.toUpperCase() }),
        el("h2", { text: copy.title }),
        el("p", { className: "ending-summary", text: copy.summary }),
        ...visibleParagraphs.map((p) => el("p", { className: "ending-body", text: p })),
        el("blockquote", { className: "ending-quote", text: copy.closingLine }),
        el(
          "ul",
          { className: "memory-notes" },
          visibleNotes.map((n) => el("li", { text: n })),
        ),
        el("div", { className: "ending-actions" }, actions),
        this.renderCareNote(true),
      ]),
    ]);
  }

  /** Preserved gentle, unintrusive care & support whisper — borderless ink rule, zero box! */
  private renderCareNote(compact = false): HTMLElement {
    const link = el("a", { className: "care-link", text: "findahelpline.com" });
    link.href = "https://findahelpline.com/";
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    const body = el("p", { className: "care-body" });
    body.appendChild(
      document.createTextNode(
        "If nights feel heavy right now, you do not have to carry them alone. Quiet, free, confidential support is always open at ",
      ),
    );
    body.appendChild(link);
    body.appendChild(
      document.createTextNode(" (international), Lifeline 13 11 14 (Australia), or 988 (US & Canada)."),
    );

    return el(
      "aside",
      { className: compact ? "care-note compact" : "care-note", ariaLabel: "Quiet support note" },
      [el("div", { className: "care-title", text: "A quiet note" }), body],
    );
  }

  private renderModal(): HTMLElement {
    const backdrop = el("div", {
      className: "mist-overlay",
      role: "dialog",
      dataModal: this.engine.modal,
    });
    backdrop.setAttribute("aria-modal", "true");
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) this.engine.openModal("none");
    });

    const closeBtn = el("button", { className: "ink-whisper-link", text: "Return to paper (Esc)", type: "button" });
    closeBtn.addEventListener("click", () => this.engine.openModal("none"));

    let heading = "";
    let content: HTMLElement;
    if (this.engine.modal === "journal") {
      heading = "Memory Journal";
      content = this.renderJournalBody();
    } else if (this.engine.modal === "chapters") {
      heading = "Saltmere Chapter Map";
      content = this.renderChaptersBody();
    } else {
      heading = "Settings & Audio";
      content = this.renderSettingsBody();
    }

    const sheet = el("div", { className: "mist-sheet" }, [
      el("div", { className: "mist-header" }, [el("h3", { text: heading }), closeBtn]),
      content,
    ]);

    backdrop.appendChild(sheet);
    return backdrop;
  }

  private renderJournalBody(): HTMLElement {
    const state = this.engine.state;
    const summary = el("div", { className: "journal-summary" }, [
      el("span", { text: `Truths: ${state.truthsSpoken}` }),
      el("span", { text: `Accounts settled: ${state.debtsSettled}` }),
      el("span", { text: `Hours borrowed: ${state.hoursBorrowed}` }),
      el("span", { text: `Rooms remembered: ${state.roomsRemembered.length}` }),
      el("span", { text: `Halves: ${state.halvesReunited ? "Reunited" : "Split"}` }),
    ]);

    const entries =
      state.journalEntries.length === 0
        ? [el("p", { className: "empty-note", text: "No entries inked yet. Make a choice in any scene to record it here." })]
        : [...state.journalEntries].reverse().map((entry) =>
            el("article", { className: "journal-entry" }, [
              el("div", { className: "journal-entry-head" }, [
                el("strong", { text: entry.title }),
                el("span", { className: "stance-whisper", text: entry.stance }),
              ]),
              el("p", { text: entry.line }),
            ]),
          );

    const endingsRow = el("div", { className: "endings-unlocked" }, [
      el("div", { className: "eyebrow", text: `ENDINGS DISCOVERED (${state.unlockedEndings.length}/4)` }),
      el(
        "div",
        { className: "endings-row" },
        ENDING_IDS.map((eid) => {
          const unlocked = state.unlockedEndings.includes(eid);
          return el("span", {
            className: `ending-mark${unlocked ? " unlocked" : ""}`,
            text: unlocked ? ENDING_COPY[eid].title : "Undiscovered",
          });
        }),
      ),
    ]);

    return el("div", { className: "mist-body" }, [summary, endingsRow, ...entries]);
  }

  private renderChaptersBody(): HTMLElement {
    const state = this.engine.state;
    const visitedSet = new Set(state.journalEntries.map((e) => e.sceneId));
    const sections = ACT_IDS.map((actId) => {
      const act = ACTS[actId];
      const copy = ACT_COPY[actId];
      const rows = act.scenes.map((sceneId) => {
        const meta = MECHANICS[sceneId];
        const visited = visitedSet.has(sceneId);
        const current = state.currentSceneId === sceneId && this.engine.page === "play";
        const btn = el(
          "button",
          {
            className: `chapter-row${current ? " current" : ""}${visited ? " visited" : ""}`,
            type: "button",
          },
          [
            el("span", { className: "chapter-num", text: `${meta.number}.` }),
            el("span", { className: "chapter-title", text: meta.title }),
            el("span", { className: "chapter-loc", text: meta.location }),
          ],
        );
        btn.addEventListener("click", () => {
          this.onUserGesture();
          this.engine.jumpToScene(sceneId);
        });
        return btn;
      });
      return el("section", { className: "chapter-act" }, [
        el("div", { className: "eyebrow", text: `${act.roman.toUpperCase()} · ${act.title.toUpperCase()}` }),
        el("p", { className: "chapter-epigraph", text: copy.introLine }),
        el("div", { className: "chapter-grid" }, rows),
      ]);
    });

    return el("div", { className: "mist-body" }, sections);
  }

  private renderSettingsBody(): HTMLElement {
    const s = this.engine.settings;

    const densityBtns = TextDensitySchema.options.map((d) => {
      const b = el("button", {
        className: `ink-opt${s.textDensity === d ? " active" : ""}`,
        text: DENSITY_LABELS[d],
        type: "button",
      });
      b.setAttribute("data-density-opt", d);
      b.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.updateSettings({ textDensity: d });
      });
      return b;
    });

    const qualities: GraphicsQuality[] = ["ultra", "high", "standard"];
    const qualityBtns = qualities.map((q) => {
      const b = el("button", {
        className: `ink-opt${s.graphicsQuality === q ? " active" : ""}`,
        text: q === "ultra" ? "Ultra" : q === "high" ? "High" : "Standard",
        type: "button",
      });
      b.addEventListener("click", () => this.engine.updateSettings({ graphicsQuality: q }));
      return b;
    });

    const makeToggle = (label: string, checked: boolean, onChange: (val: boolean) => void): HTMLElement => {
      const input = el("input", { type: "checkbox" });
      input.checked = checked;
      input.addEventListener("change", () => onChange(input.checked));
      return el("label", { className: "toggle-row" }, [input, el("span", { text: label })]);
    };

    const volSlider = el("input", { type: "range" });
    volSlider.min = "0";
    volSlider.max = "100";
    volSlider.value = String(Math.round(s.masterVolume * 100));
    volSlider.addEventListener("input", () => {
      this.onUserGesture();
      this.engine.updateSettings({ masterVolume: Number(volSlider.value) / 100 });
    });

    const ambSlider = el("input", { type: "range", ariaLabel: "Ambient intensity" });
    ambSlider.min = "0";
    ambSlider.max = "100";
    ambSlider.value = String(Math.round(s.ambientIntensity * 100));
    ambSlider.addEventListener("input", () => {
      this.onUserGesture();
      this.engine.updateSettings({ ambientIntensity: Number(ambSlider.value) / 100 });
    });

    const resetBtn = el("button", { className: "ink-whisper-link", text: "Reset saved journey", type: "button" });
    resetBtn.addEventListener("click", () => this.engine.wipeSave());

    return el("div", { className: "mist-body settings-body" }, [
      el("div", { className: "setting-group" }, [
        el("div", { className: "eyebrow", text: "TEXT DENSITY (PRESS T ANYTIME)" }),
        el("div", { className: "mist-row" }, densityBtns),
        el("p", {
          className: "setting-note",
          text: "Minimal keeps the living charcoal sketchbook wide open with brief borderless captions; Balanced adds an excerpt; Full shows the complete literary script.",
        }),
      ]),
      el("div", { className: "setting-group" }, [
        el("div", { className: "eyebrow", text: "GRAPHICS QUALITY" }),
        el("div", { className: "mist-row" }, qualityBtns),
      ]),
      el("div", { className: "setting-group" }, [
        el("div", { className: "eyebrow", text: "ADAPTIVE PROCEDURAL MUSIC & SOUND" }),
        makeToggle("Mute all audio", s.muted, (v) => this.engine.updateSettings({ muted: v })),
        el("label", { className: "slider-row" }, [
          el("span", { text: `Master volume (${Math.round(s.masterVolume * 100)}%)` }),
          volSlider,
        ]),
        el("label", { className: "slider-row" }, [
          el("span", { text: `Music & harbour ambience (${Math.round(s.ambientIntensity * 100)}%)` }),
          ambSlider,
        ]),
      ]),
      el("div", { className: "setting-group" }, [
        el("div", { className: "eyebrow", text: "ACCESSIBILITY" }),
        makeToggle("Open readable font (dyslexia-friendly)", s.dyslexiaFont, (v) =>
          this.engine.updateSettings({ dyslexiaFont: v }),
        ),
        makeToggle("High-contrast ink & paper", s.highContrastInk, (v) =>
          this.engine.updateSettings({ highContrastInk: v }),
        ),
        makeToggle("Reduced motion (attenuates shader & audio sway)", s.reducedMotion, (v) =>
          this.engine.updateSettings({ reducedMotion: v }),
        ),
      ]),
      el("div", { className: "setting-group" }, [
        el("div", { className: "eyebrow", text: "CONTROLS" }),
        el("p", {
          className: "setting-note",
          text: "Touch or click the charcoal drawings freely — hovering gently warms the harmonic chord, and pressing Space/Enter or tapping any underlined phrase flows cleanly onward.",
        }),
        resetBtn,
      ]),
      this.renderCareNote(false),
    ]);
  }
}

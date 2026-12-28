import {
  ACT_IDS,
  ACTS,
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
import type { GraphicsQuality, SceneSnapshot } from "../world/index.ts";
import { clear, el } from "./dom.ts";

export class QuietHoursUi {
  private readonly root: HTMLElement;
  private readonly engine: QuietHoursEngine;
  private readonly onUserGesture: () => void;
  private lastKey = "";

  constructor(root: HTMLElement, engine: QuietHoursEngine, onUserGesture: () => void) {
    this.root = root;
    this.engine = engine;
    this.onUserGesture = onUserGesture;
  }

  applyAccessibilityClasses(): void {
    document.body.classList.toggle("dyslexia", this.engine.settings.dyslexiaFont);
    document.body.classList.toggle("high-contrast", this.engine.settings.highContrastInk);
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
      snapshot.liveEmotion,
      snapshot.liveDialogue.map((d) => d.text).join("|"),
      snapshot.buttons.map((b) => `${b.id}:${b.active ? 1 : 0}`).join(","),
      snapshot.meters.map((m) => m.display).join(","),
      this.engine.settings.muted,
      this.engine.settings.graphicsQuality,
      this.engine.settings.dyslexiaFont,
      this.engine.settings.highContrastInk,
      this.engine.settings.reducedMotion,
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

    if (this.engine.modal !== "none") {
      this.root.appendChild(this.renderModal());
    }
  }

  private renderTitle(): HTMLElement {
    const startBtn = el("button", { className: "btn primary", text: "Begin Night Shift", type: "button" });
    startBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.startNewJourney();
    });

    const buttons: HTMLElement[] = [startBtn];
    if (this.engine.hasSave) {
      const resumeBtn = el("button", { className: "btn", text: "Resume Saltmere", type: "button" });
      resumeBtn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.resumeJourney();
      });
      buttons.push(resumeBtn);
    }

    const chaptersBtn = el("button", { className: "btn", text: "Chapter & Branch Map", type: "button" });
    chaptersBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("chapters");
    });
    buttons.push(chaptersBtn);

    const settingsBtn = el("button", { className: "btn", text: "Accessibility & Audio", type: "button" });
    settingsBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("settings");
    });
    buttons.push(settingsBtn);

    return el("section", { className: "overlay-page", dataPage: "title" }, [
      el("p", { className: "title-kicker", text: "SALTMERE MUNICIPAL LEDGER · 5 ACTS · 19 SCENES · 4 ENDINGS" }),
      el("h1", { className: "title-h1", text: "Quiet Hours" }),
      el("p", {
        className: "title-lead",
        text: "Return to Saltmere as Mara, a late-shift municipal clerk walking home across five foggy districts where unspoken habits hold up diner floorboards, steer bus stops, and keep ships solid only under the lantern beam.",
      }),
      el("p", {
        className: "status-line",
        text: `Graphics: ${this.engine.settings.graphicsQuality.toUpperCase()} · Audio: Procedural WebAudio (Zero TTS) · Controls: Pointer + Keyboard`,
      }),
      el("div", { className: "title-actions" }, buttons),
      this.renderCareNote(),
    ]);
  }

  private renderCareNote(): HTMLElement {
    const link = el("a", { className: "care-link", text: "findahelpline.com" });
    link.href = "https://findahelpline.com/";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return el("aside", { className: "care-note", ariaLabel: "A quiet note" }, [
      el("span", { className: "care-heading", text: "A quiet note" }),
      el("p", { className: "care-copy" }, [
        document.createTextNode(
          "If nights feel heavy right now, you do not have to carry them alone. Quiet, free, confidential support is always open at ",
        ),
        link,
        document.createTextNode(" (international), Lifeline 13\u00a011\u00a014 (Australia), or 988 (US & Canada)."),
      ]),
    ]);
  }

  private renderTopBar(snapshot: SceneSnapshot): HTMLElement {
    const meta = MECHANICS[this.engine.state.currentSceneId];
    const act = ACTS[meta.actId];
    const pal = PALETTES[snapshot.liveEmotion];

    const journalBtn = el("button", { className: "btn", text: "Journal (J)", type: "button" });
    journalBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("journal");
    });

    const chaptersBtn = el("button", { className: "btn", text: "Chapters (C)", type: "button" });
    chaptersBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("chapters");
    });

    const muteBtn = el("button", {
      className: `btn ${this.engine.settings.muted ? "warn" : ""}`,
      text: this.engine.settings.muted ? "Muted (M)" : "Sound On (M)",
      type: "button",
    });
    muteBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.updateSettings({ muted: !this.engine.settings.muted });
    });

    const settingsBtn = el("button", { className: "btn", text: "Settings (Esc)", type: "button" });
    settingsBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("settings");
    });

    return el("header", { className: "topbar", dataPage: this.engine.page }, [
      el("div", { className: "topbar-left" }, [
        el("span", { className: "act-pill", text: `${act.roman} · ${meta.number}/19` }),
        el("h2", { className: "scene-heading", text: meta.title }),
        el("span", { className: "scene-loc", text: meta.location }),
        el("span", { className: "emotion-tag", text: pal.label }),
      ]),
      el("div", { className: "topbar-actions" }, [journalBtn, chaptersBtn, muteBtn, settingsBtn]),
    ]);
  }

  private renderDesk(snapshot: SceneSnapshot): HTMLElement {
    const id = this.engine.state.currentSceneId;
    const meta = MECHANICS[id];
    const narrative = SCENE_NARRATIVE[id];
    const openingText = !this.engine.state.halvesReunited && narrative.splitOpening ? narrative.splitOpening : narrative.opening;

    const dialogueNodes = snapshot.liveDialogue.map((line) =>
      el("p", { className: "dialogue-line" }, [
        el("span", { className: "speaker-name", text: `${SPEAKERS[line.speaker].name}:` }),
        document.createTextNode(`“${line.text}”`),
      ]),
    );

    const meterNodes = snapshot.meters.map((m) => {
      const fill = el("div", { className: "meter-fill" });
      fill.style.width = `${Math.round(Math.max(0, Math.min(1, m.value)) * 100)}%`;
      return el("div", { className: "meter" }, [
        el("span", { text: `${m.label}: ${m.display}` }),
        el("div", { className: "meter-bar" }, [fill]),
      ]);
    });

    const actionButtons = snapshot.buttons.map((b) => {
      const cls = `btn ${b.emphasis === "primary" ? "primary" : b.emphasis === "warn" ? "warn" : ""} ${b.active ? "active" : ""}`;
      const btn = el("button", { className: cls, text: b.label, type: "button" });
      btn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.invokeSceneAction(b.id);
      });
      return btn;
    });

    const choiceNodes = meta.effects.map((eff) => {
      const copy = narrative.choices[eff.id];
      const suggested = snapshot.suggestedChoiceId === eff.id;
      const btn = el("button", {
        className: `btn choice-btn ${suggested ? "primary" : ""}`,
        type: "button",
      }, [
        el("span", { className: "choice-title", text: copy?.label ?? eff.id }),
        el("span", { className: "choice-detail", text: copy?.detail ?? "" }),
      ]);
      btn.addEventListener("click", () => {
        this.onUserGesture();
        this.engine.commitChoice(eff.id);
      });
      return btn;
    });

    return el("section", { className: "desk" }, [
      el("div", { className: "desk-col" }, [
        el("p", { className: "dialogue-line", text: openingText }),
        el("div", { className: "dialogue-box" }, dialogueNodes),
        el("p", { className: "status-line", text: snapshot.statusLine }),
        el("div", { className: "meters" }, meterNodes),
      ]),
      el("div", { className: "desk-col" }, [
        el("div", { className: "action-row" }, actionButtons),
        el("div", { className: "choices-list" }, choiceNodes),
      ]),
    ]);
  }

  private renderEnding(): HTMLElement {
    const state = this.engine.state;
    const endingId = state.activeEnding ?? "honest_morning";
    const copy = ENDING_COPY[endingId];
    const notes = buildEndingMemoryNotes({
      truthsSpoken: state.truthsSpoken,
      debtsSettled: state.debtsSettled,
      halvesReunited: state.halvesReunited,
      hoursBorrowed: state.hoursBorrowed,
      roomsRemembered: state.roomsRemembered,
      noraRewinds: state.npcMemories.nora?.rewindsWitnessed ?? 0,
    });

    const mapBtn = el("button", { className: "btn primary", text: "Explore Another Branch (Chapter Map)", type: "button" });
    mapBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.openModal("chapters");
    });

    const restartBtn = el("button", { className: "btn", text: "Begin Fresh Night Shift", type: "button" });
    restartBtn.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.startNewJourney();
    });

    return el("section", { className: "overlay-page", dataPage: "ending" }, [
      el("p", { className: "title-kicker", text: copy.subtitle }),
      el("h1", { className: "title-h1", text: copy.title }),
      el("p", { className: "status-line", text: copy.summary }),
      ...copy.paragraphs.map((p) => el("p", { className: "title-lead", text: p })),
      el("blockquote", { className: "ending-quote", text: copy.closingLine }),
      el(
        "ul",
        { className: "memory-list" },
        notes.map((n) => el("li", { text: n })),
      ),
      el("div", { className: "title-actions" }, [mapBtn, restartBtn]),
      this.renderCareNote(),
    ]);
  }

  private renderModal(): HTMLElement {
    const closeBtn = el("button", { className: "btn", text: "Close", type: "button" });
    closeBtn.addEventListener("click", () => this.engine.openModal("none"));

    const titleMap = {
      journal: "Branching Memory Journal",
      chapters: "Saltmere Chapter & Branch Map",
      settings: "Settings & Accessibility",
      none: "",
    };

    const bodyNodes: HTMLElement[] = [];
    if (this.engine.modal === "journal") {
      bodyNodes.push(...this.renderJournalBody());
    } else if (this.engine.modal === "chapters") {
      bodyNodes.push(...this.renderChaptersBody());
    } else if (this.engine.modal === "settings") {
      bodyNodes.push(...this.renderSettingsBody());
    }

    const card = el("div", { className: "modal-card", dataModal: this.engine.modal }, [
      el("div", { className: "modal-head" }, [el("h2", { text: titleMap[this.engine.modal] }), closeBtn]),
      ...bodyNodes,
    ]);

    const backdrop = el("div", { className: "modal-backdrop" }, [card]);
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) this.engine.openModal("none");
    });
    return backdrop;
  }

  private renderJournalBody(): HTMLElement[] {
    const s = this.engine.state;
    const noraRewinds = s.npcMemories.nora?.rewindsWitnessed ?? 0;
    const flags = el("div", { className: "flag-grid" }, [
      this.flagCard("Truths Spoken", String(s.truthsSpoken)),
      this.flagCard("Debts Settled", String(s.debtsSettled)),
      this.flagCard("Split Shift", s.halvesReunited ? "Reunited" : "Split"),
      this.flagCard("Hours Borrowed", String(s.hoursBorrowed)),
      this.flagCard("Rooms Entered", String(s.roomsRemembered.length)),
      this.flagCard("Nora Rewinds", String(noraRewinds)),
      this.flagCard("Endings Found", `${s.unlockedEndings.length}/${ENDING_IDS.length}`),
    ]);

    const entries =
      s.journalEntries.length > 0
        ? el(
            "ul",
            { className: "memory-list" },
            s.journalEntries.map((e) => el("li", { text: `${e.title} — ${e.line}` })),
          )
        : el("p", { className: "status-line", text: "No ledger entries recorded yet." });

    const npcNotes: HTMLElement[] = [];
    for (const [npcId, mem] of Object.entries(s.npcMemories)) {
      if (mem.notes.length === 0 && mem.rewindsWitnessed === 0) continue;
      const speaker = SPEAKERS[npcId as keyof typeof SPEAKERS];
      npcNotes.push(
        el("p", {
          className: "dialogue-line",
          text: `${speaker ? speaker.name : npcId}: ${mem.notes[mem.notes.length - 1] ?? ""}${mem.rewindsWitnessed > 0 ? ` (Remembered ${mem.rewindsWitnessed} rewind${mem.rewindsWitnessed === 1 ? "" : "s"})` : ""}`,
        }),
      );
    }

    return [
      flags,
      el("h3", { text: "Saltmere Ledger Entries" }),
      entries,
      ...(npcNotes.length > 0 ? [el("h3", { text: "What Saltmere Remembers" }), ...npcNotes] : []),
    ];
  }

  private flagCard(label: string, val: string): HTMLElement {
    return el("div", { className: "flag-card" }, [
      el("div", { className: "flag-label", text: label }),
      el("div", { className: "flag-val", text: val }),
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
        const label = `${meta.number}. ${meta.title}`;
        const btn = el("button", { className: `btn ${current ? "primary" : done ? "active" : ""}`, text: label, type: "button" });
        btn.addEventListener("click", () => {
          this.onUserGesture();
          this.engine.jumpToScene(sceneId);
        });
        return btn;
      });
      return el("div", { className: "chapter-group" }, [
        el("h3", { text: `${act.roman} — ${act.title} (${copy.theme})` }),
        el("div", { className: "chapter-grid" }, buttons),
      ]);
    });
  }

  private renderSettingsBody(): HTMLElement[] {
    const st = this.engine.settings;
    const rows: HTMLElement[] = [];

    // Graphics quality selector (defaults to Ultra)
    const qualityBtns = (["ultra", "high", "standard"] as readonly GraphicsQuality[]).map((q) => {
      const b = el("button", {
        className: `btn ${st.graphicsQuality === q ? "primary" : ""}`,
        text: q[0]!.toUpperCase() + q.slice(1),
        type: "button",
      });
      b.addEventListener("click", () => this.engine.updateSettings({ graphicsQuality: q }));
      return b;
    });
    rows.push(
      el("div", { className: "setting-row" }, [
        el("span", { text: "Graphics Quality (default Ultra · 60 fps WebGL)" }),
        el("div", { className: "action-row" }, qualityBtns),
      ]),
    );

    // Master volume & mute
    const vol = el("input", { type: "range", ariaLabel: "Master volume" });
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
    const muteToggle = el("button", { className: `btn ${st.muted ? "warn" : ""}`, text: st.muted ? "Unmute (M)" : "Mute (M)", type: "button" });
    muteToggle.addEventListener("click", () => {
      this.onUserGesture();
      this.engine.updateSettings({ muted: !st.muted });
    });
    rows.push(
      el("div", { className: "setting-row" }, [
        el("span", { text: "Master Volume (Procedural WebAudio)" }),
        el("div", { className: "action-row" }, [vol, volPct, muteToggle]),
      ]),
    );

    // Adaptive ambient soundscape intensity
    const amb = el("input", { type: "range", ariaLabel: "Ambient intensity" });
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
      el("div", { className: "setting-row" }, [
        el("span", { text: "Ambient Soundscape Intensity" }),
        el("div", { className: "action-row" }, [amb, ambPct]),
      ]),
    );

    const toggleRow = (label: string, on: boolean, onClick: () => void) => {
      const b = el("button", { className: `btn ${on ? "primary" : ""}`, text: on ? "On" : "Off", type: "button" });
      b.addEventListener("click", onClick);
      return el("div", { className: "setting-row" }, [el("span", { text: label }), b]);
    };

    rows.push(
      toggleRow("Dyslexia-Friendly Typography", st.dyslexiaFont, () => this.engine.updateSettings({ dyslexiaFont: !st.dyslexiaFont })),
      toggleRow("High-Contrast Ink (H)", st.highContrastInk, () => this.engine.updateSettings({ highContrastInk: !st.highContrastInk })),
      toggleRow("Reduced Motion", st.reducedMotion, () => this.engine.updateSettings({ reducedMotion: !st.reducedMotion })),
    );

    const resetBtn = el("button", { className: "btn warn", text: "Clear Saved Ledger", type: "button" });
    resetBtn.addEventListener("click", () => this.engine.wipeSave());
    rows.push(el("div", { className: "setting-row" }, [el("span", { text: "Local Save Data (Zod-validated)" }), resetBtn]));
    rows.push(this.renderCareNote());

    return rows;
  }
}

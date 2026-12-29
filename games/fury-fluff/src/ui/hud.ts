import { QUALITY_OVERRIDE_LABELS, QUALITY_OVERRIDES, type QualityOverride, type QualityPresetId } from "@demos/quality";
import type { BandSnapshot } from "../audio/band.ts";
import { TUNING } from "../content/tuning.ts";
import type { FuryFluffSim, SimEvent } from "../game/types.ts";

export interface HudCallbacks {
  onStart: () => void;
  onRestart: () => void;
  onResume: () => void;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onQuality: (override: QualityOverride) => void;
}

const TUTORIAL_STEPS = [
  "Walk calmly (WASD) to pick up a golden Seed Pod and stand on a brown scarred patch to plant it.",
  "Hop-dodge (Space) near a mower to build Anger, then Puff-Charge (F / Click) to knock mowers! Careful: charging scatters held seeds.",
  "Press Q near a purple Rival Fluff to provoke its red charge line—dodge so it crashes right into a mower!",
] as const;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Pure textContent DOM HUD for Fury Fluff (never uses innerHTML).
 * Includes Title/Intro screen, live meters, 3-step micro-tutorial, Pause, and Win/Lose summary.
 */
export class Hud {
  private readonly meadowVal: HTMLElement;
  private readonly meadowBar: HTMLElement;
  private readonly gardenVal: HTMLElement;
  private readonly gardenBar: HTMLElement;
  private readonly tutorialBox: HTMLElement;
  private readonly tutorialTag: HTMLElement;
  private readonly tutorialText: HTMLElement;
  private readonly scoreVal: HTMLElement;
  private readonly bestVal: HTMLElement;
  private readonly timeVal: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly motionBtn: HTMLButtonElement;
  private readonly qualityBtns = new Map<QualityOverride, HTMLButtonElement>();
  private readonly toastEl: HTMLElement;
  private readonly heartPips: HTMLElement[] = [];
  private readonly seedPips: HTMLElement[] = [];
  private readonly angerVal: HTMLElement;
  private readonly angerBar: HTMLElement;
  private readonly grooveVal: HTMLElement;
  private readonly grooveDots: HTMLElement[] = [];

  private readonly titleOverlay: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly endOverlay: HTMLElement;
  private readonly endKicker: HTMLElement;
  private readonly endTitle: HTMLElement;
  private readonly endDesc: HTMLElement;
  private readonly endStats: HTMLElement;

  private toastTimer = 0;

  constructor(root: HTMLElement, cb: HudCallbacks) {
    root.replaceChildren();

    // Top row
    const top = el("div", "hud-top");

    const leftPanel = el("div", "hud-panel");
    const mRow = el("div", "hud-title-row");
    mRow.append(el("span", undefined, "Meadow"), (this.meadowVal = el("span", "hud-value", "0 / 16")));
    const mTrack = el("div", "bar-track");
    this.meadowBar = el("div", "bar-fill meadow");
    mTrack.append(this.meadowBar);

    const gRow = el("div", "hud-title-row");
    gRow.append(el("span", undefined, "Central Garden"), (this.gardenVal = el("span", "hud-value", "100%")));
    const gTrack = el("div", "bar-track");
    this.gardenBar = el("div", "bar-fill garden");
    gTrack.append(this.gardenBar);
    leftPanel.append(mRow, mTrack, gRow, gTrack);

    this.tutorialBox = el("div", "tutorial-banner");
    this.tutorialTag = el("span", "tutorial-step-tag", "STEP 1/3");
    this.tutorialText = el("span", undefined, TUTORIAL_STEPS[0]);
    this.tutorialBox.append(this.tutorialTag, this.tutorialText);

    const rightPanel = el("div", "hud-panel");
    const sRow = el("div", "hud-title-row");
    sRow.append(el("span", undefined, "Score"), (this.scoreVal = el("span", "hud-value", "0")));
    const bRow = el("div", "hud-title-row");
    bRow.append(el("span", undefined, "Best"), (this.bestVal = el("span", "hud-value", "0")));
    const tRow = el("div", "hud-title-row");
    tRow.append(el("span", undefined, "Time"), (this.timeVal = el("span", "hud-value", "0:00")));

    const actions = el("div", "hud-actions");
    this.muteBtn = el("button", "hud-btn", "Sound: On");
    this.muteBtn.type = "button";
    this.muteBtn.addEventListener("click", cb.onToggleMute);
    this.motionBtn = el("button", "hud-btn", "Shake: On");
    this.motionBtn.type = "button";
    this.motionBtn.addEventListener("click", cb.onToggleReducedMotion);
    actions.append(this.muteBtn, this.motionBtn);
    for (const id of QUALITY_OVERRIDES) {
      const button = el("button", "hud-btn", QUALITY_OVERRIDE_LABELS[id]);
      button.type = "button";
      button.addEventListener("click", () => cb.onQuality(id));
      this.qualityBtns.set(id, button);
      actions.append(button);
    }
    rightPanel.append(sRow, bRow, tRow, actions);

    top.append(leftPanel, this.tutorialBox, rightPanel);

    // Center toast
    this.toastEl = el("div", "toast", "");

    // Bottom status strip
    const bottom = el("div", "hud-bottom");
    const strip = el("div", "status-strip");

    const heartBlock = el("div", "stat-block");
    heartBlock.append(el("span", "stat-label", "Fluff HP"));
    const heartRow = el("div", "hearts-row");
    for (let i = 0; i < TUNING.playerMaxHp; i++) {
      const pip = el("span", "pip heart on");
      this.heartPips.push(pip);
      heartRow.append(pip);
    }
    heartBlock.append(heartRow);

    const seedBlock = el("div", "stat-block");
    seedBlock.append(el("span", "stat-label", "Calm Seeds"));
    const seedRow = el("div", "seeds-row");
    for (let i = 0; i < TUNING.seedMaxCarry; i++) {
      const pip = el("span", "pip seed");
      this.seedPips.push(pip);
      seedRow.append(pip);
    }
    seedBlock.append(seedRow);

    const angerBlock = el("div", "stat-block anger-block");
    const aRow = el("div", "hud-title-row");
    aRow.append(el("span", "stat-label", "Anger (F to Puff)"), (this.angerVal = el("span", "hud-value", "0%")));
    const aTrack = el("div", "bar-track");
    this.angerBar = el("div", "bar-fill anger");
    aTrack.append(this.angerBar);
    angerBlock.append(aRow, aTrack);

    const grooveBlock = el("div", "stat-block groove-block");
    const grRow = el("div", "hud-title-row");
    grRow.append(el("span", "stat-label", "Audio Loop"), (this.grooveVal = el("span", "hud-value", "124 BPM")));
    const dots = el("div", "groove-dots");
    for (let i = 0; i < 8; i++) {
      const dot = el("span", "groove-dot");
      this.grooveDots.push(dot);
      dots.append(dot);
    }
    grooveBlock.append(grRow, dots);

    strip.append(heartBlock, seedBlock, angerBlock, grooveBlock);
    bottom.append(strip);

    // Title / Intro Overlay
    this.titleOverlay = el("div", "overlay");
    const titleCard = el("div", "card");
    titleCard.append(
      el("p", "card-kicker", "Open Game Studio (D20 v1.2.0) · Stage 2 Grey-Box Prototype"),
      el("h1", undefined, "Fury Fluff"),
      el(
        "p",
        undefined,
        "You are a tiny, very fluffy, very angry meadow creature. Robotic mowers are stripping your garden and rival fluffies are equally furious. Stay calm to carry and plant seeds, or unleash your Anger to Puff-Charge mowers and bait rivals into smashing them!",
      ),
    );
    const controlsGrid = el("div", "controls-grid");
    const rows: Array<[string, string]> = [
      ["WASD / Arrows", "Move calmly to gather & plant seeds on brown patches"],
      ["Space", "Hop-dodge attacks (close dodges build Anger!)"],
      ["F / Left Click", "Puff-Charge! Knocks mowers & smashes crates (scatters held seeds)"],
      ["Q", "Angry Squeak — provokes nearby Rival Fluffies into telegraphed charges"],
      ["Shift", "Deep Breath — cools Anger fast & widens calm seed pickup"],
      ["M / R / Esc", "Mute adaptive music / Instant restart / Pause"],
    ];
    for (const [k, desc] of rows) {
      controlsGrid.append(el("span", "controls-key", k), el("span", undefined, desc));
    }
    const startRow = el("div", "btn-row");
    const startBtn = el("button", "btn-primary", "Play Meadow Round");
    startBtn.type = "button";
    startBtn.addEventListener("click", cb.onStart);
    startRow.append(startBtn);
    titleCard.append(
      controlsGrid,
      startRow,
      el(
        "p",
        "note-small",
        "Stage 2 grey-box build for playtesting (~2–3 min round). Detailed 3D art and the zoto-rendered intro MP4 will follow playtest feedback.",
      ),
    );
    this.titleOverlay.append(titleCard);

    // Pause Overlay
    this.pauseOverlay = el("div", "overlay");
    this.pauseOverlay.hidden = true;
    const pauseCard = el("div", "card");
    pauseCard.append(el("p", "card-kicker", "Paused"), el("h1", undefined, "Catch Your Breath"));
    const pRow = el("div", "btn-row");
    const resumeBtn = el("button", "btn-primary", "Resume");
    resumeBtn.type = "button";
    resumeBtn.addEventListener("click", cb.onResume);
    const pRestartBtn = el("button", "btn-secondary", "Restart (R)");
    pRestartBtn.type = "button";
    pRestartBtn.addEventListener("click", cb.onRestart);
    pRow.append(resumeBtn, pRestartBtn);
    pauseCard.append(pRow);
    this.pauseOverlay.append(pauseCard);

    // Win / Lose Overlay
    this.endOverlay = el("div", "overlay");
    this.endOverlay.hidden = true;
    const endCard = el("div", "card");
    this.endKicker = el("p", "card-kicker", "");
    this.endTitle = el("h1", undefined, "");
    this.endDesc = el("p", undefined, "");
    this.endStats = el("div", "stats-grid");
    const endRow = el("div", "btn-row");
    const againBtn = el("button", "btn-primary", "Play Again (R)");
    againBtn.type = "button";
    againBtn.addEventListener("click", cb.onRestart);
    endRow.append(againBtn);
    endCard.append(this.endKicker, this.endTitle, this.endDesc, this.endStats, endRow);
    this.endOverlay.append(endCard);

    root.append(top, this.toastEl, bottom, this.titleOverlay, this.pauseOverlay, this.endOverlay);
  }

  setQuality(override: QualityOverride, resolved: QualityPresetId): void {
    for (const [id, button] of this.qualityBtns) {
      const on = id === override;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
      button.title = id === "auto" ? `Auto · ${QUALITY_OVERRIDE_LABELS[resolved]}` : QUALITY_OVERRIDE_LABELS[id];
    }
  }

  setScreens(screen: "title" | "play" | "paused" | "end"): void {
    this.titleOverlay.hidden = screen !== "title";
    this.pauseOverlay.hidden = screen !== "paused";
    this.endOverlay.hidden = screen !== "end";
  }

  showToast(text: string, duration = 2.0): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add("visible");
    this.toastTimer = duration;
  }

  update(
    sim: FuryFluffSim,
    dt: number,
    bestScore: number,
    band: BandSnapshot,
    reducedMotion: boolean,
    events: readonly SimEvent[],
  ): void {
    for (const ev of events) {
      if (ev.kind === "rival_crash") this.showToast("RIVAL CRASH! Friendly-fire bonk!", 2.2);
      else if (ev.kind === "final_wave") this.showToast("FINAL WAVE — MEGA-TRIM ASSAULT!", 3.2);
      else if (ev.kind === "seed_scatter") this.showToast("PUFFED UP! Carried seeds scattered!", 1.7);
      else if (ev.kind === "crate_break") this.showToast(`CRATE SMASHED! +${ev.seedsDropped} seeds`, 1.6);
      else if (ev.kind === "dodge" && ev.closeCall) this.showToast("CLOSE DODGE! +Anger", 1.1);
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer <= 0) this.toastEl.classList.remove("visible");
    }

    if (sim.phase === "final_wave") {
      this.meadowVal.textContent = `FINAL WAVE · ${sim.mowers.length} left`;
      this.meadowBar.style.width = "100%";
    } else {
      this.meadowVal.textContent = `${sim.restoredCount} / ${sim.restoredGoal} patches`;
      this.meadowBar.style.width = `${Math.round((sim.restoredCount / sim.restoredGoal) * 100)}%`;
    }

    const gardenPct = Math.round((sim.gardenHp / sim.gardenMaxHp) * 100);
    this.gardenVal.textContent = `${gardenPct}%`;
    this.gardenBar.style.width = `${gardenPct}%`;

    // Micro-tutorial banner
    if (sim.tutorialStep < TUTORIAL_STEPS.length && !sim.over) {
      this.tutorialBox.hidden = false;
      this.tutorialTag.textContent = `TIP ${sim.tutorialStep + 1}/${TUTORIAL_STEPS.length}`;
      this.tutorialText.textContent = TUTORIAL_STEPS[sim.tutorialStep]!;
    } else if (sim.phase === "final_wave" && !sim.over) {
      this.tutorialBox.hidden = false;
      this.tutorialTag.textContent = "FINAL WAVE";
      this.tutorialText.textContent = "Clear every robotic mower while keeping the Central Garden alive!";
    } else {
      this.tutorialBox.hidden = true;
    }

    this.scoreVal.textContent = String(sim.score);
    this.bestVal.textContent = String(bestScore);
    this.timeVal.textContent = fmtTime(sim.time);

    this.muteBtn.textContent = band.muted ? "Sound: Off" : "Sound: On";
    this.muteBtn.classList.toggle("active", !band.muted);
    this.motionBtn.textContent = reducedMotion ? "Shake: Off" : "Shake: On";
    this.motionBtn.classList.toggle("active", reducedMotion);

    for (let i = 0; i < this.heartPips.length; i++) {
      this.heartPips[i]!.classList.toggle("on", i < sim.player.hp);
    }
    for (let i = 0; i < this.seedPips.length; i++) {
      this.seedPips[i]!.classList.toggle("on", i < sim.player.seeds);
    }

    const angerPct = Math.round(sim.player.anger);
    this.angerVal.textContent = angerPct >= TUNING.chargeMinAnger ? `${angerPct}% READY` : `${angerPct}%`;
    this.angerBar.style.width = `${angerPct}%`;
    this.angerBar.classList.toggle("ready", angerPct >= TUNING.chargeMinAnger);

    this.grooveVal.textContent = `${band.bpm} BPM · ${Math.round(band.groove * 100)}%`;
    const lit = Math.min(8, Math.round(band.occupiedSteps * 0.8 + band.groove * 4));
    for (let i = 0; i < this.grooveDots.length; i++) {
      this.grooveDots[i]!.classList.toggle("on", i < lit);
    }

    if (sim.over) {
      this.populateEndCard(sim, bestScore);
    }
  }

  private populateEndCard(sim: FuryFluffSim, bestScore: number): void {
    const won = sim.over === "win";
    this.endKicker.textContent = won ? "Meadow Restored" : "Garden Overrun";
    this.endTitle.textContent = won ? "Fluffy Victory!" : "Too Much Trim!";
    this.endDesc.textContent = won
      ? "Every scarred patch is blooming again and the Mega-Trim Assault is tumbling into the hedges. You remain small, fluffy, and gloriously triumphant."
      : sim.loseReason === "garden_destroyed"
        ? "The robotic mowers chewed through the Central Garden! Knock them back with Puff-Charges or bait Rival Fluffies into their path."
        : "You got bonked one too many times! Use Space to hop-dodge attacks and build Anger safely.";

    this.endStats.replaceChildren();
    const tiles: Array<[string, string]> = [
      ["Score", String(sim.score)],
      ["Best Score", String(bestScore)],
      ["Round Time", fmtTime(sim.time)],
      ["Patches Restored", `${sim.restoredCount} / ${sim.restoredGoal}`],
      ["Mowers Bonked", String(sim.stats.mowersBonked)],
      ["Rival Crashes Baited", String(sim.stats.rivalCrashes)],
    ];
    for (const [label, value] of tiles) {
      const tile = el("div", "stat-tile");
      tile.append(el("span", "stat-tile-label", label), el("span", "stat-tile-value", value));
      this.endStats.append(tile);
    }
  }
}

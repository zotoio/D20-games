import { coatGradeOf, COWS } from "../content/cows.ts";
import { glamourLabel } from "../content/glamour.ts";
import { FOODS } from "../content/foods.ts";
import { RULES } from "../content/rules.ts";
import { CHAPTER_COPY } from "../content/story.ts";
import {
  BRUSH_KINDS,
  BRUSHES,
  JUDGE_BOSS,
  MUTATIONS,
  STAGE_IDS,
  STAGES,
  WEIRD_ANOMALIES,
  type BrushKind,
  type StageId,
} from "../content/weird.ts";
import type { LoseReason } from "../game/events.ts";
import type { HighlandFurySim } from "../game/sim.ts";

export interface HallOfFameDisplayEntry {
  readonly stageId: string;
  readonly stageName: string;
  readonly fairValue: number;
  readonly score: number;
  readonly wave: number;
  readonly mutations: readonly string[];
  readonly cowCount: number;
  readonly date: string;
}

export type DismissAction =
  | "none"
  | "play"
  | "closeIntroVideo"
  | "closeLineage"
  | "pause"
  | "resume"
  | "returnTitle";

export interface ModalDismissState {
  readonly screen: "title" | "play" | "paused" | "over";
  readonly watchingIntroVideo: boolean;
  readonly showLineage: boolean;
}

/** Resolves the Esc key action so nested overlays always dismiss before pausing. */
export function resolveEscapeAction(state: ModalDismissState): DismissAction {
  if (state.screen === "title") {
    return state.watchingIntroVideo ? "closeIntroVideo" : "play";
  }
  if (state.showLineage) return "closeLineage";
  if (state.screen === "paused") return "resume";
  if (state.screen === "play") return "pause";
  return "returnTitle";
}

/** Resolves close-button or backdrop tap/click dismissal for the active modal. */
export function resolveOverlayDismissAction(state: ModalDismissState): DismissAction {
  if (state.screen === "title") {
    return state.watchingIntroVideo ? "closeIntroVideo" : "play";
  }
  if (state.screen === "paused") return "resume";
  if (state.screen === "over") return "returnTitle";
  return "none";
}

export interface HudCallbacks {
  readonly onPlay: (stageId?: StageId) => void;
  readonly onSelectStage: (stageId: StageId) => void;
  readonly onUnlockAllStages: () => void;
  readonly onSkipIntro: () => void;
  readonly onRestart: () => void;
  readonly onReturnTitle: () => void;
  readonly onResume: () => void;
  readonly onToggleMute: () => void;
  readonly onToggleReducedMotion: () => void;
  readonly onSetLookSensitivity: (value: number) => void;
  readonly onToggleLineage: () => void;
  readonly onCloseLineage: () => void;
  readonly onSetIntroVideo: (open: boolean) => void;
  readonly onDismissOverlay: () => void;
  readonly onDismissChapterBanner: () => void;
  readonly onDismissToast: () => void;
  readonly onSelectBrush: (kind: BrushKind) => void;
  readonly onTriggerMooShockwave: () => void;
  readonly onSetQuality: (value: string) => void;
  readonly onSetBloodWasm: (on: boolean) => void;
}

export interface HudState {
  readonly screen: "title" | "play" | "paused" | "over";
  readonly sim: HighlandFurySim;
  readonly selectedStageId: StageId;
  readonly unlockedStageIndex: number;
  readonly clearedStages: readonly string[];
  readonly endlessBestWave: number;
  readonly hallOfFame: readonly HallOfFameDisplayEntry[];
  readonly muted: boolean;
  readonly reducedMotion: boolean;
  readonly lookSensitivity: number;
  readonly showLineage: boolean;
  readonly watchingIntroVideo: boolean;
  readonly chapterBannerDismissed: boolean;
  readonly touchMode: boolean;
  readonly pointerLocked: boolean;
  readonly bestFairValue: number;
  readonly bestScore: number;
  readonly toastText: string;
  /** Optional zoto-rendered intro MP4 URL when declared in `public/assets/manifest.json`. */
  readonly introVideoUrl: string | null;
  readonly qualityOverride: string;
  readonly bloodWasm: boolean;
}

const LOSE_COPY: Readonly<Record<LoseReason, { title: string; body: string }>> = {
  pasture: {
    title: "Central Pasture Shredded!",
    body: "The coastal contraptions chewed the sanctuary down to 0%. Fire Highland Rage Charge [F], Synchronized Herd Moo Shockwave [V], or lure Barnacle [Q] into mowers earlier.",
  },
  herd: {
    title: "The Highland Herd Wandered Off",
    body: "Too many cows went unfed and wandered back into the mist. Feed kelp buns and hay [E] to keep at least 2 cows thriving.",
  },
  hearts: {
    title: "Knocked Out on the Coast!",
    body: "Between shotgun blasts, tape ribbons, mowers, and Barnacle charges, you ran out of hearts. Dodge-dash [Space] through telegraphs to build Anger!",
  },
  tide: {
    title: "High Tide Swamped the Shore!",
    body: "The sea surged in before the herd reached the Fair Truck at the North Gate. Restore meadow patches, awaken weird mutations, and lead the cows north in time.",
  },
};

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

function bindBackdropDismiss(backdrop: HTMLElement, onDismiss: () => void): void {
  let downOnBackdrop = false;
  backdrop.addEventListener("pointerdown", (e) => {
    downOnBackdrop = e.target === backdrop;
  });
  backdrop.addEventListener("pointercancel", () => {
    downOnBackdrop = false;
  });
  backdrop.addEventListener("click", (e) => {
    if (downOnBackdrop && e.target === backdrop) {
      onDismiss();
    }
    downOnBackdrop = false;
  });
}

function makeCloseButton(className: string, ariaLabel: string, onClick: () => void): HTMLButtonElement {
  const btn = el("button", className, "×");
  btn.type = "button";
  btn.setAttribute("aria-label", ariaLabel);
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

/**
 * Clean, textContent-only DOM HUD, 5-Stage Campaign + Endless Weird Select,
 * Persistent Pedigree Hall of Fame, Swappable 1/2/3 Brushes, Herd Moo Shockwave,
 * Judge-o-Matic Boss HP Bar, and Seaside Fair Golden Bell Award Ceremony.
 */
export class HighlandHud {
  private readonly root: HTMLElement;
  private readonly topBar: HTMLElement;
  private readonly stageVal: HTMLElement;
  private readonly heartsVal: HTMLElement;
  private readonly pastureVal: HTMLElement;
  private readonly pastureBar: HTMLElement;
  private readonly angerVal: HTMLElement;
  private readonly angerBar: HTMLElement;
  private readonly fairVal: HTMLElement;
  private readonly rivalVal: HTMLElement;
  private readonly patchesVal: HTMLElement;
  private readonly tideVal: HTMLElement;

  private readonly chapterBanner: HTMLElement;
  private readonly chapterTitle: HTMLElement;
  private readonly chapterObj: HTMLElement;

  private readonly bossBar: HTMLElement;
  private readonly bossTitle: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly anomalyPill: HTMLElement;

  private readonly weirdToolbar: HTMLElement;
  private readonly brushBtns: { kind: BrushKind; btn: HTMLButtonElement }[] = [];
  private readonly mooBtn: HTMLButtonElement;

  private readonly lineageBackdrop: HTMLElement;
  private readonly lineagePanel: HTMLElement;
  private readonly lineagePerkBanner: HTMLElement;
  private readonly lineageBody: HTMLElement;
  private readonly lineageBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly motionBtn: HTMLButtonElement;
  private readonly skipIntroBtn: HTMLButtonElement;
  private readonly glamourStamp: HTMLElement;

  private readonly carryStrip: HTMLElement;
  private readonly promptPill: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly toastTextEl: HTMLElement;
  private readonly crosshair: HTMLElement;

  private readonly overlay: HTMLElement;
  private readonly card: HTMLElement;
  private lastOverlayKey = "";
  private readonly callbacks: HudCallbacks;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.root = container;
    this.callbacks = callbacks;
    this.root.textContent = "";

    // Top telemetry strip
    this.topBar = el("header", "hud-top");
    const leftGroup = el("div", "hud-group");
    const rightGroup = el("div", "hud-group");

    const mkStat = (label: string): { box: HTMLElement; val: HTMLElement } => {
      const box = el("div", "stat-pill");
      box.append(el("span", "stat-label", label));
      const val = el("strong", "stat-val", "—");
      box.append(val);
      return { box, val };
    };

    const stageStat = mkStat("STAGE");
    this.stageVal = stageStat.val;

    const hearts = mkStat("HEARTS");
    this.heartsVal = hearts.val;

    const pasture = mkStat("PASTURE");
    this.pastureVal = pasture.val;
    const pTrack = el("div", "mini-track");
    this.pastureBar = el("div", "mini-fill fill-moss");
    pTrack.append(this.pastureBar);
    pasture.box.append(pTrack);

    const anger = mkStat("RAGE");
    this.angerVal = anger.val;
    const aTrack = el("div", "mini-track");
    this.angerBar = el("div", "mini-fill fill-rage");
    aTrack.append(this.angerBar);
    anger.box.append(aTrack);

    const fair = mkStat("HERD VALUE");
    this.fairVal = fair.val;

    const rival = mkStat("RIVALS");
    this.rivalVal = rival.val;

    const patches = mkStat("MEADOW");
    this.patchesVal = patches.val;

    const tide = mkStat("TIDE");
    this.tideVal = tide.val;

    leftGroup.append(stageStat.box, hearts.box, pasture.box, anger.box);
    rightGroup.append(fair.box, rival.box, patches.box, tide.box);

    // Quick utility buttons
    const controlsRow = el("div", "hud-actions");
    this.lineageBtn = el("button", "chip-btn", "Lineage [L]");
    this.lineageBtn.type = "button";
    this.lineageBtn.addEventListener("click", callbacks.onToggleLineage);

    this.skipIntroBtn = el("button", "chip-btn chip-warm", "Skip to Beach");
    this.skipIntroBtn.type = "button";
    this.skipIntroBtn.addEventListener("click", callbacks.onSkipIntro);

    this.motionBtn = el("button", "chip-btn", "Motion: Full");
    this.motionBtn.type = "button";
    this.motionBtn.addEventListener("click", callbacks.onToggleReducedMotion);

    this.muteBtn = el("button", "chip-btn", "Audio [M]");
    this.muteBtn.type = "button";
    this.muteBtn.addEventListener("click", callbacks.onToggleMute);

    controlsRow.append(this.lineageBtn, this.skipIntroBtn, this.motionBtn, this.muteBtn);
    this.glamourStamp = el("div", "glamour-stamp");
    this.glamourStamp.hidden = true;
    this.topBar.append(leftGroup, rightGroup, controlsRow, this.glamourStamp);

    // Chapter / Seaside Fair objectives banner (tap or × to dismiss until next chapter)
    this.chapterBanner = el("section", "chapter-banner");
    const bannerTextWrap = el("div", "chapter-copy");
    this.chapterTitle = el("div", "chapter-title");
    this.chapterObj = el("div", "chapter-obj");
    bannerTextWrap.append(this.chapterTitle, this.chapterObj);
    const bannerClose = makeCloseButton("banner-close-btn", "Hide objective banner", callbacks.onDismissChapterBanner);
    this.chapterBanner.append(bannerTextWrap, bannerClose);
    this.chapterBanner.addEventListener("click", callbacks.onDismissChapterBanner);

    // Judge-o-Matic Boss HP Bar (Stage 4)
    this.bossBar = el("div", "boss-bar");
    this.bossBar.hidden = true;
    this.bossTitle = el("div", "boss-title", JUDGE_BOSS.name);
    const bossTrack = el("div", "boss-track");
    this.bossFill = el("div", "boss-fill");
    bossTrack.append(this.bossFill);
    this.bossBar.append(this.bossTitle, bossTrack);

    // Active Weird Coastal Anomaly Pill (Stage 3 & Endless)
    this.anomalyPill = el("div", "anomaly-pill");
    this.anomalyPill.hidden = true;

    // Swappable Tactile Brushes (1/2/3) + Synchronized Herd Moo Shockwave button
    this.weirdToolbar = el("div", "weird-toolbar");
    const brushRow = el("div", "brush-row");
    for (const kind of BRUSH_KINDS) {
      const def = BRUSHES[kind];
      const btn = el("button", "brush-btn", `[${def.shortLabel}]`);
      btn.type = "button";
      btn.addEventListener("click", () => callbacks.onSelectBrush(kind));
      brushRow.append(btn);
      this.brushBtns.push({ kind, btn });
    }
    this.mooBtn = el("button", "moo-btn", "[V] Herd Moo Shockwave (0/3 brushed)");
    this.mooBtn.type = "button";
    this.mooBtn.addEventListener("click", callbacks.onTriggerMooShockwave);
    this.weirdToolbar.append(brushRow, this.mooBtn);

    // Gen 1 -> Gen 2 -> Gen 3 Highland Lineage & Weird Mutation Panel
    this.lineageBackdrop = el("div", "lineage-backdrop");
    this.lineageBackdrop.hidden = true;
    bindBackdropDismiss(this.lineageBackdrop, callbacks.onCloseLineage);

    this.lineagePanel = el("aside", "lineage-panel");
    const lHeader = el("div", "lineage-head");
    const lHeadText = el("div", "lineage-head-text");
    lHeadText.append(el("span", "lineage-kicker", "HIGHLAND LINEAGE · WEIRD MUTATIONS"));
    lHeadText.append(el("span", "lineage-hint", "[L] expand tree · Brush [B] · 1/2/3 Brushes"));
    const lClose = makeCloseButton("panel-close-btn", "Close lineage panel", callbacks.onCloseLineage);
    lHeader.append(lHeadText, lClose);
    this.lineagePerkBanner = el("div", "lineage-perks");
    this.lineageBody = el("div", "lineage-body");
    this.lineagePanel.append(lHeader, this.lineagePerkBanner, this.lineageBody);

    // Center crosshair & contextual action prompt
    this.crosshair = el("div", "crosshair");
    this.promptPill = el("div", "prompt-pill");
    this.toastEl = el("div", "toast-pill");
    this.toastTextEl = el("span", "toast-text");
    const toastClose = makeCloseButton("pill-close-btn", "Dismiss notification", callbacks.onDismissToast);
    this.toastEl.append(this.toastTextEl, toastClose);
    this.toastEl.addEventListener("click", callbacks.onDismissToast);
    this.carryStrip = el("div", "carry-strip");

    // Modal overlay (Title / Stage Select / Intro Film / Pause / Golden Bell Ceremony / Lose)
    this.overlay = el("div", "overlay");
    this.overlay.hidden = true;
    bindBackdropDismiss(this.overlay, callbacks.onDismissOverlay);
    this.card = el("div", "card");
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-modal", "true");
    this.overlay.append(this.card);

    this.root.append(
      this.topBar,
      this.chapterBanner,
      this.bossBar,
      this.anomalyPill,
      this.weirdToolbar,
      this.lineageBackdrop,
      this.lineagePanel,
      this.crosshair,
      this.promptPill,
      this.toastEl,
      this.carryStrip,
      this.overlay,
    );
  }

  private releaseActiveMedia(): void {
    const videos = this.card.querySelectorAll("video");
    for (const v of videos) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
  }

  update(state: HudState): void {
    const { sim } = state;
    const playing = state.screen === "play";
    const stageDef = STAGES[sim.stageId];

    this.root.classList.toggle("is-touch", state.touchMode);
    this.topBar.hidden = state.screen === "title";
    this.chapterBanner.hidden = state.screen === "title" || state.chapterBannerDismissed;
    this.lineagePanel.hidden = state.screen === "title" || (state.screen === "over" && !state.showLineage);
    this.lineageBackdrop.hidden = !(state.showLineage && state.screen !== "title" && state.screen !== "over");
    this.weirdToolbar.hidden = !playing || state.touchMode;
    this.crosshair.hidden = !playing || state.showLineage;
    this.carryStrip.hidden = !playing || state.touchMode;

    // Telemetry
    this.stageVal.textContent = stageDef.isEndless
      ? `W${sim.endlessWave} · x${sim.waveMultiplier.toFixed(1)}`
      : `${stageDef.index + 1}/4 ${stageDef.name}`;

    this.heartsVal.textContent = `${"♥".repeat(sim.player.hearts)}${"·".repeat(Math.max(0, RULES.maxHearts - sim.player.hearts))}`;
    const hpPct = Math.round((sim.centralHp / RULES.centralMaxHp) * 100);
    this.pastureVal.textContent = `${hpPct}%`;
    this.pastureBar.style.width = `${hpPct}%`;

    const angerPct = Math.round(sim.player.anger);
    this.angerVal.textContent =
      angerPct >= RULES.rageChargeCost ? `${angerPct}% READY!` : `${angerPct}%`;
    this.angerBar.style.width = `${angerPct}%`;
    this.angerBar.classList.toggle("ready", angerPct >= RULES.rageChargeCost);

    this.fairVal.textContent = `£${sim.herdFairValue}`;
    this.fairVal.classList.toggle("winning", sim.herdFairValue > sim.rivalScore);
    this.rivalVal.textContent = `£${sim.rivalScore}`;
    this.patchesVal.textContent = `${sim.patchesRestored}/${sim.patchesGoal}`;

    const isIntro = CHAPTER_COPY[sim.chapter].isIntro;
    this.tideVal.textContent = stageDef.isEndless
      ? `WAVE ${sim.endlessWave}`
      : isIntro
        ? "INTRO"
        : `${Math.ceil(sim.tideRemainingSec)}s`;
    this.skipIntroBtn.hidden = !isIntro || !playing;
    this.muteBtn.textContent = state.muted ? "Muted [M]" : "Audio [M]";
    this.motionBtn.textContent = state.reducedMotion ? "Motion: Calm" : "Motion: Full";
    this.lineageBtn.textContent = state.showLineage ? "Lineage [L] ▲" : "Lineage [L] ▼";

    const crowned = sim.cows.filter((c) => c.state !== "lost" && c.glamourTier === "crown").length;
    const shaded = sim.cows.filter((c) => c.state !== "lost" && (c.glamourTier === "shades" || c.glamourTier === "crown")).length;
    this.glamourStamp.hidden = !playing || shaded === 0;
    this.glamourStamp.textContent =
      crowned > 0 ? `${crowned} Show-Ring Crown${crowned === 1 ? "" : "s"}` : `${shaded} Coastal Shades`;

    // Chapter banner
    const copy = CHAPTER_COPY[sim.chapter];
    this.chapterTitle.textContent = `${stageDef.numberLabel}: ${stageDef.name} — ${copy.banner}`;
    this.chapterObj.textContent = copy.objective;

    // Judge-o-Matic Boss HP Bar
    const showBoss = playing && sim.judgeBoss.active;
    this.bossBar.hidden = !showBoss;
    if (showBoss) {
      const dazzleNote = sim.judgeBoss.dazzledTimer > 0 ? " · DAZZLED!" : "";
      this.bossTitle.textContent = `${JUDGE_BOSS.name} — ${sim.judgeBoss.springs}/${sim.judgeBoss.maxSprings} BRASS SPRINGS${dazzleNote}`;
      this.bossFill.style.width = `${Math.round((sim.judgeBoss.springs / sim.judgeBoss.maxSprings) * 100)}%`;
    }

    // Active Weird Anomaly Pill
    const showAnomaly = playing && sim.activeAnomaly !== null;
    this.anomalyPill.hidden = !showAnomaly;
    if (showAnomaly && sim.activeAnomaly) {
      const aDef = WEIRD_ANOMALIES[sim.activeAnomaly];
      this.anomalyPill.textContent = `WEIRD EVENT: ${aDef.label} (${Math.ceil(sim.anomalyTimer)}s) — ${aDef.summary}`;
    }

    // Swappable Brush Buttons + Herd Moo Shockwave button
    for (const item of this.brushBtns) {
      item.btn.classList.toggle("active", sim.player.activeBrush === item.kind);
    }
    const mooReady = sim.mooShockwaveReady;
    this.mooBtn.classList.toggle("ready", mooReady);
    if (mooReady) {
      this.mooBtn.textContent = `[V / Q] HERD MOO SHOCKWAVE READY! (${sim.brushedCowsCount} cows)`;
    } else if (sim.player.mooShockwaveCooldown > 0) {
      this.mooBtn.textContent = `[V] Moo Shockwave recharging (${Math.ceil(sim.player.mooShockwaveCooldown)}s)`;
    } else {
      this.mooBtn.textContent = `[V] Herd Moo Shockwave (${sim.brushedCowsCount}/${RULES.mooShockwaveMinBrushed} brushed)`;
    }

    // Render Gen 1 -> Gen 2 -> Gen 3 Highland Lineage & Weird Mutation panel
    this.lineagePanel.classList.toggle("expanded", state.showLineage);
    this.renderLineage(sim, state.showLineage);

    // Carried items & controls footer
    const foodLabels =
      sim.player.carryingFood.length > 0
        ? sim.player.carryingFood.map((k) => FOODS[k].label).join(" · ")
        : "Empty";
    const calmTag = sim.player.calm
      ? sim.activeCalmRadiusBonus > 0
        ? ` · CALM AURA (+${sim.activeCalmRadiusBonus.toFixed(1)}m)`
        : " · CALM FOCUS"
      : "";
    const brushLabel = BRUSHES[sim.player.activeBrush].shortLabel;
    const lookHint = state.pointerLocked ? "" : " · Click view to look";
    this.carryStrip.textContent = `Brush: ${brushLabel} [1/2/3]   |   Forage (${sim.player.carryingFood.length}/${RULES.maxCarryFood}): ${foodLabels}   |   Seeds: ${sim.player.carryingSeeds}/${RULES.maxCarrySeeds}${calmTag}${lookHint}`;

    // Context prompt (non-blocking pill)
    const prompt = sim.getContextPrompt();
    this.promptPill.hidden = !playing || !prompt.label || state.showLineage;
    this.promptPill.textContent = prompt.label;

    // Toast notification (tap or × to dismiss)
    this.toastEl.hidden = !playing || !state.toastText || state.showLineage;
    this.toastTextEl.textContent = state.toastText;

    // Modal overlay rendering (rebuilt only when key changes so buttons stay responsive)
    const overlayKey = `${state.screen}:${sim.stageId}:${state.selectedStageId}:${state.unlockedStageIndex}:${state.clearedStages.join(",")}:${state.hallOfFame.length}:${sim.over ?? ""}:${sim.loseReason ?? ""}:${sim.endlessWave}:${state.bestFairValue}:${state.bestScore}:${state.reducedMotion}:${state.muted}:${state.touchMode}:${state.introVideoUrl ?? ""}:${state.watchingIntroVideo}:${state.qualityOverride}:${state.bloodWasm}`;
    this.overlay.hidden = playing;
    if (playing) {
      if (this.lastOverlayKey !== "") {
        this.releaseActiveMedia();
        this.lastOverlayKey = "";
      }
      return;
    }
    if (overlayKey !== this.lastOverlayKey) {
      this.lastOverlayKey = overlayKey;
      this.renderOverlay(state);
    }
  }

  private renderLineage(sim: HighlandFurySim, expanded: boolean): void {
    this.lineageBody.textContent = "";
    const mutCount = sim.uniqueMutations.length;

    this.lineagePerkBanner.hidden = !expanded && sim.activeCalmRadiusBonus <= 0 && mutCount === 0;
    this.lineagePerkBanner.textContent =
      mutCount > 0
        ? `Weird Lineage: ${mutCount} unique mutations · Calm +${sim.activeCalmRadiusBonus.toFixed(1)}m`
        : sim.activeCalmRadiusBonus > 0
          ? `Active Lineage Aura: +${sim.activeCalmRadiusBonus.toFixed(2)}m Calm pickup & cooling`
          : "Feed Sea-Kelp Buns or brush to >=78% to awaken weird mutations!";

    const buildRow = (c: (typeof sim.cows)[number]): HTMLElement => {
      const def = COWS[c.kind];
      const row = el("div", `cow-row gen-${def.generation} ${c.state === "lost" ? "cow-lost" : ""}`);

      const top = el("div", "cow-row-top");
      const nameWrap = el("span", "cow-name");
      if (expanded && def.generation > 1) {
        nameWrap.append(el("span", "tree-branch", def.generation === 3 ? "  └─ " : "└─ "));
      }
      const swatch = el("span", "coat-dot");
      swatch.style.backgroundColor = `#${def.coatHex.toString(16).padStart(6, "0")}`;
      nameWrap.append(swatch, document.createTextNode(c.displayName || def.name));
      const badge = el("span", "gen-badge", `G${def.generation}`);
      const val = el("strong", "cow-val", c.state === "lost" ? "LOST" : `£${c.fairValue}`);
      top.append(nameWrap, badge, val);
      row.append(top);

      const grade = coatGradeOf(c.groomed);
      const meta = el(
        "div",
        "cow-meta",
        c.state === "lost"
          ? "Wandered into the sea-mist"
          : `${grade} ${Math.round(c.groomed * 100)}%${glamourLabel(c.glamourTier) ? ` · ${glamourLabel(c.glamourTier)}` : ""} · Friendly ${Math.round(Math.min(100, c.friendliness + c.inheritedBonus))}% · Hunger ${Math.round(c.hunger)}%`,
      );
      row.append(meta);

      if (c.mutations.length > 0 && c.state !== "lost") {
        const mutRow = el("div", "mut-row");
        for (const m of c.mutations) {
          mutRow.append(el("span", "mut-chip", MUTATIONS[m].shortTag));
        }
        row.append(mutRow);
      }

      if (expanded && c.state !== "lost") {
        const pedigreeNote =
          def.parents.length > 0
            ? `Pedigree x${c.lineageMultiplier.toFixed(2)} (+${c.inheritedBonus} inherited) · ${def.perkSummary}`
            : def.perkSummary;
        row.append(el("div", "cow-quirk", `${def.quirkTitle} — ${pedigreeNote}`));
      }
      return row;
    };

    const groups: readonly [1 | 2 | 3, string][] = [
      [1, "GEN 1 FOUNDERS (Mairi × Torquil)"],
      [2, "GEN 2 CALVES (Bramble · Peatling)"],
      [3, "GEN 3 GRAND-CALVES (Weird Bloom Lineage)"],
    ];

    for (const [gen, heading] of groups) {
      const members = sim.cows.filter((c) => COWS[c.kind].generation === gen);
      if (members.length === 0) continue;
      const wrap = el("div", "gen-group");
      if (expanded) wrap.append(el("div", "gen-label", heading));
      for (const c of members) wrap.append(buildRow(c));
      this.lineageBody.append(wrap);
    }
  }

  private createCardFrame(
    kicker: string,
    title: string,
    titleClass = "",
    closeLabel = "Close",
  ): { body: HTMLElement; footer: HTMLElement } {
    this.releaseActiveMedia();
    this.card.textContent = "";

    const header = el("div", "card-header");
    const headText = el("div", "card-header-text");
    headText.append(el("div", "card-kicker", kicker));
    headText.append(el("h2", `card-title${titleClass ? ` ${titleClass}` : ""}`, title));
    const closeBtn = makeCloseButton("modal-close-btn", closeLabel, this.callbacks.onDismissOverlay);
    header.append(headText, closeBtn);

    const body = el("div", "card-body");
    const footer = el("div", "card-footer");
    this.card.append(header, body, footer);
    return { body, footer };
  }

  private renderOverlay(state: HudState): void {
    const { sim } = state;
    this.card.classList.toggle("card-wide", state.screen === "title" || (state.screen === "over" && sim.over === "win"));

    if (state.screen === "title") {
      if (state.watchingIntroVideo && state.introVideoUrl) {
        const { body, footer } = this.createCardFrame(
          "HIGHLAND FURY · INTRO FILM",
          "Dawn on the Wool-Felt Coast",
          "",
          "Close intro film",
        );
        const video = document.createElement("video");
        video.className = "intro-video";
        video.controls = true;
        video.playsInline = true;
        video.autoplay = true;
        video.src = state.introVideoUrl;
        const errNote = el(
          "p",
          "intro-error",
          "Intro film could not load on this connection. Tap Enter Coastal Croft to start playing straight away.",
        );
        errNote.hidden = true;
        video.addEventListener("error", () => {
          errNote.hidden = false;
        });
        video.addEventListener("ended", () => {
          this.callbacks.onSetIntroVideo(false);
          this.callbacks.onPlay(state.selectedStageId);
        });
        body.append(video, errNote);
        const row = el("div", "btn-row");
        const skipBtn = el("button", "btn-primary", "Enter Coastal Croft");
        skipBtn.type = "button";
        skipBtn.addEventListener("click", () => {
          this.callbacks.onSetIntroVideo(false);
          this.callbacks.onPlay(state.selectedStageId);
        });
        const backBtn = el("button", "btn-secondary", "Back to Title");
        backBtn.type = "button";
        backBtn.addEventListener("click", () => {
          this.callbacks.onSetIntroVideo(false);
        });
        row.append(skipBtn, backBtn);
        footer.append(row);
        return;
      }

      const { body, footer } = this.createCardFrame(
        "OPEN GAME STUDIO · 5-STAGE WEIRD COASTAL CAMPAIGN",
        "HIGHLAND FURY",
        "",
        "Start playing",
      );
      body.append(
        el(
          "p",
          "card-lead",
          "Brush tangled wool out of your shaggy horned Highland cows, awaken heritable weird coastal mutations (Static Puffball, Kelp-Crowned Mystic, Braided Show-Bangs, Cloud-Fluff Levitator), blast tin mowers & brass leaf-blowers with Synchronized Herd Moo Shockwaves, and smash Lord Archibald's Judge-o-Matic Carriage for the Golden Bell!",
        ),
      );

      // 5-Stage Campaign & Endless Weird Select
      const stageGrid = el("div", "stage-grid");
      for (const sid of STAGE_IDS) {
        const sDef = STAGES[sid];
        const unlocked = sDef.index <= state.unlockedStageIndex;
        const cleared = state.clearedStages.includes(sid);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.disabled = !unlocked;
        btn.className = `stage-card ${state.selectedStageId === sid ? "selected" : ""}`;
        const statusLabel = cleared ? "★ CLEARED" : unlocked ? (sDef.isEndless ? "∞ ENDLESS" : "UNLOCKED") : "LOCKED";
        btn.append(
          el("span", "stage-num", `${sDef.numberLabel} · ${statusLabel}`),
          el("span", "stage-name", sDef.name),
          el("span", "stage-sub", sDef.subtitle),
        );
        btn.addEventListener("click", () => this.callbacks.onSelectStage(sid));
        stageGrid.append(btn);
      }
      body.append(stageGrid);

      const selectedDef = STAGES[state.selectedStageId];
      body.append(el("div", "best-line", `Selected: ${selectedDef.numberLabel} (${selectedDef.name}) — ${selectedDef.description}`));

      const grid = el("div", "controls-grid");
      const items: readonly [string, string][] = state.touchMode
        ? [
            ["Left Stick", "Walk around the pasture"],
            ["Right Drag / Tap Cow", "Look around & brush shaggy bangs"],
            ["1 / 2 / 3 · BRUSH", "Swap Oak, Amber Static & Kelp-Whisk"],
            ["MOO · RAGE · DASH", "Herd shockwave · Charge · Dodge"],
          ]
        : [
            ["WASD + Mouse", "First-person walk & look"],
            ["B / Right-Click · 1/2/3", "Brush bangs · Swap Oak, Amber Static & Kelp-Whisk"],
            ["E", "Feed weird treats (Kelp Buns, Berries, Truffles) & plant seeds"],
            ["V / Q", "Synchronized Herd Moo Shockwave (3+ brushed) · Bellow lure"],
            ["F / Left-Click", "Highland Rage Charge (smash mowers & boss brass springs)"],
            ["Space · Shift · L", "Dodge-dash (+Anger) · Calm aura · Weird Lineage tree"],
          ];
      for (const [k, v] of items) {
        const cell = el("div", "ctrl-cell");
        cell.append(el("kbd", "ctrl-key", k), el("span", "ctrl-desc", v));
        grid.append(cell);
      }
      body.append(grid);

      // Persistent Pedigree Hall of Fame
      if (state.hallOfFame.length > 0 || state.bestScore > 0) {
        const hof = el("div", "hof-box");
        hof.append(
          el(
            "div",
            "ceremony-head",
            `PEDIGREE HALL OF FAME · BEST HERD £${state.bestFairValue} · BEST SCORE ${state.bestScore}${state.endlessBestWave > 0 ? ` · ENDLESS W${state.endlessBestWave}` : ""}`,
          ),
        );
        for (const entry of state.hallOfFame.slice(0, 4)) {
          const row = el("div", "hof-row");
          row.append(
            el("span", "", `${entry.stageName}${entry.wave > 1 ? ` (W${entry.wave})` : ""}`),
            el("span", "", `£${entry.fairValue} · ${entry.mutations.length} muts`),
            el("strong", "cow-val", `${entry.score} pts`),
          );
          hof.append(row);
        }
        body.append(hof);
      }

      const row = el("div", "btn-row");
      const playBtn = el("button", "btn-primary", `Play ${selectedDef.name}`);
      playBtn.type = "button";
      playBtn.addEventListener("click", () => this.callbacks.onPlay(state.selectedStageId));
      row.append(playBtn);

      if (selectedDef.hasFarmIntro) {
        const beachBtn = el("button", "btn-secondary", "Jump to Beach");
        beachBtn.type = "button";
        beachBtn.addEventListener("click", () => {
          this.callbacks.onPlay(state.selectedStageId);
          this.callbacks.onSkipIntro();
        });
        row.append(beachBtn);
      }

      if (state.unlockedStageIndex < STAGE_IDS.length - 1) {
        const unlockBtn = el("button", "btn-secondary", "Unlock All");
        unlockBtn.type = "button";
        unlockBtn.addEventListener("click", this.callbacks.onUnlockAllStages);
        row.append(unlockBtn);
      }

      if (state.introVideoUrl) {
        const filmBtn = el("button", "btn-secondary", "Intro Film");
        filmBtn.type = "button";
        filmBtn.addEventListener("click", () => {
          this.callbacks.onSetIntroVideo(true);
        });
        row.append(filmBtn);
      }

      footer.append(row);

      const titleQuality = el("label", "sensitivity-control");
      const titleQualityHeader = el("span", "sensitivity-header");
      titleQualityHeader.append(el("span", "", "Graphics Quality"), el("strong", "sensitivity-val", state.qualityOverride.toUpperCase()));
      const titleQualitySelect = document.createElement("select");
      titleQualitySelect.className = "quality-select";
      titleQualitySelect.setAttribute("aria-label", "Graphics quality override");
      for (const value of ["auto", "mobile", "low", "medium", "high", "ultra"]) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = value === "auto" ? "Auto" : value[0]!.toUpperCase() + value.slice(1);
        if (value === state.qualityOverride) opt.selected = true;
        titleQualitySelect.append(opt);
      }
      titleQualitySelect.addEventListener("change", () => this.callbacks.onSetQuality(titleQualitySelect.value));
      titleQuality.append(titleQualityHeader, titleQualitySelect);
      body.append(titleQuality);
      const bloodBtn = el("button", "chip-btn", state.bloodWasm ? "Blood WASM: On" : "Blood WASM: Off");
      bloodBtn.type = "button";
      bloodBtn.setAttribute("aria-label", "Blood WASM acceleration (experimental)");
      bloodBtn.addEventListener("click", () => this.callbacks.onSetBloodWasm(!state.bloodWasm));
      body.append(bloodBtn);
      return;
    }

    if (state.screen === "paused") {
      const { body, footer } = this.createCardFrame("PAUSED", "Catch Your Breath", "", "Resume game");
      body.append(
        el("p", "card-lead", "The coastal anomalies wait. Resume to continue grooming your weird Highland lineage."),
      );
      const prefsRow = el("div", "prefs-row");
      const muteToggle = el("button", "chip-btn", state.muted ? "Audio: Muted" : "Audio: On");
      muteToggle.type = "button";
      muteToggle.addEventListener("click", this.callbacks.onToggleMute);
      const motionToggle = el("button", "chip-btn", state.reducedMotion ? "Motion: Calm" : "Motion: Full");
      motionToggle.type = "button";
      motionToggle.addEventListener("click", this.callbacks.onToggleReducedMotion);
      prefsRow.append(muteToggle, motionToggle);

      const sensWrap = el("label", "sensitivity-control");
      const sensHeader = el("span", "sensitivity-header");
      const sensTitle = el("span", "", "Touch Look Sensitivity");
      const sensVal = el("strong", "sensitivity-val", `${state.lookSensitivity.toFixed(1)}×`);
      sensHeader.append(sensTitle, sensVal);
      const sensSlider = document.createElement("input");
      sensSlider.type = "range";
      sensSlider.className = "sensitivity-slider";
      sensSlider.min = "0.4";
      sensSlider.max = "2.4";
      sensSlider.step = "0.1";
      sensSlider.value = state.lookSensitivity.toFixed(1);
      sensSlider.setAttribute("aria-label", "Touch look sensitivity");
      sensSlider.addEventListener("input", () => {
        const next = Number.parseFloat(sensSlider.value);
        if (Number.isFinite(next)) {
          sensVal.textContent = `${next.toFixed(1)}×`;
          this.callbacks.onSetLookSensitivity(next);
        }
      });
      sensWrap.append(sensHeader, sensSlider);
      body.append(prefsRow, sensWrap);

      const qualityWrap = el("label", "sensitivity-control");
      const qualityHeader = el("span", "sensitivity-header");
      qualityHeader.append(el("span", "", "Graphics Quality"), el("strong", "sensitivity-val", state.qualityOverride.toUpperCase()));
      const qualitySelect = document.createElement("select");
      qualitySelect.className = "quality-select";
      qualitySelect.setAttribute("aria-label", "Graphics quality override");
      for (const value of ["auto", "mobile", "low", "medium", "high", "ultra"]) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = value === "auto" ? "Auto" : value[0]!.toUpperCase() + value.slice(1);
        if (value === state.qualityOverride) opt.selected = true;
        qualitySelect.append(opt);
      }
      qualitySelect.addEventListener("change", () => this.callbacks.onSetQuality(qualitySelect.value));
      qualityWrap.append(qualityHeader, qualitySelect);
      body.append(qualityWrap);
      const bloodBtn = el("button", "chip-btn", state.bloodWasm ? "Blood WASM: On" : "Blood WASM: Off");
      bloodBtn.type = "button";
      bloodBtn.setAttribute("aria-label", "Blood WASM acceleration (experimental)");
      bloodBtn.addEventListener("click", () => this.callbacks.onSetBloodWasm(!state.bloodWasm));
      body.append(bloodBtn);

      const row = el("div", "btn-row");
      const resumeBtn = el("button", "btn-primary", state.touchMode ? "Resume" : "Resume [P / Esc]");
      resumeBtn.type = "button";
      resumeBtn.addEventListener("click", this.callbacks.onResume);
      const restartBtn = el("button", "btn-secondary", state.touchMode ? "Restart" : "Restart [R]");
      restartBtn.type = "button";
      restartBtn.addEventListener("click", this.callbacks.onRestart);
      const titleBtn = el("button", "btn-secondary", "Stage Select");
      titleBtn.type = "button";
      titleBtn.addEventListener("click", this.callbacks.onReturnTitle);
      row.append(resumeBtn, restartBtn, titleBtn);
      footer.append(row);
      return;
    }

    // Victory: Seaside Fair Golden Bell Award Ceremony!
    const won = sim.over === "win";
    if (won) {
      this.renderAwardCeremony(sim);
      return;
    }

    // Defeat / Endless Weird Mode Run Summary Card
    const stageDef = STAGES[sim.stageId];
    const mutCount = sim.uniqueMutations.length;
    const copy = LOSE_COPY[sim.loseReason ?? "pasture"];
    const { body, footer } = this.createCardFrame(
      stageDef.isEndless ? `ENDLESS WEIRD MODE · WAVE ${sim.endlessWave}` : `${stageDef.numberLabel}: ${stageDef.name} · ROUND ENDED`,
      stageDef.isEndless ? `Endless Wave ${sim.endlessWave} Concluded` : copy.title,
      "lose-title",
      "Return to stage select",
    );
    body.append(el("p", "card-lead", copy.body));

    const stats = el("div", "end-stats");
    const pairs: readonly [string, string][] = [
      ["Herd Fair Value", `£${sim.herdFairValue} (Rivals £${sim.rivalScore})`],
      ["Total Score", `${sim.score}`],
      ["Weird Mutations", `${mutCount} unique · ${sim.mooShockwavesFired} Moo Shockwaves`],
      ["Meadow Restored", `${sim.patchesRestored}/${sim.patchesGoal} patches`],
      ["Contraptions / Lures", `${sim.mowersBonked} smashed · ${sim.rivalCrashes} Barnacle crashes`],
      ["Central Pasture", `${Math.round(sim.centralHp)}%`],
    ];
    for (const [label, val] of pairs) {
      const box = el("div", "end-stat");
      box.append(el("span", "stat-label", label), el("strong", "stat-val", val));
      stats.append(box);
    }
    body.append(stats);

    const row = el("div", "btn-row");
    const againBtn = el("button", "btn-primary", "Play Again [R]");
    againBtn.type = "button";
    againBtn.addEventListener("click", this.callbacks.onRestart);
    const titleBtn = el("button", "btn-secondary", "Stage Select");
    titleBtn.type = "button";
    titleBtn.addEventListener("click", this.callbacks.onReturnTitle);
    row.append(againBtn, titleBtn);
    footer.append(row);
  }

  private renderAwardCeremony(sim: HighlandFurySim): void {
    const stageDef = STAGES[sim.stageId];
    const nextStageId = STAGE_IDS[stageDef.index + 1];
    const mutCount = sim.uniqueMutations.length;
    const { body, footer } = this.createCardFrame(
      `${stageDef.numberLabel}: ${stageDef.name} · GOLDEN BELL AWARD CEREMONY`,
      stageDef.hasBoss ? "JUDGE-O-MATIC SMASHED! GOLDEN BELL CHAMPION!" : `${stageDef.name.toUpperCase()} CLEARED!`,
      "win-title",
      "Return to stage select",
    );
    body.append(
      el(
        "p",
        "card-lead",
        `Your wonderfully weird Highland lineage marched into the Fair Truck with £${sim.herdFairValue} judged worth (beating rivals' £${sim.rivalScore}), ${mutCount} weird mutations, ${sim.mooShockwavesFired} Synchronized Moo Shockwaves, and ${sim.mowersBonked} contraptions smashed!`,
      ),
      el("p", "card-lead judge-verdict", sim.judgeVerdict),
    );

    const stats = el("div", "end-stats end-stats-three");
    const pairs: readonly [string, string][] = [
      ["Herd Fair Value", `£${sim.herdFairValue}`],
      ["Total Fair Score", `${sim.score}`],
      ["Weird Mutations", `${mutCount} unique`],
      ["Contraptions Smashed", `${sim.mowersBonked} (${sim.rivalCrashes} lures)`],
      ["Moo Shockwaves", `${sim.mooShockwavesFired} choruses`],
      ["Tide Margin", `${Math.ceil(sim.tideRemainingSec)}s · ${Math.round(sim.centralHp)}% pasture`],
    ];
    for (const [label, val] of pairs) {
      const box = el("div", "end-stat");
      box.append(el("span", "stat-label", label), el("strong", "stat-val", val));
      stats.append(box);
    }
    body.append(stats);

    // Per-cow Seaside Fair Judging Ledger (including Weird Mutations & Bloom Calves!)
    const ledger = el("div", "ceremony-ledger");
    ledger.append(el("div", "ceremony-head", "HERD PEDIGREE, MUTATIONS & COAT-GRADE JUDGING LEDGER"));
    for (const c of sim.cows) {
      const def = COWS[c.kind];
      const row = el("div", `ceremony-row ${c.state === "lost" ? "cow-lost" : ""}`);
      const left = el("div", "ceremony-cow");
      const dot = el("span", "coat-dot");
      dot.style.backgroundColor = `#${def.coatHex.toString(16).padStart(6, "0")}`;
      left.append(
        dot,
        el("strong", "", c.displayName || def.name),
        el("span", "gen-badge", `G${def.generation}`),
      );
      for (const m of c.mutations) {
        left.append(el("span", "mut-chip", MUTATIONS[m].shortTag));
      }
      const mid = el(
        "span",
        "ceremony-grade",
        c.state === "lost"
          ? "Missed Ferry"
          : `${coatGradeOf(c.groomed)} (${Math.round(c.groomed * 100)}%)${glamourLabel(c.glamourTier) ? ` · ${glamourLabel(c.glamourTier)}` : ""} · Pedigree x${c.lineageMultiplier.toFixed(2)}`,
      );
      const right = el("strong", "cow-val", c.state === "lost" ? "£0" : `£${c.fairValue}`);
      row.append(left, mid, right);
      ledger.append(row);
    }
    body.append(ledger);

    const row = el("div", "btn-row");
    if (nextStageId) {
      const nextDef = STAGES[nextStageId];
      const nextBtn = el(
        "button",
        "btn-primary",
        nextDef.isEndless ? "Enter Endless Weird Mode" : `Next: ${nextDef.name}`,
      );
      nextBtn.type = "button";
      nextBtn.addEventListener("click", () => this.callbacks.onPlay(nextStageId));
      row.append(nextBtn);
    }
    const againBtn = el("button", "btn-secondary", "Replay Stage [R]");
    againBtn.type = "button";
    againBtn.addEventListener("click", this.callbacks.onRestart);
    const titleBtn = el("button", "btn-secondary", "Stage Select");
    titleBtn.type = "button";
    titleBtn.addEventListener("click", this.callbacks.onReturnTitle);
    row.append(againBtn, titleBtn);
    footer.append(row);
  }
}

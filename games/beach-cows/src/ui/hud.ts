import { QUALITY_OVERRIDE_LABELS, QUALITY_OVERRIDES, type QualityOverride, type QualityPresetId } from "@demos/quality";
import { FOODS, type FoodKind } from "../content/foods.ts";
import { fairJudgeVerdict, LINEAGE_TRAITS, type LineageRecord } from "../content/lineage.ts";
import { RULES } from "../content/rules.ts";
import { CHAPTERS, type Chapter } from "../content/story.ts";
import type { LoseReason } from "../game/events.ts";

export interface HudCowEntry {
  readonly id: string;
  readonly name: string;
  readonly generation: number;
  readonly isCalf: boolean;
  readonly coatColor: number;
  readonly patchColor: number;
  readonly hunger: number;
  readonly friendship: number;
  readonly gloss: number;
  readonly value: number;
  readonly playerFeeds: number;
  readonly departed: boolean;
  readonly traitLabel: string;
}

export interface HudSnapshot {
  readonly score: number;
  readonly bestScore: number;
  readonly rivalScore: number;
  readonly herdValue: number;
  readonly bestHerdValue: number;
  readonly brushStrokes: number;
  readonly brushCombo: number;
  readonly glamourBannerText: string;
  readonly calvesBorn: number;
  readonly timeLeft: number;
  readonly hearts: number;
  readonly cowsAlive: number;
  readonly totalCows: number;
  readonly playerFeeds: number;
  readonly cows: readonly HudCowEntry[];
  readonly lineage: readonly LineageRecord[];
  readonly brushTarget: { readonly name: string; readonly friendship: number; readonly value: number } | null;
  readonly carrying: readonly FoodKind[];
  readonly tideRising: boolean;
  readonly tideLevel: number;
  readonly chapter: Chapter;
  readonly gateOpen: boolean;
  readonly objectivesMet: boolean;
  readonly warningText: string;
  readonly calloutText: string;
  readonly lookHint: string;
  readonly lineageOpen: boolean;
  readonly muted: boolean;
  readonly paused: boolean;
  readonly over: "" | "win" | "lose";
  readonly loseReason: LoseReason;
  readonly cowChases: number;
}

export interface HudHandlers {
  onRestart(): void;
  onToggleMute(): void;
  onToggleLineage(): void;
  onResetLineage(): void;
  onQuality(override: QualityOverride): void;
}

/** Accessible DOM HUD with live herd friendship/value strip and Family Tree overlay. Strictly `textContent`-only. */
export class Hud {
  private readonly topBar: HTMLDivElement;
  private readonly scoreEl: HTMLSpanElement;
  private readonly valueEl: HTMLSpanElement;
  private readonly clockEl: HTMLSpanElement;
  private readonly herdEl: HTMLSpanElement;
  private readonly heartsEl: HTMLSpanElement;
  private readonly carryEl: HTMLSpanElement;
  private readonly tideEl: HTMLSpanElement;
  private readonly lineageBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly qualityBtns = new Map<QualityOverride, HTMLButtonElement>();

  private readonly midRow: HTMLDivElement;
  private readonly objectives: HTMLDivElement;
  private readonly objTitle: HTMLParagraphElement;
  private readonly objLines: HTMLParagraphElement;
  private readonly herdPanel: HTMLDivElement;
  private readonly herdList: HTMLDivElement;

  private readonly warningEl: HTMLParagraphElement;
  private readonly glamourStampEl: HTMLParagraphElement;
  private readonly brushPromptEl: HTMLParagraphElement;
  private readonly calloutEl: HTMLParagraphElement;
  private readonly crosshair: HTMLDivElement;
  private readonly lookHintEl: HTMLParagraphElement;
  private readonly controlsEl: HTMLParagraphElement;

  private readonly lineageModal: HTMLDivElement;
  private readonly lineageSubtitle: HTMLParagraphElement;
  private readonly lineageTreeEl: HTMLDivElement;

  private readonly card: HTMLDivElement;
  private readonly cardTitle: HTMLHeadingElement;
  private readonly cardBody: HTMLParagraphElement;
  private readonly restartBtn: HTMLButtonElement;

  private lastHerdKey = "";
  private lastLineageKey = "";

  constructor(root: HTMLElement, handlers: HudHandlers) {
    this.topBar = div("hud-bar");
    this.scoreEl = chip("hud-chip score");
    this.valueEl = chip("hud-chip value");
    this.clockEl = chip("hud-chip clock");
    this.herdEl = chip("hud-chip herd");
    this.heartsEl = chip("hud-chip hearts");
    this.carryEl = chip("hud-chip carry");
    this.tideEl = chip("hud-chip tide");

    const actions = div("hud-actions");
    this.lineageBtn = btn("hud-btn lineage-btn", "Family Tree (L)", handlers.onToggleLineage);
    this.muteBtn = btn("hud-btn", "Sound: On (M)", handlers.onToggleMute);
    const qualityRow = div("hud-actions");
    qualityRow.setAttribute("aria-label", "Graphics quality");
    for (const id of QUALITY_OVERRIDES) {
      const button = btn("hud-btn", QUALITY_OVERRIDE_LABELS[id], () => handlers.onQuality(id));
      this.qualityBtns.set(id, button);
      qualityRow.append(button);
    }
    actions.append(this.lineageBtn, this.muteBtn, qualityRow);

    this.topBar.append(
      this.scoreEl,
      this.valueEl,
      this.clockEl,
      this.herdEl,
      this.heartsEl,
      this.carryEl,
      this.tideEl,
      actions,
    );

    this.midRow = div("hud-mid");
    this.objectives = div("hud-objectives");
    this.objTitle = para("hud-obj-title");
    this.objLines = para("hud-obj-lines");
    this.objectives.append(this.objTitle, this.objLines);

    this.herdPanel = div("hud-herd-panel");
    const herdHeading = para("hud-herd-heading");
    herdHeading.textContent = "Herd · Friendship & Value";
    this.herdList = div("hud-herd-list");
    this.herdPanel.append(herdHeading, this.herdList);

    this.midRow.append(this.objectives, this.herdPanel);

    this.warningEl = para("hud-warning");
    this.warningEl.hidden = true;

    this.glamourStampEl = para("hud-glamour-stamp");
    this.glamourStampEl.hidden = true;

    this.crosshair = div("hud-crosshair");
    this.crosshair.setAttribute("aria-hidden", "true");

    this.brushPromptEl = para("hud-brush-prompt");
    this.brushPromptEl.hidden = true;

    this.calloutEl = para("hud-callout");
    this.calloutEl.hidden = true;

    this.lookHintEl = para("hud-look-hint");
    this.lookHintEl.textContent = "Click to look · WASD move";

    this.controlsEl = para("hud-controls");
    this.controlsEl.textContent =
      "Look: Mouse · Move: WASD · Brush Cow: F / Click · Toss Feed: E · Dash: Space · Family Tree: L · Pause: P · Mute: M · Restart: R";

    // Visible Family Tree overlay (toggled with L or HUD button).
    this.lineageModal = div("lineage-modal");
    this.lineageModal.hidden = true;
    const modalHead = div("lineage-head");
    const modalTitle = document.createElement("h2");
    modalTitle.textContent = "Herd Family Tree";
    this.lineageSubtitle = para("lineage-sub");
    const closeLineageBtn = btn("hud-btn", "Close (L)", handlers.onToggleLineage);
    modalHead.append(modalTitle, closeLineageBtn);

    this.lineageTreeEl = div("lineage-tree");
    const modalFoot = div("lineage-foot");
    const lineageHint = para("lineage-hint");
    lineageHint.textContent =
      "Brush cows (F / Click) to boost Friendship & Coat Gloss. Two friendly, well-fed cows welcome a Gen N+1 calf that inherits traits, sheen, and higher Fair Value across rounds.";
    const resetBloodlineBtn = btn("hud-btn danger-btn", "Reset Bloodline", handlers.onResetLineage);
    modalFoot.append(lineageHint, resetBloodlineBtn);
    this.lineageModal.append(modalHead, this.lineageSubtitle, this.lineageTreeEl, modalFoot);

    this.card = div("card");
    this.card.hidden = true;
    this.cardTitle = document.createElement("h2");
    this.cardBody = para("card-body");
    this.restartBtn = btn("card-btn", "Play Again (R)", handlers.onRestart);
    this.card.append(this.cardTitle, this.cardBody, this.restartBtn);

    root.replaceChildren(
      this.topBar,
      this.midRow,
      this.warningEl,
      this.glamourStampEl,
      this.crosshair,
      this.brushPromptEl,
      this.calloutEl,
      this.lookHintEl,
      this.controlsEl,
      this.lineageModal,
      this.card,
    );
  }

  setQuality(override: QualityOverride, resolved: QualityPresetId): void {
    for (const [id, button] of this.qualityBtns) {
      const on = id === override;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
      button.title = id === "auto" ? `Auto · ${QUALITY_OVERRIDE_LABELS[resolved]}` : QUALITY_OVERRIDE_LABELS[id];
    }
  }

  update(s: HudSnapshot): void {
    this.scoreEl.textContent = `Score ${s.score} · Rivals ${s.rivalScore}`;
    this.valueEl.textContent = `Herd Value $${s.herdValue}`;
    const onBeach = s.chapter === "beach_play" || s.chapter === "gate_open";
    this.clockEl.textContent = onBeach ? `Tide ${Math.ceil(s.timeLeft)}s` : CHAPTERS[s.chapter].title;
    this.herdEl.textContent = `Herd ${s.cowsAlive}/${s.totalCows}`;
    this.heartsEl.textContent = `Hearts ${s.hearts}/${RULES.playerMaxHearts}`;
    const carryingLabel = s.carrying.length === 0 ? "Empty" : s.carrying.map((k) => FOODS[k].name).join(" + ");
    this.carryEl.textContent = `Carry: ${carryingLabel}`;
    this.tideEl.textContent =
      s.chapter === "farm_feed" || s.chapter === "gull_raid" || s.chapter === "coast_path"
        ? "Farm & Trail"
        : s.tideRising
          ? s.tideLevel > 0.6
            ? "Tide: Surging"
            : "Tide: Rising"
          : "Tide: Receding";
    this.muteBtn.textContent = s.muted ? "Muted (M)" : "Sound (M)";
    this.lineageBtn.textContent = s.lineageOpen ? "Close Tree (L)" : `Family Tree (${s.lineage.length}) [L]`;

    this.objTitle.textContent = s.gateOpen ? "Gate Open — Lead Herd North" : "Seaside Fair Contest";
    this.objLines.textContent = formatObjectives(s);
    this.objectives.hidden = s.chapter === "ending" || Boolean(s.over);
    this.herdPanel.hidden = s.lineageOpen || Boolean(s.over);

    this.syncHerdStrip(s.cows);

    this.warningEl.hidden = s.warningText.length === 0 || s.lineageOpen;
    this.warningEl.textContent = s.warningText;

    const showStamp = s.glamourBannerText.length > 0 && !s.lineageOpen && !s.over;
    this.glamourStampEl.hidden = !showStamp;
    if (showStamp && this.glamourStampEl.textContent !== s.glamourBannerText) {
      this.glamourStampEl.textContent = s.glamourBannerText;
      this.glamourStampEl.classList.remove("pop");
      void this.glamourStampEl.offsetWidth;
      this.glamourStampEl.classList.add("pop");
    }

    const showBrush = Boolean(s.brushTarget) && !s.over && !s.paused && !s.lineageOpen;
    this.brushPromptEl.hidden = !showBrush;
    if (showBrush && s.brushTarget) {
      this.brushPromptEl.textContent = `Brush ${s.brushTarget.name} (F / Click) · Friend ${Math.round(s.brushTarget.friendship)}% · $${s.brushTarget.value}`;
    }

    this.calloutEl.hidden = s.calloutText.length === 0 || s.lineageOpen;
    this.calloutEl.textContent = s.calloutText;

    this.lookHintEl.hidden = s.lookHint.length === 0 || Boolean(s.over) || s.paused || s.lineageOpen;
    this.lookHintEl.textContent = s.lookHint;

    this.crosshair.hidden = Boolean(s.over) || s.paused || s.lineageOpen;

    this.lineageModal.hidden = !s.lineageOpen;
    if (s.lineageOpen) {
      this.syncLineageModal(s);
    }

    if (s.over && !s.lineageOpen) {
      this.card.hidden = false;
      this.cardTitle.textContent = s.over === "win" ? "Golden Bell Champion!" : "Round Over";
      this.cardBody.textContent = formatEndSummary(s);
      this.restartBtn.textContent = "Play Again (R)";
    } else if (s.paused && !s.lineageOpen) {
      this.card.hidden = false;
      this.cardTitle.textContent = "Paused";
      this.cardBody.textContent = "Press P or Esc to resume, L to inspect your Family Tree, or R to restart.";
      this.restartBtn.textContent = "Restart (R)";
    } else {
      this.card.hidden = true;
    }
  }

  private syncHerdStrip(cows: readonly HudCowEntry[]): void {
    const key = cows
      .map(
        (c) =>
          `${c.id}:${Math.round(c.hunger)}:${Math.round(c.friendship)}:${Math.round(c.gloss * 100)}:${c.value}:${c.departed ? 1 : 0}`,
      )
      .join("|");
    if (key === this.lastHerdKey) return;
    this.lastHerdKey = key;

    const nodes: HTMLElement[] = [];
    for (const c of cows) {
      const tierClass =
        c.gloss >= RULES.crownGlossThreshold
          ? " crowned"
          : c.gloss >= RULES.shadesGlossThreshold
            ? " shaded"
            : "";
      const row = div(c.departed ? "herd-row departed" : `herd-row${tierClass}`);

      const head = div("herd-row-head");
      const dot = document.createElement("span");
      dot.className = "coat-dot";
      dot.style.background = `linear-gradient(135deg, ${hexCss(c.coatColor)} 50%, ${hexCss(c.patchColor)} 50%)`;

      const name = document.createElement("span");
      name.className = "herd-name";
      const tierSuffix =
        c.gloss >= RULES.crownGlossThreshold
          ? " ★"
          : c.gloss >= RULES.shadesGlossThreshold
            ? " · SHADES"
            : "";
      name.textContent = `${c.name} · G${c.generation}${tierSuffix}`;

      const val = document.createElement("span");
      val.className = "herd-val";
      val.textContent = `$${c.value}`;
      head.append(dot, name, val);

      const meta = div("herd-meta");
      const friend = document.createElement("span");
      friend.textContent = `Friend ${Math.round(c.friendship)}%`;
      const gloss = document.createElement("span");
      gloss.textContent = `Gloss ${Math.round(c.gloss * 100)}%`;
      meta.append(friend, gloss);

      const barTrack = div("herd-bar-track");
      const barFill = div("herd-bar-fill");
      barFill.style.width = `${Math.max(4, Math.min(100, Math.round(c.gloss * 100)))}%`;
      barTrack.append(barFill);

      row.append(head, meta, barTrack);
      nodes.push(row);
    }
    this.herdList.replaceChildren(...nodes);
  }

  private syncLineageModal(s: HudSnapshot): void {
    const key = s.lineage
      .map((r) => `${r.id}:${r.generation}:${Math.round(r.friendship)}:${Math.round(r.gloss * 100)}:${r.value}`)
      .join("|");
    if (key === this.lastLineageKey) return;
    this.lastLineageKey = key;

    const maxGen = s.lineage.reduce((m, r) => Math.max(m, r.generation), 1);
    this.lineageSubtitle.textContent = `${s.lineage.length} cows recorded · ${maxGen} generation${maxGen === 1 ? "" : "s"} · Active Herd Value $${s.herdValue} (Best $${s.bestHerdValue})`;

    const byName = new Map(s.lineage.map((r) => [r.id, r.name]));
    const gens = new Map<number, LineageRecord[]>();
    for (const r of s.lineage) {
      const list = gens.get(r.generation) ?? [];
      list.push(r);
      gens.set(r.generation, list);
    }

    const columns: HTMLElement[] = [];
    for (const gen of [...gens.keys()].sort((a, b) => a - b)) {
      const col = div("lineage-gen");
      const heading = para("lineage-gen-title");
      heading.textContent = gen === 1 ? "Gen 1 · Founders" : `Gen ${gen} · Pedigree Descendants`;
      const cards = div("lineage-cards");

      for (const r of gens.get(gen)!) {
        const card = div("lineage-card");
        const top = div("lineage-card-top");
        const swatch = document.createElement("span");
        swatch.className = "coat-dot lg";
        swatch.style.background = `linear-gradient(135deg, ${hexCss(r.coatColor)} 50%, ${hexCss(r.patchColor)} 50%)`;

        const titleWrap = div("lineage-card-title");
        const nm = document.createElement("strong");
        nm.textContent = r.name;
        const tr = document.createElement("span");
        tr.className = "lineage-trait";
        tr.textContent = LINEAGE_TRAITS[r.trait].label;
        tr.style.color = LINEAGE_TRAITS[r.trait].badgeColor;
        titleWrap.append(nm, tr);

        const price = document.createElement("span");
        price.className = "lineage-price";
        price.textContent = `$${r.value}`;
        top.append(swatch, titleWrap, price);

        const stats = para("lineage-stats");
        stats.textContent = `Friendship ${Math.round(r.friendship)}% · Coat Gloss ${Math.round(r.gloss * 100)}%`;

        const parents = para("lineage-parents");
        if (!r.parentIds) {
          parents.textContent = "Original farmyard founder";
        } else {
          const pNames = r.parentIds.map((pid) => byName.get(pid) ?? pid).join(" × ");
          parents.textContent = `Parents: ${pNames}`;
        }

        card.append(top, stats, parents);
        cards.append(card);
      }
      col.append(heading, cards);
      columns.push(col);
    }
    this.lineageTreeEl.replaceChildren(...columns);
  }
}

function formatObjectives(s: HudSnapshot): string {
  if (s.chapter === "farm_feed" || s.chapter === "gull_raid" || s.chapter === "coast_path" || s.chapter === "beach_arrive") {
    return CHAPTERS[s.chapter].prompt;
  }
  if (s.gateOpen) {
    return "Walk your herd to the marked north exit gate before high tide. The farm truck is waiting!";
  }
  const cowBits = s.cows
    .filter((c) => !c.isCalf)
    .map((c) => `${c.name} ${c.playerFeeds}/${RULES.minFeedsPerCow}`)
    .join(" · ");
  const beatRivals = s.score > s.rivalScore ? "Ahead of rivals ✓" : `Rivals ${s.rivalScore}`;
  const feeds =
    s.playerFeeds >= RULES.minFeedsToWin ? `Feeds ${s.playerFeeds}/${RULES.minFeedsToWin} ✓` : `Feeds ${s.playerFeeds}/${RULES.minFeedsToWin}`;
  return `${feeds} · ${cowBits} · ${beatRivals} · Brush cows (F) for glossy coats & calves`;
}

function formatEndSummary(s: HudSnapshot): string {
  if (s.over === "win") {
    const calfWord = s.calvesBorn === 1 ? "calf" : "calves";
    const verdict = fairJudgeVerdict(s.herdValue, s.calvesBorn, s.brushStrokes);
    return `${verdict} Score ${s.score} (Rivals ${s.rivalScore}) · Herd Value $${s.herdValue} · ${s.brushStrokes} brush strokes · ${s.calvesBorn} new ${calfWord}. Press L for Family Tree or R to continue your bloodline.`;
  }
  if (s.loseReason === "shotgun-knockout") {
    return `Competing farmers knocked you out! Score ${s.score} · Herd Value $${s.herdValue}. Step out of the amber ground cone or dash with Space. Press R to retry.`;
  }
  if (s.loseReason === "cows-wandered") {
    return `Too many hungry cows wandered off! Score ${s.score} · Herd Value $${s.herdValue}. Keep the herd fed with seaweed, hay, and grass. Press R to retry.`;
  }
  if (s.loseReason === "tide-deadline") {
    return `High tide arrived before the herd reached the gate! Score ${s.score} · Herd Value $${s.herdValue}. Press R to retry.`;
  }
  return `Contest finished with ${s.playerFeeds}/${RULES.minFeedsToWin} feeds. Score ${s.score} · Herd Value $${s.herdValue}. Press R to retry.`;
}

function hexCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, "0")}`;
}

function div(className: string): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  return el;
}

function chip(className: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = className;
  return el;
}

function para(className: string): HTMLParagraphElement {
  const el = document.createElement("p");
  el.className = className;
  return el;
}

function btn(className: string, label: string, onClick: () => void): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = className;
  el.textContent = label;
  el.addEventListener("click", onClick);
  return el;
}

import { COWS, type CowKind } from "../content/cows.ts";
import { FOODS, type FoodKind } from "../content/foods.ts";
import { RULES } from "../content/rules.ts";
import { CHAPTERS, type Chapter } from "../content/story.ts";
import type { LoseReason } from "../game/events.ts";

export interface HudSnapshot {
  readonly score: number;
  readonly bestScore: number;
  readonly rivalScore: number;
  readonly timeLeft: number;
  readonly hearts: number;
  readonly cowsAlive: number;
  readonly totalCows: number;
  readonly playerFeeds: number;
  readonly feedsByCow: Readonly<Record<CowKind, number>>;
  readonly carrying: readonly FoodKind[];
  readonly tideRising: boolean;
  readonly tideLevel: number;
  readonly chapter: Chapter;
  readonly gateOpen: boolean;
  readonly objectivesMet: boolean;
  readonly warningText: string;
  readonly calloutText: string;
  readonly lookHint: string;
  readonly muted: boolean;
  readonly paused: boolean;
  readonly over: "" | "win" | "lose";
  readonly loseReason: LoseReason;
  readonly cowChases: number;
}

/** Accessible DOM HUD. All dynamic text reaches the page strictly through `textContent`. */
export class Hud {
  private readonly topBar: HTMLDivElement;
  private readonly scoreEl: HTMLSpanElement;
  private readonly clockEl: HTMLSpanElement;
  private readonly herdEl: HTMLSpanElement;
  private readonly heartsEl: HTMLSpanElement;
  private readonly feedsEl: HTMLSpanElement;
  private readonly carryEl: HTMLSpanElement;
  private readonly tideEl: HTMLSpanElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly objectives: HTMLDivElement;
  private readonly objTitle: HTMLParagraphElement;
  private readonly objLines: HTMLParagraphElement;
  private readonly warningEl: HTMLParagraphElement;
  private readonly calloutEl: HTMLParagraphElement;
  private readonly crosshair: HTMLDivElement;
  private readonly lookHintEl: HTMLParagraphElement;
  private readonly controlsEl: HTMLParagraphElement;
  private readonly card: HTMLDivElement;
  private readonly cardTitle: HTMLHeadingElement;
  private readonly cardBody: HTMLParagraphElement;
  private readonly restartBtn: HTMLButtonElement;

  constructor(root: HTMLElement, handlers: { onRestart(): void; onToggleMute(): void }) {
    this.topBar = div("hud-bar");
    this.scoreEl = chip("hud-chip score");
    this.clockEl = chip("hud-chip clock");
    this.herdEl = chip("hud-chip herd");
    this.heartsEl = chip("hud-chip hearts");
    this.feedsEl = chip("hud-chip feeds");
    this.carryEl = chip("hud-chip carry");
    this.tideEl = chip("hud-chip tide");
    this.muteBtn = document.createElement("button");
    this.muteBtn.type = "button";
    this.muteBtn.className = "hud-btn";
    this.muteBtn.textContent = "Sound: On (M)";
    this.muteBtn.addEventListener("click", handlers.onToggleMute);

    this.topBar.append(this.scoreEl, this.clockEl, this.herdEl, this.heartsEl, this.feedsEl, this.carryEl, this.tideEl, this.muteBtn);

    this.objectives = div("hud-objectives");
    this.objTitle = para("hud-obj-title");
    this.objLines = para("hud-obj-lines");
    this.objectives.append(this.objTitle, this.objLines);

    this.warningEl = para("hud-warning");
    this.warningEl.hidden = true;

    this.calloutEl = para("hud-callout");
    this.calloutEl.hidden = true;

    this.crosshair = div("hud-crosshair");
    this.crosshair.setAttribute("aria-hidden", "true");

    this.lookHintEl = para("hud-look-hint");
    this.lookHintEl.textContent = "Click to look · WASD move";

    this.controlsEl = para("hud-controls");
    this.controlsEl.textContent =
      "Look: Mouse (click to lock) · Move: WASD / Arrows · Dash: Space · Toss Feed: E · Pause: P · Mute: M · Restart: R";

    this.card = div("card");
    this.card.hidden = true;
    this.cardTitle = document.createElement("h2");
    this.cardBody = para("card-body");
    this.restartBtn = document.createElement("button");
    this.restartBtn.type = "button";
    this.restartBtn.className = "card-btn";
    this.restartBtn.textContent = "Play Again (R)";
    this.restartBtn.addEventListener("click", handlers.onRestart);
    this.card.append(this.cardTitle, this.cardBody, this.restartBtn);

    root.replaceChildren(
      this.topBar,
      this.objectives,
      this.warningEl,
      this.crosshair,
      this.calloutEl,
      this.lookHintEl,
      this.controlsEl,
      this.card,
    );
  }

  update(s: HudSnapshot): void {
    this.scoreEl.textContent = `Score ${s.score} (Best ${s.bestScore} · Rivals ${s.rivalScore})`;
    const onBeach = s.chapter === "beach_play" || s.chapter === "gate_open";
    this.clockEl.textContent = onBeach ? `Tide ${Math.ceil(s.timeLeft)}s` : CHAPTERS[s.chapter].title;
    this.herdEl.textContent = `Cows ${s.cowsAlive}/${s.totalCows}`;
    this.heartsEl.textContent = `Hearts ${s.hearts}/${RULES.playerMaxHearts}`;
    this.feedsEl.textContent = `Feeds ${s.playerFeeds}/${RULES.minFeedsToWin}`;
    const carryingLabel = s.carrying.length === 0 ? "Empty" : s.carrying.map((k) => FOODS[k].name).join(" + ");
    this.carryEl.textContent = `Carrying: ${carryingLabel}`;
    this.tideEl.textContent =
      s.chapter === "farm_feed" || s.chapter === "gull_raid" || s.chapter === "coast_path"
        ? "Intro"
        : s.tideRising
          ? s.tideLevel > 0.6
            ? "Tide: Surging In!"
            : "Tide: Rising"
          : "Tide: Receding (Seaweed)";
    this.muteBtn.textContent = s.muted ? "Sound: Muted (M)" : "Sound: On (M)";

    this.objTitle.textContent = s.gateOpen ? "Exit Open — Lead Cows to the Gate!" : "Seaside Fair Objectives";
    this.objLines.textContent = formatObjectives(s);
    this.objectives.hidden = s.chapter === "ending" || Boolean(s.over);

    this.warningEl.hidden = s.warningText.length === 0;
    this.warningEl.textContent = s.warningText;

    this.calloutEl.hidden = s.calloutText.length === 0;
    this.calloutEl.textContent = s.calloutText;

    this.lookHintEl.hidden = s.lookHint.length === 0 || Boolean(s.over) || s.paused;
    this.lookHintEl.textContent = s.lookHint;

    this.crosshair.hidden = Boolean(s.over) || s.paused;

    if (s.over) {
      this.card.hidden = false;
      this.cardTitle.textContent = s.over === "win" ? "Golden Bell!" : "Round Over";
      this.cardBody.textContent = formatEndSummary(s);
      this.restartBtn.textContent = "Play Again (R)";
    } else if (s.paused) {
      this.card.hidden = false;
      this.cardTitle.textContent = "Paused";
      this.cardBody.textContent = "Press P or Esc to resume, or R to start fresh from the farmyard.";
      this.restartBtn.textContent = "Restart (R)";
    } else {
      this.card.hidden = true;
    }
  }
}

function formatObjectives(s: HudSnapshot): string {
  if (s.chapter === "farm_feed" || s.chapter === "gull_raid" || s.chapter === "coast_path" || s.chapter === "beach_arrive") {
    return CHAPTERS[s.chapter].prompt;
  }
  if (s.gateOpen) {
    return "Walk your herd to the marked north gate before high tide. The farm truck is waiting!";
  }
  const cowBits = Object.entries(s.feedsByCow)
    .map(([kind, n]) => `${COWS[kind as CowKind].name} ${n}/${RULES.minFeedsPerCow}`)
    .join(" · ");
  const beatRivals = s.score > s.rivalScore ? "Beat rivals ✓" : `Beat rivals (${s.score} vs ${s.rivalScore})`;
  const feeds = s.playerFeeds >= RULES.minFeedsToWin ? `Feeds ${s.playerFeeds}/${RULES.minFeedsToWin} ✓` : `Feeds ${s.playerFeeds}/${RULES.minFeedsToWin}`;
  return `${feeds} · ${cowBits} · ${beatRivals}`;
}

function formatEndSummary(s: HudSnapshot): string {
  if (s.over === "win") {
    return `Your herd wins the Golden Bell at the Seaside Fair! You fed the cows ${s.playerFeeds} times, scored ${s.score} (Rivals: ${s.rivalScore}), and a cow chased off a sneaky seagull. Press R to play again from the farmyard.`;
  }
  if (s.loseReason === "shotgun-knockout") {
    return `Competing farmers knocked you out! Score: ${s.score}. Watch the ground warning cones and floating SHOTGUN markers — dash with Space. Press R to retry.`;
  }
  if (s.loseReason === "cows-wandered") {
    return `Too many hungry cows wandered off! Score: ${s.score}. Keep all 3 cows fed with seaweed, hay, and grass. Press R to retry.`;
  }
  if (s.loseReason === "tide-deadline") {
    return `High tide arrived before you left the beach! Score: ${s.score}. Meet the feed goals, then lead cows to the marked gate. Press R to retry.`;
  }
  return `You didn't finish the Golden Bell contest (feeds ${s.playerFeeds}/${RULES.minFeedsToWin}). Score: ${s.score}. Press R to retry.`;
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

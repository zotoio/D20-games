import { FOODS, type FoodKind } from "../content/foods.ts";
import { RULES } from "../content/rules.ts";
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
  readonly carrying: readonly FoodKind[];
  readonly tideRising: boolean;
  readonly tideLevel: number;
  readonly warningText: string;
  readonly calloutText: string;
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
  private readonly warningEl: HTMLParagraphElement;
  private readonly calloutEl: HTMLParagraphElement;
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

    this.warningEl = para("hud-warning");
    this.warningEl.hidden = true;

    this.calloutEl = para("hud-callout");
    this.calloutEl.hidden = true;

    this.controlsEl = para("hud-controls");
    this.controlsEl.textContent = "Move: WASD / Arrows · Dash: Space · Toss Feed: E · Pause: P · Mute: M · Restart: R";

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

    root.replaceChildren(this.topBar, this.warningEl, this.calloutEl, this.controlsEl, this.card);
  }

  update(s: HudSnapshot): void {
    this.scoreEl.textContent = `Score ${s.score} (Best ${s.bestScore} · Rivals ${s.rivalScore})`;
    this.clockEl.textContent = `Shift ${Math.ceil(s.timeLeft)}s`;
    this.herdEl.textContent = `Cows ${s.cowsAlive}/${s.totalCows}`;
    this.heartsEl.textContent = `Hearts ${s.hearts}/${RULES.playerMaxHearts}`;
    this.feedsEl.textContent = `Feeds ${s.playerFeeds}/${RULES.minFeedsToWin}`;
    const carryingLabel = s.carrying.length === 0 ? "Empty" : s.carrying.map((k) => FOODS[k].name).join(" + ");
    this.carryEl.textContent = `Carrying: ${carryingLabel}`;
    this.tideEl.textContent = s.tideRising
      ? s.tideLevel > 0.6
        ? "Tide: Surging In!"
        : "Tide: Rising"
      : "Tide: Receding (Seaweed)";
    this.muteBtn.textContent = s.muted ? "Sound: Muted (M)" : "Sound: On (M)";

    this.warningEl.hidden = s.warningText.length === 0;
    this.warningEl.textContent = s.warningText;

    this.calloutEl.hidden = s.calloutText.length === 0;
    this.calloutEl.textContent = s.calloutText;

    if (s.over) {
      this.card.hidden = false;
      this.cardTitle.textContent = s.over === "win" ? "Beach Shift Complete!" : "Round Over";
      this.cardBody.textContent = formatEndSummary(s);
      this.restartBtn.textContent = "Play Again (R)";
    } else if (s.paused) {
      this.card.hidden = false;
      this.cardTitle.textContent = "Paused";
      this.cardBody.textContent = "Press P or Esc to resume, or R to start a fresh beach.";
      this.restartBtn.textContent = "Restart Round (R)";
    } else {
      this.card.hidden = true;
    }
  }
}

function formatEndSummary(s: HudSnapshot): string {
  if (s.over === "win") {
    return `You kept ${s.cowsAlive}/${s.totalCows} cows happy, fed them ${s.playerFeeds} times, saw ${s.cowChases} gull chases, and scored ${s.score} (Rivals: ${s.rivalScore}). Press R for another round!`;
  }
  if (s.loseReason === "shotgun-knockout") {
    return `Competing farmers knocked you out of the beach shift! Score: ${s.score}. Watch the red aim cones and press Space to dash clear. Press R to retry.`;
  }
  if (s.loseReason === "cows-wandered") {
    return `Too many hungry cows wandered off the beach! Score: ${s.score}. Keep all 3 cows fed with seaweed, hay, and grass. Press R to retry.`;
  }
  return `The rival farmers out-fed your herd (${s.playerFeeds}/${RULES.minFeedsToWin} feeds). Score: ${s.score}. Press R to retry.`;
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

import { resolveGlyph } from "./device.ts";
import type { GuidanceDirector } from "./director.ts";
import { createPictogram } from "./pictogram.ts";

export interface GuidanceCoachOptions {
  readonly container?: HTMLElement;
  /** Optional custom mascot/signpost node rendered beside the pictogram. */
  readonly createMascot?: (mechanicId: string) => HTMLElement | SVGElement | null;
}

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

/**
 * Lightweight, non-blocking SHOW-HOW signpost UI driven by `GuidanceDirector`.
 * Advances on real player action, reacts to input device changes, highlights HUD
 * targets with a soft pulse, and never intercepts canvas clicks outside its own Skip chip.
 */
export class GuidanceCoachView<Ctx = unknown> {
  readonly root: HTMLDivElement;
  private readonly director: GuidanceDirector<Ctx>;
  private readonly createMascot: GuidanceCoachOptions["createMascot"];
  private readonly coachCard: HTMLElement;
  private readonly offerCard: HTMLDivElement;
  private readonly unsubDirector: () => void;
  private readonly unsubDevice: () => void;
  private highlightedEls: Element[] = [];
  private lastRenderKey = "";
  private visible = true;

  constructor(director: GuidanceDirector<Ctx>, options: GuidanceCoachOptions = {}) {
    this.director = director;
    this.createMascot = options.createMascot;

    this.root = el("div", "gd-coach-layer");
    this.root.setAttribute("aria-live", "polite");

    this.coachCard = el("section", "gd-coach-card");
    this.coachCard.hidden = true;
    this.coachCard.setAttribute("aria-label", "Active gameplay guidance");

    this.offerCard = el("div", "gd-offer-card");
    this.offerCard.hidden = true;
    this.offerCard.setAttribute("role", "status");

    this.root.append(this.coachCard, this.offerCard);
    (options.container ?? document.body).appendChild(this.root);

    this.unsubDirector = this.director.subscribe(() => this.sync());
    this.unsubDevice = this.director.deviceDetector.subscribe(() => this.sync());
    this.sync();
  }

  /** Hides or shows the signpost (e.g. hide during title screen / game over / modal open). */
  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.root.hidden = !visible;
    if (!visible) this.clearHighlights();
    else this.sync(true);
  }

  sync(force = false): void {
    const active = this.visible ? this.director.getActiveGuide() : null;
    const offer = this.visible && !active ? this.director.getStruggleOffer() : null;
    const scale = this.director.textScale;
    this.root.dataset.gdScale = scale;

    const key = `${this.visible}|${scale}|${this.director.device}|${active ? `${active.mechanic.id}:${active.stepIndex}:${active.isReplay}` : "none"}|${offer ? `${offer.mechanic.id}:${offer.reason}` : "none"}`;
    if (!force && key === this.lastRenderKey) return;
    this.lastRenderKey = key;

    this.clearHighlights();

    if (active) {
      this.offerCard.hidden = true;
      this.coachCard.hidden = false;
      this.coachCard.textContent = "";

      const media = el("div", "gd-coach-media");
      const mascot = this.createMascot?.(active.mechanic.id);
      if (mascot) media.append(mascot);
      media.append(createPictogram(active.mechanic.pictogram ?? "star", false));

      const body = el("div", "gd-coach-body");
      const head = el("div", "gd-coach-head");
      head.append(
        el("span", "gd-verb-badge", active.mechanic.verb),
        el("strong", "gd-coach-title", active.mechanic.title),
      );
      body.append(head);

      const stepRow = el("div", "gd-coach-step");
      const glyph = resolveGlyph(active.step.glyph, this.director.device);
      if (glyph) stepRow.append(el("kbd", "gd-glyph", glyph));
      stepRow.append(el("span", "gd-step-line", active.step.line));
      body.append(stepRow);

      const foot = el("div", "gd-coach-foot");
      const pips = el("div", "gd-step-pips");
      pips.setAttribute("aria-label", `Step ${active.stepIndex + 1} of ${active.mechanic.steps.length}`);
      for (let i = 0; i < active.mechanic.steps.length; i++) {
        const pip = el("span", i < active.stepIndex ? "gd-pip done" : i === active.stepIndex ? "gd-pip now" : "gd-pip");
        pips.append(pip);
      }
      foot.append(pips);

      const skipBtn = el("button", "gd-skip-btn", "Skip");
      skipBtn.type = "button";
      skipBtn.setAttribute("aria-label", `Skip ${active.mechanic.title} tutorial`);
      skipBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.director.skip();
      });
      foot.append(skipBtn);
      body.append(foot);

      this.coachCard.append(media, body);

      if (active.step.highlight?.kind === "hud" && active.step.highlight.target) {
        this.applyHudHighlight(active.step.highlight.target);
      }
      return;
    }

    this.coachCard.hidden = true;

    if (offer) {
      this.offerCard.hidden = false;
      this.offerCard.textContent = "";
      this.offerCard.append(
        el("span", "gd-offer-text", `Need a quick look at ${offer.mechanic.title}?`),
      );
      const showBtn = el("button", "gd-offer-btn", "Show me");
      showBtn.type = "button";
      showBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.director.acceptStruggleOffer();
      });
      const dismissBtn = el("button", "gd-offer-dismiss", "No thanks");
      dismissBtn.type = "button";
      dismissBtn.setAttribute("aria-label", "Dismiss hint offer");
      dismissBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.director.dismissStruggleOffer();
      });
      this.offerCard.append(showBtn, dismissBtn);
      return;
    }

    this.offerCard.hidden = true;
  }

  private applyHudHighlight(selector: string): void {
    try {
      const matches = document.querySelectorAll(selector);
      for (const node of matches) {
        node.classList.add("gd-highlight-pulse");
        this.highlightedEls.push(node);
      }
    } catch {
      // Ignore malformed selectors gracefully.
    }
  }

  private clearHighlights(): void {
    for (const node of this.highlightedEls) {
      node.classList.remove("gd-highlight-pulse");
    }
    this.highlightedEls = [];
  }

  dispose(): void {
    this.clearHighlights();
    this.unsubDirector();
    this.unsubDevice();
    this.root.remove();
  }
}

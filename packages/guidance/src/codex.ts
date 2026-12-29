import { deviceLabel } from "./device.ts";
import type { GuidanceDirector } from "./director.ts";
import { createHelpIcon, createPictogram } from "./pictogram.ts";
import { DEFAULT_TEXT_SCALES, type CodexEntry } from "./types.ts";

export interface HelpCodexOptions {
  readonly title?: string;
  readonly subtitle?: string;
  readonly container?: HTMLElement;
  /** Called whenever the Codex opens (`true`) or closes (`false`) so the game pauses/resumes. */
  readonly onOpenChange?: (open: boolean) => void;
  /** Called after the user clicks "Replay tutorial" on an unlocked mechanic. */
  readonly onReplay?: (mechanicId: string) => void;
  /** Extra predicate returning false to suppress launcher hotkey (e.g. while typing in an input). */
  readonly canToggleFromKey?: () => boolean;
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

export function isCodexToggleKey(
  ev: Pick<KeyboardEvent, "code" | "key" | "metaKey" | "ctrlKey" | "altKey"> & { shiftKey?: boolean },
): boolean {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return false;
  return ev.code === "KeyH" || ev.code === "F1" || ev.key === "?" || (Boolean(ev.shiftKey) && ev.code === "Slash");
}

/**
 * Always-available Help Codex overlay + integrated >=44px launcher button.
 * Dismissal contract (desktop & mobile safe):
 *   - Tap/click outside the card (on backdrop)
 *   - Close `X` button (>=44px touch target)
 *   - `Escape`
 *   - Same toggle key (`H`, `?`, `F1`) or Gamepad `Select`
 * Never leaves an invisible input-blocking layer once closed.
 */
export class HelpCodex<Ctx = unknown> {
  readonly launcher: HTMLButtonElement;
  readonly overlay: HTMLDivElement;
  readonly dialog: HTMLDivElement;
  private readonly director: GuidanceDirector<Ctx>;
  private readonly title: string;
  private readonly subtitle: string;
  private readonly onOpenChange: HelpCodexOptions["onOpenChange"];
  private readonly onReplay: HelpCodexOptions["onReplay"];
  private readonly canToggleFromKey: HelpCodexOptions["canToggleFromKey"];
  private readonly listEl: HTMLDivElement;
  private readonly deviceChip: HTMLSpanElement;
  private readonly countEl: HTMLSpanElement;
  private readonly scaleBtns: HTMLButtonElement[] = [];
  private readonly abort = new AbortController();
  private readonly unsubDirector: () => void;
  private readonly unsubDevice: () => void;
  private opened = false;
  private previousFocus: HTMLElement | null = null;
  private launcherVisible = true;

  constructor(director: GuidanceDirector<Ctx>, options: HelpCodexOptions = {}) {
    this.director = director;
    this.title = options.title ?? "Field Guide & Controls";
    this.subtitle = options.subtitle ?? "Unlocked mechanics replay anytime · Locked mechanics reveal as you play";
    this.onOpenChange = options.onOpenChange;
    this.onReplay = options.onReplay;
    this.canToggleFromKey = options.canToggleFromKey;

    const host = options.container ?? document.body;

    // Always-available >=44px launcher icon button
    this.launcher = el("button", "gd-help-launcher");
    this.launcher.type = "button";
    this.launcher.setAttribute("aria-label", "Open help codex (H, ?, or F1)");
    this.launcher.setAttribute("aria-expanded", "false");
    this.launcher.setAttribute("aria-haspopup", "dialog");
    this.launcher.title = "Help [H / ? / F1]";
    this.launcher.append(createHelpIcon());

    // Reliable backdrop + dialog (hidden => display: none !important; never intercepts input)
    this.overlay = el("div", "gd-codex-overlay");
    this.overlay.hidden = true;
    this.overlay.setAttribute("aria-hidden", "true");

    this.dialog = el("div", "gd-codex-dialog");
    this.dialog.setAttribute("role", "dialog");
    this.dialog.setAttribute("aria-modal", "true");
    const headingId = `gd-codex-title-${director.gameId.replace(/[^a-z0-9_-]/gi, "-")}`;
    this.dialog.setAttribute("aria-labelledby", headingId);

    const header = el("header", "gd-codex-header");
    const titleWrap = el("div", "gd-codex-title-wrap");
    const heading = el("h2", "gd-codex-title", this.title);
    heading.id = headingId;
    titleWrap.append(heading, el("p", "gd-codex-sub", this.subtitle));

    const closeBtn = el("button", "gd-codex-close", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close help codex");
    header.append(titleWrap, closeBtn);

    const toolbar = el("div", "gd-codex-toolbar");
    this.deviceChip = el("span", "gd-device-chip");
    this.countEl = el("span", "gd-codex-count");

    const scaleGroup = el("div", "gd-scale-group");
    scaleGroup.setAttribute("role", "group");
    scaleGroup.setAttribute("aria-label", "Text size");
    for (const opt of DEFAULT_TEXT_SCALES) {
      const btn = el("button", "gd-scale-btn", opt.label);
      btn.type = "button";
      btn.dataset.scale = opt.id;
      btn.setAttribute("aria-label", `Text size ${opt.label}`);
      btn.addEventListener("click", () => {
        this.director.setTextScale(opt.id);
        this.render();
      });
      scaleGroup.append(btn);
      this.scaleBtns.push(btn);
    }

    toolbar.append(this.deviceChip, this.countEl, scaleGroup);

    this.listEl = el("div", "gd-codex-list");
    this.listEl.setAttribute("role", "list");

    this.dialog.append(header, toolbar, this.listEl);
    this.overlay.append(this.dialog);

    host.append(this.launcher, this.overlay);

    const sig = { signal: this.abort.signal };
    this.launcher.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggle();
    }, sig);

    closeBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }, sig);

    // Tap/click outside dialog card closes reliably on both desktop and mobile touch
    this.overlay.addEventListener("click", (e) => {
      if (e.target === this.overlay) {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
    }, sig);

    window.addEventListener(
      "keydown",
      (e) => {
        const target = e.target as HTMLElement | null;
        if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;

        if (this.opened) {
          if (e.code === "Escape" || isCodexToggleKey(e)) {
            e.preventDefault();
            e.stopPropagation();
            this.close();
            return;
          }
          if (e.code === "Tab") {
            this.trapFocus(e);
          }
          return;
        }

        if (isCodexToggleKey(e)) {
          if (this.canToggleFromKey && !this.canToggleFromKey()) return;
          e.preventDefault();
          e.stopPropagation();
          this.open();
        }
      },
      { capture: true, signal: this.abort.signal },
    );

    this.unsubDirector = this.director.subscribe(() => {
      if (this.opened) this.render();
    });
    this.unsubDevice = this.director.deviceDetector.subscribe(() => {
      if (this.opened) this.render();
    });

    this.director.deviceDetector.attach();
    this.render();
  }

  get isOpen(): boolean {
    return this.opened;
  }

  setLauncherVisible(visible: boolean): void {
    this.launcherVisible = visible;
    this.launcher.hidden = !visible;
  }

  /** Call inside the game loop to support Gamepad Select/Back toggling. */
  pollGamepad(): void {
    if (this.director.deviceDetector.pollGamepadSelect()) {
      this.toggle();
    }
  }

  toggle(): boolean {
    if (this.opened) this.close();
    else this.open();
    return this.opened;
  }

  open(): void {
    if (this.opened) return;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.opened = true;
    this.overlay.hidden = false;
    this.overlay.setAttribute("aria-hidden", "false");
    this.launcher.setAttribute("aria-expanded", "true");
    this.render();
    this.onOpenChange?.(true);

    const closeBtn = this.dialog.querySelector<HTMLButtonElement>(".gd-codex-close");
    closeBtn?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.overlay.hidden = true;
    this.overlay.setAttribute("aria-hidden", "true");
    this.launcher.setAttribute("aria-expanded", "false");
    this.onOpenChange?.(false);

    if (this.previousFocus?.isConnected && !this.previousFocus.hidden) {
      this.previousFocus.focus({ preventScroll: true });
    } else if (this.launcherVisible && !this.launcher.hidden) {
      this.launcher.focus({ preventScroll: true });
    }
    this.previousFocus = null;
  }

  render(): void {
    const scale = this.director.textScale;
    this.overlay.dataset.gdScale = scale;
    this.deviceChip.textContent = `Input: ${deviceLabel(this.director.device)}`;

    for (const btn of this.scaleBtns) {
      const active = btn.dataset.scale === scale;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }

    const entries = this.director.getCodexEntries();
    const unlockedCount = entries.filter((e) => e.progress.unlocked).length;
    this.countEl.textContent = `${unlockedCount}/${entries.length} discovered`;

    this.listEl.textContent = "";
    for (const entry of entries) {
      this.listEl.append(this.buildEntryCard(entry));
    }
  }

  private buildEntryCard(entry: CodexEntry<Ctx>): HTMLElement {
    const { mechanic, status, progress, controlsLabel } = entry;
    const locked = !progress.unlocked;

    const card = el("article", `gd-entry-card ${locked ? "is-locked" : `is-${status}`}`);
    card.setAttribute("role", "listitem");

    const media = el("div", "gd-entry-media");
    media.append(createPictogram(mechanic.pictogram ?? "star", locked));

    const body = el("div", "gd-entry-body");
    const top = el("div", "gd-entry-top");

    if (locked) {
      top.append(
        el("h3", "gd-entry-title gd-silhouette-text", "Undiscovered Mechanic"),
        el("span", "gd-status-badge locked", "LOCKED"),
      );
      body.append(top);
      body.append(
        el(
          "p",
          "gd-entry-summary",
          mechanic.lockedHint ?? mechanic.stageTag ?? "Keep exploring to unlock this mechanic.",
        ),
      );
      card.setAttribute("aria-label", `Locked mechanic${mechanic.stageTag ? ` (${mechanic.stageTag})` : ""}`);
    } else {
      top.append(
        el("h3", "gd-entry-title", mechanic.title),
        el(
          "span",
          `gd-status-badge ${status}`,
          status === "mastered" ? "MASTERED" : status === "active" ? "GUIDE ON" : mechanic.verb,
        ),
      );
      body.append(top);

      if (mechanic.stageTag) {
        body.append(el("span", "gd-stage-tag", mechanic.stageTag));
      }

      if (controlsLabel) {
        const ctrl = el("div", "gd-entry-controls");
        ctrl.append(el("kbd", "gd-glyph", controlsLabel));
        body.append(ctrl);
      }

      body.append(el("p", "gd-entry-summary", mechanic.summary ?? mechanic.steps[0]?.line ?? ""));

      const replayBtn = el("button", "gd-replay-btn", "Replay tutorial");
      replayBtn.type = "button";
      replayBtn.setAttribute("aria-label", `Replay ${mechanic.title} tutorial`);
      replayBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.close();
        this.director.replay(mechanic.id);
        this.onReplay?.(mechanic.id);
      });
      body.append(replayBtn);
    }

    card.append(media, body);
    return card;
  }

  private trapFocus(e: KeyboardEvent): void {
    const focusables = [...this.dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    )].filter((n) => n.offsetParent !== null);
    if (focusables.length === 0) return;
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  dispose(): void {
    if (this.opened) {
      this.opened = false;
      this.onOpenChange?.(false);
    }
    this.abort.abort();
    this.unsubDirector();
    this.unsubDevice();
    this.launcher.remove();
    this.overlay.remove();
  }
}

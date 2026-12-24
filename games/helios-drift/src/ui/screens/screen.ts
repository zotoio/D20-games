import type { SettingId, Settings } from "../../content/settings.ts";
import type { ScreenId } from "../../game/events.ts";
import type { Game } from "../../game/game.ts";
import { el, type Child } from "../dom.ts";

export type PageId = ScreenId | "title" | "pause";

/** What a screen can ask of the page around it. */
export interface Host {
  readonly game: Game | null;
  readonly settings: Settings;
  /** When the career on this machine was last written, or null. */
  readonly saved: { when: number; ship: string; place: string; credits: number; day: number } | null;
  /** System number offered for a new career. */
  readonly suggested: number;
  resume(): void;
  open(id: PageId): void;
  play(name: string): void;
  change<K extends SettingId>(id: K, value: Settings[K]): void;
  carryOn(): void;
  begin(seed: number): void;
  save(): boolean;
  exportSave(): void;
  /** Resolves to a reason when the file was refused. */
  importSave(file: File): Promise<string | null>;
  quit(): void;
  /** Shows the opening film again. */
  watch(): void;
}

/** A page of controls over the game. It is drawn from the state again after anything that changes it. */
export abstract class Screen {
  readonly root: HTMLElement;
  protected readonly host: Host;
  /** The world stops while it is up. */
  readonly pauses: boolean = true;
  /** Escape and the close button leave it. */
  readonly closes: boolean = true;

  constructor(host: Host, label: string, kind = "") {
    this.host = host;
    this.root = el("section", { class: `screen ${kind}`, role: "dialog", "aria-modal": "true", "aria-label": label });
  }

  protected abstract body(): Child[];

  /** Every screen but the title and pause pages only opens over a running game. */
  protected get game(): Game {
    return this.host.game!;
  }

  draw(): void {
    const { root } = this;
    const active = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
    const scrolls = [...root.querySelectorAll("[data-scroll]")].map((e) => e.scrollTop);
    root.replaceChildren(...(this.body().filter((c) => c !== null && c !== false && c !== undefined) as (Node | string)[]));
    root.querySelectorAll("[data-scroll]").forEach((e, i) => {
      e.scrollTop = scrolls[i] ?? 0;
    });
    const again = active === undefined ? undefined : [...root.querySelectorAll<HTMLElement>("[data-key]")].find((e) => e.dataset.key === active);
    if (again && !(again as HTMLButtonElement).disabled) again.focus({ preventScroll: true });
    this.paint();
  }

  /** Canvases are drawn once they are on the page and have a size. */
  paint(): void {}

  /** Runs something that changes the state, then shows the result. */
  protected act(f: () => unknown): () => void {
    return () => {
      f();
      this.draw();
    };
  }

  protected head(title: string, ...right: Child[]): HTMLElement {
    return el("header", {}, el("h2", {}, title), el("div", { class: "right" }, ...right, this.closes && el("button", { type: "button", class: "close", "aria-label": "Close", "data-key": "close", on: { click: () => this.host.resume() } }, "Close", el("kbd", {}, "Esc"))));
  }

  dispose(): void {}
}

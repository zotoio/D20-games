import type { Action } from "../content/keys.ts";
import { SCREENS, SCREEN_FOR_KEY } from "../ui/screens/index.ts";
import type { Context, RunContext, View } from "../ui/screens/view.ts";
import { el } from "../ui/dom.ts";

/** What the router needs from the app. */
export interface ScreensHost {
  /** True while an island is loading. Nothing opens then. */
  readonly busy: boolean;
  context(): Context;
  /** Runs as a screen appears: lets go of the mouse and quiets the world. */
  covered(): void;
  resume(): void;
  back(): void;
  title(): void;
}

/** Which screen is open, where Back leads, and what keys do while one is up. */
export class Screens {
  readonly root = el("div", { class: "screens", hidden: true });
  /** Name of the open screen, or null while playing. */
  current: string | null = null;
  view: View | null = null;
  private stack: string[] = [];
  private readonly host: ScreensHost;

  constructor(host: ScreensHost) {
    this.host = host;
  }

  show(view: View, name: string): void {
    this.view?.close?.();
    this.root.className = `screens ${view.backdrop ?? "dim"}`;
    this.root.hidden = false;
    this.root.replaceChildren(view.root);
    this.current = name;
    this.view = view;
    this.host.covered();
    view.root.querySelector<HTMLElement>(".btn.main, input:not([hidden])")?.focus({ preventScroll: true });
    view.opened?.();
  }

  hide(): void {
    this.view?.close?.();
    this.root.hidden = true;
    this.root.replaceChildren();
    this.current = this.view = null;
    this.stack = [];
  }

  /** Opens a screen on top of the current one. Opening the one already up redraws it. */
  open(name: string): void {
    if (this.host.busy) return;
    if (this.current && this.current !== name) this.stack.push(this.current);
    this.make(name);
  }

  /** Opens a screen in place of the current one, so Back skips it. */
  replace(name: string): void {
    if (!this.host.busy) this.make(name);
  }

  /** Forgets the way back. */
  forget(): void {
    this.stack = [];
  }

  private make(name: string): void {
    const [id, arg = ""] = name.split(":", 2) as [string, string?];
    const def = SCREENS[id];
    const c = this.host.context();
    if (!def || (def.run && !c.game)) return;
    this.show(def.open(c as RunContext, arg), name);
  }

  back(): void {
    const to = this.stack.pop();
    if (to) this.replace(to);
    else if (this.host.context().game) this.host.resume();
    else this.host.title();
  }

  /** Menus get first refusal on every key. Returns true when the key was used. */
  key(a: Action): boolean {
    if (this.host.busy) return false;
    const to = SCREEN_FOR_KEY.get(a);
    if (!this.current) {
      const { game } = this.host.context();
      if (!to || !game || (!game.player.alive && to !== "pause")) return false;
      this.open(to);
      return true;
    }
    if (a === "pause") {
      if (this.current === "pause") this.host.resume();
      else if (this.current !== "title") this.host.back();
      return true;
    }
    if (this.view?.key?.(a)) return true;
    const here = SCREENS[this.current]?.key;
    if (!to || !here || here === "pause") return false;
    if (to === this.current) this.host.back();
    else this.replace(to);
    return true;
  }
}

import type { Action } from "../../content/keys.ts";
import type { Game } from "../../game/game.ts";
import type { Npc } from "../../game/npcs.ts";
import { el } from "../dom.ts";
import type { View } from "./view.ts";

/** Conversation panel. Number keys pick options. */
export class DialoguePanel implements View {
  readonly backdrop = "";
  readonly hud = "talking";
  readonly root: HTMLElement;
  private readonly npc: Npc;
  private readonly game: Game;
  private readonly done: () => void;
  private picks: (() => void)[] = [];

  constructor(npc: Npc, game: Game, done: () => void) {
    this.npc = npc;
    this.game = game;
    this.done = done;
    npc.talking = true;
    this.root = el("div", { class: "talk" });
    this.go((npc.def.start.find((s) => game.sys.progress.check(s.if)) ?? npc.def.start.at(-1)!).node);
  }

  private go(node: string): void {
    const n = this.npc.def.nodes[node];
    if (!n) {
      this.done();
      return;
    }
    const options = n.options.filter((o) => this.game.sys.progress.check(o.if));
    this.picks = options.map((o) => () => {
      this.game.sys.progress.choose(o);
      if (o.next) this.go(o.next);
      else this.done();
    });
    this.root.replaceChildren(
      el("div", { class: "talk-in" }, el("p", { class: "who" }, el("b", {}, this.npc.def.name), el("small", {}, this.npc.def.role)), el("p", { class: "line-text" }, this.game.fill(n.text)), el("ol", {}, ...options.map((o, i) => el("li", {}, el("button", { type: "button", on: { click: () => this.picks[i]!() } }, el("span", { class: "key" }, String(i + 1)), o.label))))),
    );
    void this.game.audio.playNpcLine(this.npc.id, node);
    (this.root.querySelector("button") as HTMLButtonElement | null)?.focus({ preventScroll: true });
  }

  key(a: Action): boolean {
    const slot = /^w(\d)$/.exec(a);
    if (slot) this.picks[Number(slot[1]) - 1]?.();
    return !!slot;
  }

  close(): void {
    this.game.audio.stopNpcLine();
    this.npc.talking = false;
  }
}

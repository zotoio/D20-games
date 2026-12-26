import type { PhraseAction } from "@demos/audio";
import type { Looping } from "../game/systems/looping.ts";
import { el, fit, put } from "./dom.ts";

/** Which of the three rows a press is drawn in, top to bottom, so that the kinds can be told apart without colour. */
const ROWS: Record<PhraseAction, 0 | 1 | 2> = { shoot: 0, hit: 0, pickup: 0, boost: 0, warp: 0, shatter: 0, accel: 1, brake: 2 };

/** The player's loop: two bars, three rows, a playhead, and what it is worth. */
export class LoopMeter {
  readonly root: HTMLElement;
  private readonly looping: Looping;
  private readonly lanes = el("canvas", { role: "img", "aria-label": "Your loop: shots, hits, pickups and boosts on top, acceleration in the middle, brakes and drifts below" });
  private readonly note = el("span", {});

  constructor(looping: Looping) {
    this.looping = looping;
    this.root = el("div", { class: "looper" }, this.note, this.lanes);
  }

  private get text(): string {
    const { session, gain } = this.looping;
    const { drop, looper } = session;
    if (drop.phase === "drop") return "Drop";
    if (looper.shape.occupiedSteps.length === 0) return "Drive on the beat to start a loop";
    const worth = `Loop ${Math.round(looper.grooveQuality * 100)}%`;
    if (drop.phase === "peak") return `${worth}, ready to drop`;
    return gain > 0.004 ? `${worth}, filling the gauge` : worth;
  }

  update(line: string, lit: string): void {
    const { session, beats, gain } = this.looping;
    const { looper } = session;
    put(this.note, this.text);
    const g = fit(this.lanes);
    const [w, h] = [this.lanes.clientWidth, this.lanes.clientHeight];
    const n = looper.length;
    const [cw, ch] = [w / n, h / 3];
    const head = Math.floor(beats * 4) % n;
    for (let i = 0; i < n; i++) {
      const hit = looper.peek(i);
      for (let row = 0; row < 3; row++) {
        const on = hit && ROWS[hit.action] === row;
        g.globalAlpha = on ? 0.45 + 0.55 * hit.strength : i === head ? 0.55 : i % 4 === 0 ? 0.26 : 0.12;
        g.fillStyle = on ? (gain > 0.004 ? lit : line) : "#f4ecd8";
        g.fillRect(i * cw + 0.75, row * ch + 1, cw - 1.5, ch - 2);
      }
    }
    g.globalAlpha = 1;
  }
}

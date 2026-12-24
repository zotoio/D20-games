import { el } from "../dom.ts";
import type { View } from "./view.ts";

/** The progress bar while an island is built. */
export class LoadingView implements View {
  readonly backdrop = "solid";
  readonly root: HTMLElement;
  private readonly fill = el("div", { class: "fill" });
  private readonly label = el("p", { role: "status" }, "Raising the island");

  constructor() {
    this.root = el("div", { class: "load" }, el("h1", {}, "Isle of Aegis"), el("div", { class: "bar" }, this.fill), this.label);
  }

  /** Reports progress for one stage of the work, then lets the browser paint. */
  readonly stage = (from: number, to: number) => async (f: number, text: string): Promise<void> => {
    this.fill.style.setProperty("--v", String(from + (to - from) * f));
    this.label.textContent = text;
    await new Promise((r) => setTimeout(r, 0));
  };
}

export const driverResetView = (): View => ({
  root: el("div", { class: "panel narrow" }, el("h2", {}, "The graphics driver reset"), el("p", { class: "hint" }, "Your run is saved. Reload the page to carry on."), el("div", { class: "line end" }, el("button", { type: "button", class: "btn main", on: { click: () => location.reload() } }, "Reload"))),
});

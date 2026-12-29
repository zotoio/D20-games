import { CHAPTERS, FACE_BY_ID, FACE_IDS, RULES } from "../content/index.ts";
import type { FacetfallSim } from "../world/index.ts";

export interface HudHandlers {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onHelp: () => void;
  onQuality: (value: string) => void;
  onMute: () => void;
  onExport: () => void;
  onIntent: (name: string) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class Hud {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly pause: HTMLElement;
  private readonly finale: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly net: HTMLElement;
  private readonly quality: HTMLSelectElement;
  muted = false;

  constructor(host: HTMLElement, handlers: HudHandlers) {
    host.replaceChildren();
    this.root = el("div", "hud");
    const brand = el("div", "brand", "FACETFALL");
    this.stats = el("div", "stats", "");
    this.banner = el("div", "banner", "Clear rows on the lit face. Other faces wait in stasis.");
    this.net = el("div", "net");
    for (const id of FACE_IDS) {
      const cell = el("div", "face");
      cell.dataset.face = id;
      cell.style.background = FACE_BY_ID[id].hex;
      const bar = el("div", "bar");
      cell.appendChild(bar);
      this.net.appendChild(cell);
    }
    const touch = el("div", "touch");
    for (const [name, label] of [
      ["left", "◀"],
      ["right", "▶"],
      ["rotR", "⟳"],
      ["hard", "⤓"],
      ["cubeL", "Cube ◀"],
      ["cubeR", "Cube ▶"],
    ] as const) {
      const b = el("button", undefined, label);
      b.addEventListener("click", () => handlers.onIntent(name));
      touch.appendChild(b);
    }
    const help = el("button", "help-btn", "?");
    help.setAttribute("aria-label", "Help");
    help.addEventListener("click", () => handlers.onHelp());

    this.title = this.makeOverlay("Facetfall", "Six falling-shard wells share one glass cube. Play the lit face. Turn the cube before a sleeping face tops out.", [
      ["Play", handlers.onStart, true],
    ]);
    this.pause = this.makeOverlay("Paused", "The cube holds still.", [
      ["Resume", handlers.onResume, true],
      ["Restart", handlers.onRestart, false],
      ["Mute", handlers.onMute, false],
    ]);
    this.pause.hidden = true;
    this.quality = document.createElement("select");
    for (const value of ["auto", "mobile", "low", "medium", "high", "ultra"]) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = value[0]!.toUpperCase() + value.slice(1);
      this.quality.appendChild(opt);
    }
    this.quality.addEventListener("change", () => handlers.onQuality(this.quality.value));
    this.pause.querySelector(".card")!.appendChild(this.quality);

    this.finale = this.makeOverlay("Cube sculpture", "Orbit the finished cube. Export a still, then look back at the run.", [
      ["Export image", handlers.onExport, true],
      ["Play again", handlers.onRestart, false],
    ]);
    this.finale.hidden = true;

    this.root.append(brand, this.stats, this.banner, this.net, touch, help);
    help.hidden = true;
    host.append(this.root, this.title, this.pause, this.finale);
  }

  setTitleVisible(on: boolean): void {
    this.title.hidden = !on;
  }

  setPaused(on: boolean): void {
    this.pause.hidden = !on;
  }

  setFinale(on: boolean, sim: FacetfallSim): void {
    this.finale.hidden = !on;
    if (on) {
      const card = this.finale.querySelector("p")!;
      card.textContent = `Ring clears ${sim.stats.ringClears} · Rescues ${sim.stats.rescues} · Edge crosses ${sim.stats.edgeCrosses} · Score ${sim.stats.score}`;
    }
  }

  sync(sim: FacetfallSim): void {
    const chapter = CHAPTERS[sim.chapter - 1];
    this.stats.textContent = `Ch ${sim.chapter} ${chapter?.title ?? ""} · ${sim.stats.lines} clears · ${sim.stats.score}`;
    const focus = FACE_BY_ID[sim.focus];
    const warn = FACE_IDS.filter((id) => sim.faces[id].unlocked && sim.faces[id].pressure >= RULES.warnPressure).map(
      (id) => FACE_BY_ID[id].name,
    );
    this.banner.textContent = warn.length
      ? `${focus.name} is lit. Pressure rising on ${warn.join(", ")}.`
      : `${focus.name} is lit. ${chapter?.showHow ?? ""}`;
    for (const node of this.net.querySelectorAll<HTMLElement>(".face")) {
      const id = node.dataset.face as (typeof FACE_IDS)[number];
      const face = sim.faces[id];
      node.classList.toggle("on", id === sim.focus);
      node.style.opacity = face.unlocked ? "1" : "0.25";
      const bar = node.querySelector<HTMLElement>(".bar")!;
      bar.style.height = `${Math.round(face.pressure * 100)}%`;
    }
  }

  private makeOverlay(title: string, body: string, actions: [string, () => void, boolean][]): HTMLElement {
    const overlay = el("div", "overlay");
    const card = el("div", "card");
    card.append(el("h1", undefined, title), el("p", undefined, body));
    const row = el("div", "row");
    for (const [label, fn, primary] of actions) {
      const b = el("button", primary ? "btn-primary" : undefined, label);
      b.addEventListener("click", fn);
      row.appendChild(b);
    }
    card.appendChild(row);
    overlay.appendChild(card);
    return overlay;
  }
}

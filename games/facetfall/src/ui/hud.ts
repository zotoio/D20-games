import { CHAPTERS, FACE_BY_ID, FACE_IDS, RULES, SHARD_BY_ID, shardCells, type FaceId } from "../content/index.ts";
import { windowLeft, type FacetfallSim } from "../world/index.ts";

export interface HudHandlers {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onHelp: () => void;
  onQuality: (value: string) => void;
  onMute: () => void;
  onExport: () => void;
  onIntent: (name: string) => void;
  onRelease?: (name: string) => void;
  onFocus: (face: FaceId) => void;
  onWatchIntro: () => void;
  onTimelapse: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const NET_POS: Record<FaceId, [number, number]> = {
  dusk: [1, 0],
  ember: [0, 1],
  dawn: [1, 1],
  tide: [2, 1],
  grove: [3, 1],
  void: [1, 2],
};

export class Hud {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly pause: HTMLElement;
  private readonly finale: HTMLElement;
  private readonly intro: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly goal: HTMLElement;
  private readonly timers: HTMLElement;
  private readonly next: HTMLElement;
  private readonly net: HTMLElement;
  private readonly quality: HTMLSelectElement;
  private readonly muteBtn: HTMLButtonElement;
  muted = false;

  constructor(host: HTMLElement, handlers: HudHandlers) {
    host.replaceChildren();
    this.root = el("div", "hud");
    const brand = el("div", "brand", "FACETFALL");
    this.stats = el("div", "stats", "");
    this.banner = el("div", "banner", "Clear rows on the lit face. Other faces wait in stasis.");
    this.goal = el("div", "goal", "");
    this.timers = el("div", "timers", "");
    this.next = el("div", "next");
    this.next.append(el("div", "next-label", "Next"));
    const nextGrid = el("div", "next-grid");
    nextGrid.dataset.role = "next-grid";
    this.next.append(nextGrid);

    this.net = el("div", "net");
    this.net.setAttribute("aria-label", "Unfolded cube map");
    for (const id of FACE_IDS) {
      const [col, row] = NET_POS[id];
      const cell = el("button", "face");
      cell.dataset.face = id;
      cell.style.gridColumn = String(col + 1);
      cell.style.gridRow = String(row + 1);
      cell.style.background = FACE_BY_ID[id].hex;
      cell.append(el("span", "face-name", FACE_BY_ID[id].name));
      cell.setAttribute("aria-label", `${FACE_BY_ID[id].name} face`);
      const bar = el("div", "bar");
      cell.append(bar);
      cell.addEventListener("click", () => handlers.onFocus(id));
      this.net.appendChild(cell);
    }

    const touch = el("div", "touch");
    for (const [name, label] of [
      ["left", "◀"],
      ["right", "▶"],
      ["rotR", "⟳"],
      ["soft", "▼"],
      ["hard", "⤓"],
      ["pushL", "⇤"],
      ["pushR", "⇥"],
      ["cubeL", "Cube ◀"],
      ["cubeR", "Cube ▶"],
      ["cubeU", "Cube ▲"],
      ["cubeD", "Cube ▼"],
      ["pause", "Pause"],
    ] as const) {
      const b = el("button", undefined, label);
      b.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        if (name === "soft") handlers.onIntent(name);
      });
      b.addEventListener("pointerup", (event) => {
        event.preventDefault();
        if (name === "soft") handlers.onRelease?.(name);
        else handlers.onIntent(name);
      });
      b.addEventListener("pointercancel", () => {
        if (name === "soft") handlers.onRelease?.(name);
      });
      b.addEventListener("click", (event) => {
        if (event.detail !== 0 || name === "soft") return;
        handlers.onIntent(name);
      });
      touch.appendChild(b);
    }
    const help = el("button", "help-btn", "?");
    help.setAttribute("aria-label", "Help");
    help.addEventListener("click", () => handlers.onHelp());

    this.muteBtn = el("button", "mute-btn", "Mute");
    this.muteBtn.addEventListener("click", () => handlers.onMute());

    this.title = this.makeOverlay(
      "Facetfall",
      "Six crystal wells share one glass cube. Play the lit face. Turn the cube before a sleeping face fills.",
      [
        ["Play", handlers.onStart, true],
        ["Watch intro", handlers.onWatchIntro, false],
        ["Mute", handlers.onMute, false],
      ],
    );
    this.title.classList.add("title-overlay");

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

    this.finale = this.makeOverlay("Cube sculpture", "Orbit the finished cube. Play the timelapse, then look back at the run.", [
      ["Play timelapse", handlers.onTimelapse, true],
      ["Export image", handlers.onExport, false],
      ["Play again", handlers.onRestart, false],
    ]);
    this.finale.classList.add("finale-overlay");
    this.finale.hidden = true;

    this.intro = el("div", "overlay intro-overlay");
    this.intro.hidden = true;
    const video = document.createElement("video");
    video.src = "../media/facetfall-intro.mp4";
    video.controls = true;
    video.playsInline = true;
    video.className = "intro-video";
    const close = el("button", "btn-primary", "Close");
    close.addEventListener("click", () => {
      video.pause();
      this.intro.hidden = true;
    });
    const introCard = el("div", "card");
    introCard.append(el("h1", undefined, "Facetfall intro"), video, close);
    this.intro.append(introCard);

    this.root.append(brand, this.stats, this.banner, this.goal, this.timers, this.next, this.net, touch, help, this.muteBtn);
    host.append(this.root, this.title, this.pause, this.finale, this.intro);
  }

  setTitleVisible(on: boolean): void {
    this.title.hidden = !on;
    this.root.classList.toggle("title-mode", on);
  }

  setPaused(on: boolean): void {
    this.pause.hidden = !on;
  }

  setMuted(on: boolean): void {
    this.muted = on;
    this.muteBtn.textContent = on ? "Unmute" : "Mute";
  }

  showIntro(): void {
    this.intro.hidden = false;
    const video = this.intro.querySelector("video");
    void video?.play();
  }

  setFinale(on: boolean, sim: FacetfallSim): void {
    this.finale.hidden = !on;
    this.root.classList.toggle("finale-mode", on);
    if (on) {
      const heading = this.finale.querySelector("h1")!;
      heading.textContent = sim.won ? "Cube sculpture" : "The cube went dark";
      const card = this.finale.querySelector("p")!;
      card.textContent = sim.won
        ? `Win · Ring clears ${sim.stats.ringClears} · Rescues ${sim.stats.rescues} · Edge crosses ${sim.stats.edgeCrosses} · Score ${sim.stats.score}`
        : `Loss · A well topped out. Clears ${sim.stats.lines} · Score ${sim.stats.score}`;
    }
  }

  sync(sim: FacetfallSim): void {
    const chapter = CHAPTERS[sim.chapter - 1];
    const goal = chapter?.goalClears ?? RULES.chapterClearGoal[sim.chapter - 1] ?? 6;
    const narrow = window.innerWidth <= 820 || window.matchMedia("(pointer: coarse)").matches;
    this.stats.textContent = narrow
      ? `Ch ${sim.chapter} · ${sim.stats.score}`
      : `Ch ${sim.chapter} ${chapter?.title ?? ""} · ${sim.stats.score}`;
    this.goal.textContent = `Chapter goal ${Math.min(sim.stats.lines, goal)} / ${goal} clears`;
    const ring = windowLeft(sim, "ring");
    const cube = windowLeft(sim, "cube");
    this.timers.textContent = `Ring window ${ring.toFixed(1)}s · Cube window ${cube.toFixed(1)}s`;
    const focus = FACE_BY_ID[sim.focus];
    const warn = FACE_IDS.filter((id) => sim.faces[id].unlocked && sim.faces[id].pressure >= RULES.warnPressure).map(
      (id) => FACE_BY_ID[id].name,
    );
    this.banner.textContent = warn.length
      ? `${focus.name} is lit. Pressure rising on ${warn.join(", ")}.`
      : `${focus.name} is lit. ${chapter?.showHow ?? ""}`;
    this.paintNext(sim.faces[sim.focus].nextId, sim.focus);
    for (const node of this.net.querySelectorAll<HTMLButtonElement>(".face")) {
      const id = node.dataset.face as FaceId;
      const face = sim.faces[id];
      node.classList.toggle("on", id === sim.focus);
      node.disabled = !face.unlocked;
      node.style.opacity = face.unlocked ? "1" : "0.28";
      const bar = node.querySelector<HTMLElement>(".bar")!;
      bar.style.height = `${Math.round(face.pressure * 100)}%`;
      node.title = `${FACE_BY_ID[id].name} pressure ${Math.round(face.pressure * 100)}%`;
    }
  }

  private paintNext(id: string, face: FaceId): void {
    const grid = this.next.querySelector<HTMLElement>("[data-role=next-grid]")!;
    grid.replaceChildren();
    const def = SHARD_BY_ID[id];
    if (!def) return;
    const cells = shardCells(id, 0);
    let minX = 99;
    let minY = 99;
    let maxX = -99;
    let maxY = -99;
    for (const [x, y] of cells) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const cols = maxX - minX + 1;
    grid.style.gridTemplateColumns = `repeat(${cols}, 11px)`;
    const color = FACE_BY_ID[face].hex;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const hit = cells.some(([cx, cy]) => cx === x && cy === y);
        const pip = el("span", hit ? "pip on" : "pip");
        if (hit) {
          pip.style.background = color;
          pip.style.filter = `brightness(${1 + def.toneShift.l * 2.2})`;
        }
        grid.appendChild(pip);
      }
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

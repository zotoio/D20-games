import { CHAPTERS, FACE_BY_ID, FACE_IDS, RULES, SHARD_BY_ID, shardCells, type FaceId } from "../content/index.ts";
import { occupies, windowLeft, type FacetfallSim } from "../world/index.ts";

export interface HudHandlers {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onHelp: () => void;
  onQuality: (value: string) => void;
  onBloodWasm: (on: boolean) => void;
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

function pressureTint(pressure: number, baseHex: string): string {
  if (pressure >= RULES.dangerPressure) return "#ff4d3b";
  if (pressure >= RULES.warnPressure) return "#ff9944";
  if (pressure >= 0.45) return "#f0c24b";
  return baseHex;
}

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
  private readonly netHint: HTMLElement;
  private readonly miniCanvases = new Map<FaceId, HTMLCanvasElement>();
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
    this.netHint = el("div", "net-hint", "TAP");
    this.netHint.setAttribute("aria-hidden", "true");
    this.net.append(this.netHint);
    for (const id of FACE_IDS) {
      const [col, row] = NET_POS[id];
      const cell = el("button", "face");
      cell.dataset.face = id;
      cell.style.gridColumn = String(col + 1);
      cell.style.gridRow = String(row + 1);
      const mini = document.createElement("canvas");
      mini.className = "face-mini";
      mini.width = RULES.cols * 3;
      mini.height = RULES.rows * 3;
      this.miniCanvases.set(id, mini);
      cell.append(mini);
      const labelMap: Record<FaceId, string> = {
        dawn: "DAWN",
        tide: "TIDE",
        ember: "EMBR",
        grove: "GROV",
        dusk: "DUSK",
        void: "VOID",
      };
      cell.append(el("span", "face-name", labelMap[id]));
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
    const blood = document.createElement("button");
    blood.type = "button";
    blood.className = "blood-wasm";
    const syncBlood = () => {
      const on = localStorage.getItem("facetfall/blood-wasm") === "1";
      blood.textContent = on ? "Blood WASM acceleration (experimental): On" : "Blood WASM acceleration (experimental): Off";
    };
    syncBlood();
    blood.addEventListener("click", () => {
      const on = localStorage.getItem("facetfall/blood-wasm") !== "1";
      localStorage.setItem("facetfall/blood-wasm", on ? "1" : "0");
      handlers.onBloodWasm(on);
      syncBlood();
    });
    this.pause.querySelector(".card")!.appendChild(blood);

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
    const activeCount = FACE_IDS.filter((id) => sim.faces[id].unlocked).length;
    this.netHint.textContent = narrow ? (activeCount >= 2 ? "TAP" : "") : activeCount >= 2 ? "MAP · J/L" : "";
    this.netHint.hidden = activeCount < 2;
    this.banner.textContent = warn.length
      ? `${focus.name} is lit. Danger: ${warn.join(", ")}.`
      : activeCount >= 2 && sim.stats.rotates === 0
        ? `${focus.name} lit · Tap a face or swipe edge`
        : `${focus.name} is lit. ${chapter?.showHow ?? ""}`;
    this.paintNext(sim.faces[sim.focus].nextId, sim.focus);
    for (const node of this.net.querySelectorAll<HTMLButtonElement>(".face")) {
      const id = node.dataset.face as FaceId;
      const face = sim.faces[id];
      const isFocus = id === sim.focus;
      const tint = pressureTint(face.pressure, FACE_BY_ID[id].hex);
      const isWarn = face.unlocked && !isFocus && face.pressure >= RULES.warnPressure;
      const isDanger = face.unlocked && !isFocus && face.pressure >= RULES.dangerPressure;
      node.classList.toggle("on", isFocus);
      node.classList.toggle("warn", isWarn);
      node.classList.toggle("danger", isDanger);
      node.disabled = !face.unlocked;
      node.style.opacity = face.unlocked ? "1" : "0.28";
      node.style.borderColor = face.unlocked ? tint : "rgba(255,255,255,0.12)";
      const bar = node.querySelector<HTMLElement>(".bar")!;
      bar.style.height = `${Math.round(face.pressure * 100)}%`;
      bar.style.background = tint;
      node.title = `${FACE_BY_ID[id].name} pressure ${Math.round(face.pressure * 100)}%`;
      this.paintMiniFace(id, sim);
    }
  }

  private paintMiniFace(id: FaceId, sim: FacetfallSim): void {
    const canvas = this.miniCanvases.get(id);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const face = sim.faces[id];
    const w = canvas.width;
    const h = canvas.height;
    const cell = 3;
    ctx.clearRect(0, 0, w, h);
    if (!face.unlocked) {
      ctx.fillStyle = "rgba(10, 20, 32, 0.7)";
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const base = FACE_BY_ID[id].hex;
    const rim = pressureTint(face.pressure, base);
    ctx.fillStyle = face.pressure >= RULES.warnPressure ? "rgba(58, 16, 14, 0.85)" : "rgba(8, 18, 28, 0.88)";
    ctx.fillRect(0, 0, w, h);
    // Faint live grid cells
    ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
    for (let y = 0; y < RULES.rows; y += 2) ctx.fillRect(0, y * cell, w, cell);
    // Locked blocks
    ctx.fillStyle = rim;
    for (let y = 0; y < RULES.rows; y++) {
      for (let x = 0; x < RULES.cols; x++) {
        if (!face.grid[y]![x]) continue;
        ctx.fillStyle = face.pressure >= RULES.warnPressure ? rim : base;
        ctx.fillRect(x * cell + 0.3, y * cell + 0.3, cell - 0.6, cell - 0.6);
      }
    }
    // Active falling piece on this face
    if (face.active) {
      ctx.fillStyle = "#f2fbff";
      for (const [x, y] of occupies(face.active)) {
        if (y < 0 || y >= RULES.rows || x < 0 || x >= RULES.cols) continue;
        ctx.fillRect(x * cell + 0.2, y * cell + 0.2, cell - 0.4, cell - 0.4);
      }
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

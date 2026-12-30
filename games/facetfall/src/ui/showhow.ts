function svgEl(name: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function ghostHand(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 64 64");
  svg.setAttribute("class", "ghost-hand");
  svg.setAttribute("aria-hidden", "true");
  svg.append(
    svgEl("path", {
      d: "M28 8c0-3 5-3 5 0v18h3V14c0-3 5-3 5 0v14h3V18c0-3 5-3 5 0v20c0 10-7 18-18 18H24c-8 0-14-6-14-14v-8c0-3 5-3 5 0v6h3V12c0-3 5-3 5 0v16h5z",
      fill: "rgba(232,244,255,0.82)",
      stroke: "rgba(255,255,255,0.95)",
      "stroke-width": "1.5",
    }),
  );
  return svg;
}

/** Minimal 4-cell glass T-piece silhouette matching the square grid style. */
function ghostPiece(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "ghost-shard";
  for (const [x, y] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ]) {
    const cell = document.createElement("span");
    cell.className = "ghost-cell";
    cell.style.gridColumn = String(x + 1);
    cell.style.gridRow = String(y + 1);
    wrap.append(cell);
  }
  return wrap;
}

function ghostRowHint(): HTMLElement {
  const row = document.createElement("div");
  row.className = "ghost-row";
  for (let i = 0; i < 6; i++) {
    const cell = document.createElement("span");
    cell.className = i === 3 ? "ghost-row-cell gap" : "ghost-row-cell";
    row.append(cell);
  }
  return row;
}

function ghostSeamHint(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "ghost-seam";
  const seam = document.createElement("span");
  seam.className = "ghost-seam-line";
  const arrowL = document.createElement("span");
  arrowL.className = "ghost-seam-arrow";
  arrowL.textContent = "↻";
  const arrowR = document.createElement("span");
  arrowR.className = "ghost-seam-arrow";
  arrowR.textContent = "⇥";
  wrap.append(arrowL, seam, arrowR);
  return wrap;
}

export class ShowHowOverlay {
  readonly root: HTMLElement;
  private readonly hand: SVGSVGElement;
  private readonly shard: HTMLElement;
  private readonly rowHint: HTMLElement;
  private readonly seamHint: HTMLElement;
  private mechanic = "";
  private t = 0;

  constructor(host: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "showhow";
    this.root.hidden = true;
    this.hand = ghostHand();
    this.shard = ghostPiece();
    this.rowHint = ghostRowHint();
    this.seamHint = ghostSeamHint();
    this.seamHint.hidden = true;
    this.root.append(this.rowHint, this.seamHint, this.shard, this.hand);
    host.append(this.root);
  }

  setMechanic(id: string | null): void {
    this.mechanic = id ?? "";
    this.root.hidden = !id;
    this.rowHint.hidden = id !== "clear";
    this.seamHint.hidden = id !== "rotate_cube" && id !== "edge_cross";
  }

  place(rect: { x: number; y: number; w: number; h: number }): void {
    if (!this.mechanic) return;
    this.root.style.left = `${rect.x + rect.w * 0.5}px`;
    this.root.style.top = `${rect.y + rect.h * 0.44}px`;
  }

  tick(dt: number): void {
    if (!this.mechanic) return;
    this.t += dt;
    const wave = (Math.sin(this.t * 2.4) + 1) / 2;
    if (this.mechanic === "drop") {
      this.shard.style.transform = `translate(${(wave - 0.5) * 68}px, ${wave * 18}px)`;
      this.hand.style.transform = `translate(${(wave - 0.5) * 68}px, ${48 + wave * 18}px)`;
    } else if (this.mechanic === "rotate_shard") {
      this.shard.style.transform = `rotate(${wave * 90}deg)`;
      this.hand.style.transform = `translate(32px, 34px) rotate(${wave * 32}deg)`;
    } else if (this.mechanic === "clear") {
      const drop = Math.min(1, wave * 1.25);
      this.shard.style.transform = `translateY(${drop * 42}px)`;
      this.hand.style.transform = `translate(22px, ${44 + drop * 42}px)`;
      this.rowHint.classList.toggle("flashing", drop > 0.85);
    } else if (this.mechanic === "rotate_cube") {
      // Phase 1: sweep/rotate to second face; Phase 2: slide piece across glowing seam.
      const cycle = (this.t * 0.55) % 2;
      if (cycle < 1) {
        const u = Math.sin(cycle * Math.PI);
        this.shard.style.transform = `translate(${(cycle - 0.5) * 64}px, -4px) rotate(${(cycle - 0.5) * 18}deg)`;
        this.hand.style.transform = `translate(${(cycle - 0.5) * 86}px, ${48 - u * 6}px)`;
      } else {
        const u = cycle - 1;
        this.shard.style.transform = `translate(${u * 88 - 20}px, 4px)`;
        this.hand.style.transform = `translate(${u * 88 - 20}px, 48px)`;
      }
      this.seamHint.classList.toggle("pushing", cycle >= 1);
    } else if (this.mechanic === "edge_cross") {
      this.shard.style.transform = `translate(${wave * 84}px, 4px)`;
      this.hand.style.transform = `translate(${wave * 84}px, 48px)`;
      this.seamHint.classList.add("pushing");
    } else if (this.mechanic === "affinity") {
      this.shard.style.transform = `scale(${0.86 + wave * 0.3})`;
      this.hand.style.transform = `translate(${wave * 56}px, ${-wave * 18}px)`;
    } else {
      this.shard.style.transform = `translateY(${wave * 30}px)`;
      this.hand.style.transform = `translate(22px, ${40 + wave * 30}px)`;
    }
  }
}

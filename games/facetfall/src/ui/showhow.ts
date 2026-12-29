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

export class ShowHowOverlay {
  readonly root: HTMLElement;
  private readonly hand: SVGSVGElement;
  private readonly shard: HTMLElement;
  private mechanic = "";
  private t = 0;

  constructor(host: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "showhow";
    this.root.hidden = true;
    this.hand = ghostHand();
    this.shard = document.createElement("div");
    this.shard.className = "ghost-shard";
    this.root.append(this.shard, this.hand);
    host.append(this.root);
  }

  setMechanic(id: string | null): void {
    this.mechanic = id ?? "";
    this.root.hidden = !id;
  }

  place(rect: { x: number; y: number; w: number; h: number }): void {
    if (!this.mechanic) return;
    this.root.style.left = `${rect.x + rect.w * 0.5}px`;
    this.root.style.top = `${rect.y + rect.h * 0.38}px`;
  }

  tick(dt: number): void {
    if (!this.mechanic) return;
    this.t += dt;
    const wave = (Math.sin(this.t * 2.4) + 1) / 2;
    if (this.mechanic === "drop") {
      this.shard.style.transform = `translate(${(wave - 0.5) * 96}px, ${8 + wave * 28}px)`;
      this.hand.style.transform = `translate(${(wave - 0.5) * 96}px, ${42 + wave * 28}px)`;
    } else if (this.mechanic === "rotate_shard") {
      this.shard.style.transform = `rotate(${wave * 90}deg)`;
      this.hand.style.transform = `translate(42px, 30px) rotate(${wave * 40}deg)`;
    } else if (this.mechanic === "rotate_cube") {
      this.shard.style.transform = `translate(${wave * 80}px, 0)`;
      this.hand.style.transform = `translate(${18 + wave * 100}px, 44px)`;
    } else if (this.mechanic === "edge_cross") {
      this.shard.style.transform = `translate(${wave * 110}px, 10px)`;
      this.hand.style.transform = `translate(${wave * 110}px, 46px)`;
    } else if (this.mechanic === "affinity") {
      this.shard.style.transform = `scale(${0.8 + wave * 0.45})`;
      this.hand.style.transform = `translate(${wave * 70}px, ${-wave * 24}px)`;
    } else if (this.mechanic === "clear") {
      this.shard.style.transform = `translateY(${wave * 54}px) scale(${1 + wave * 0.15})`;
      this.hand.style.transform = `translate(28px, ${36 + wave * 54}px)`;
    } else {
      this.shard.style.transform = `translateY(${wave * 40}px)`;
      this.hand.style.transform = `translate(28px, ${34 + wave * 40}px)`;
    }
  }
}

export type Child = Node | string | number | null | false | undefined;
type Props = Record<string, unknown> & { class?: string; on?: Record<string, (e: never) => void> };

/** Creates an element. Strings become text nodes, so a name from a save file can never become markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k === "on") for (const [n, f] of Object.entries(v as object)) e.addEventListener(n, f as EventListener);
    else if (k === "class") e.className = String(v);
    else if (k === "style") e.style.cssText = String(v);
    else if (k in e && k !== "list") (e as unknown as Record<string, unknown>)[k] = v;
    else e.setAttribute(k, String(v));
  }
  e.append(...children.filter((c): c is Node | string | number => c !== null && c !== false && c !== undefined).map((c) => (typeof c === "number" ? String(c) : c)));
  return e;
}

interface ButtonOptions {
  /** Why it cannot be pressed. Shown beside or under it by the caller, and as its tooltip. */
  no?: string | null;
  main?: boolean;
  small?: boolean;
  /** Keeps focus on the same button when a screen is drawn again. */
  key?: string;
  label?: string;
}
export const button = (text: string, act: () => void, o: ButtonOptions = {}): HTMLButtonElement =>
  el("button", { type: "button", class: `button${o.main ? " main" : ""}${o.small ? " small" : ""}`, disabled: !!o.no, title: o.no ?? undefined, "data-key": o.key ?? text, "aria-label": o.label, on: { click: act } }, text);

export const num = (value: string | number, unit = ""): HTMLElement => el("span", { class: "num" }, String(value), unit && el("span", { class: "unit" }, ` ${unit}`));
export const chip = (color: string): HTMLElement => el("i", { class: "chip", style: `background:${color}` });
export const meter = (share: number, tone = ""): HTMLElement => el("span", { class: `meter ${tone}` }, el("i", { style: `width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` }));
/** A label and its value. */
export const fact = (label: string, ...value: Child[]): HTMLElement => el("div", { class: "fact" }, el("dt", {}, label), el("dd", {}, ...value));
export const key = (text: string): HTMLElement => el("kbd", {}, text);

/** Matches a canvas to its size on the page and to the screen's pixels. */
export function fit(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const r = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(c.clientWidth * r);
  const h = Math.round(c.clientHeight * r);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const g = c.getContext("2d")!;
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}

export function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  el("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

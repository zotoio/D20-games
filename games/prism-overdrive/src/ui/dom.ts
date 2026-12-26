export type Child = Node | string | number | null | false | undefined;
type Props = Record<string, unknown> & { class?: string; on?: Record<string, (e: never) => void> };

/** Creates an element. Strings become text nodes, so nothing from storage or a player can turn into markup. */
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

export const button = (text: string, act: () => void, kind = ""): HTMLButtonElement => el("button", { type: "button", class: `button ${kind}`, "data-key": text, on: { click: act } }, text);

/** A row of choices of which one is on. */
export function choice<T extends string>(label: string, options: readonly (readonly [id: T, name: string, note?: string])[], on: T, pick: (id: T) => void): HTMLElement {
  return el(
    "div",
    { class: "choice", role: "group", "aria-label": label },
    ...options.map(([id, name, note]) => el("button", { type: "button", "aria-pressed": String(id === on), "data-key": `${label}/${id}`, title: note, on: { click: () => pick(id) } }, name)),
  );
}

export function slider(name: string, value: number, min: number, max: number, step: number, change: (v: number) => void, say: (v: number) => string = (v) => v.toFixed(2)): HTMLElement {
  const out = el("output", {}, say(value));
  const input = el("input", {
    type: "range",
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
    "aria-label": name,
    "data-key": name,
    on: {
      input: () => {
        out.textContent = say(Number(input.value));
        change(Number(input.value));
      },
    },
  });
  // The value has to be set after the range, or the browser holds it to the default one.
  input.value = String(value);
  return el("label", { class: "slider" }, el("span", {}, name), input, out);
}

/** Writes text only when it has changed. */
export function put(e: Element, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}

/** Matches a canvas to its size on the page and to the screen's pixels, and clears it. */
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

export function clock(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "-:--.--";
  const t = Math.max(0, Math.floor(seconds * 100 + 1e-6));
  return `${Math.floor(t / 6000)}:${String(Math.floor(t / 100) % 60).padStart(2, "0")}.${String(t % 100).padStart(2, "0")}`;
}

const ORDINALS = ["th", "st", "nd", "rd"];
export const ordinal = (n: number): string => ORDINALS[n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th";

const NAMES: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", ShiftLeft: "Shift", ShiftRight: "", Escape: "Esc" };
export const keyName = (code: string): string => NAMES[code] ?? code.replace(/^Key/, "");

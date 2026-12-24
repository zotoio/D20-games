type Child = Node | string | null | false | undefined;
type Props = Record<string, unknown> & { class?: string; on?: Record<string, (e: never) => void> };

/** Creates an element. Strings become text nodes, so names and messages can never inject markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k === "on") for (const [n, f] of Object.entries(v as object)) e.addEventListener(n, f as EventListener);
    else if (k === "class") e.className = String(v);
    else if (k in e && k !== "list") (e as unknown as Record<string, unknown>)[k] = v;
    else e.setAttribute(k, String(v));
  }
  e.append(...children.filter((c): c is Node | string => c !== null && c !== false && c !== undefined));
  return e;
}

export const fit = (c: HTMLCanvasElement): CanvasRenderingContext2D => {
  const r = Math.min(2, (window.devicePixelRatio || 1) * ((c as { currentCSSZoom?: number }).currentCSSZoom ?? 1));
  const w = Math.round(c.clientWidth * r);
  const h = Math.round(c.clientHeight * r);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const g = c.getContext("2d")!;
  g.setTransform(r, 0, 0, r, 0, 0);
  return g;
};

/** Saves an object as a JSON file. */
export function download(name: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  el("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const time = (s: number): string => {
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};

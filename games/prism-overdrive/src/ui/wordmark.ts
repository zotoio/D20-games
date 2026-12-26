const NS = "http://www.w3.org/2000/svg";
/** The echo lines, from the outside in: how thick each stroke is, and its colour. */
const ECHO = [
  [46, "var(--accent)"],
  [40, "var(--ink)"],
  [32, "var(--rail)"],
  [26, "var(--ink)"],
  [18, "var(--sun)"],
  [11, "var(--ink)"],
] as const;
const LINES = [
  ["PRISM", 84, 400],
  ["OVERDRIVE", 158, 500],
] as const;

const make = (tag: string, set: Record<string, string | number>): SVGElement => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(set)) e.setAttribute(k, String(v));
  return e;
};

/** The name in echo lettering, after the posters of 1968. Its colours are the ones the road has at the moment. */
export function wordmark(): HTMLElement {
  const h = document.createElement("h1");
  h.className = "wordmark";
  h.setAttribute("aria-label", "Prism Overdrive");
  const svg = make("svg", { viewBox: "0 0 560 196", "aria-hidden": "true" });
  const words = (extra: Record<string, string | number>) => {
    for (const [text, y, length] of LINES) {
      const t = make("text", { x: 27, y, textLength: length, lengthAdjust: "spacingAndGlyphs", "font-size": 68, ...extra });
      t.textContent = text;
      svg.append(t);
    }
  };
  for (const [width, colour] of ECHO) words({ fill: "none", stroke: colour, "stroke-width": width, "stroke-linejoin": "round" });
  words({ fill: "var(--paper)" });
  h.append(svg);
  return h;
}

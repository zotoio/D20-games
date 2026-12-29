const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

/**
 * Pure DOM animated SVG pictogram builder (zero innerHTML, works under strict CSP).
 * Keeps game-agnostic vector primitives that animate gently via CSS keyframes
 * and pause cleanly under `prefers-reduced-motion`.
 */
export function createPictogram(kind = "star", locked = false): SVGSVGElement {
  const svg = svgEl("svg", {
    viewBox: "0 0 64 48",
    width: 64,
    height: 48,
    class: `gd-picto gd-picto-${locked ? "locked" : kind}`,
    "aria-hidden": "true",
    focusable: "false",
  });

  if (locked) {
    svg.append(
      svgEl("path", {
        d: "M22 22v-5a10 10 0 0 1 20 0v5",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 3,
        "stroke-linecap": "round",
      }),
      svgEl("rect", {
        x: 16,
        y: 21,
        width: 32,
        height: 20,
        rx: 5,
        fill: "currentColor",
        opacity: 0.72,
      }),
      svgEl("circle", { cx: 32, cy: 30, r: 3, fill: "var(--gd-surface)" }),
    );
    return svg;
  }

  switch (kind) {
    case "walk": {
      svg.append(
        svgEl("path", {
          d: "M10 38 H54",
          stroke: "currentColor",
          "stroke-width": 2.5,
          "stroke-linecap": "round",
          opacity: 0.4,
        }),
        svgEl("g", { class: "gd-anim-bob" },),
      );
      const actor = svg.lastChild as SVGGElement;
      actor.append(
        svgEl("ellipse", { cx: 24, cy: 33, rx: 6, ry: 3.5, fill: "currentColor", class: "gd-anim-step-a" }),
        svgEl("ellipse", { cx: 40, cy: 27, rx: 6, ry: 3.5, fill: "var(--gd-accent)", class: "gd-anim-step-b" }),
        svgEl("path", {
          d: "M26 16 l12 0 l-4 -4 m4 4 l-4 4",
          fill: "none",
          stroke: "var(--gd-accent)",
          "stroke-width": 2.5,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );
      break;
    }
    case "brush": {
      svg.append(
        // Cute woolly blob
        svgEl("ellipse", { cx: 28, cy: 29, rx: 14, ry: 10, fill: "currentColor", opacity: 0.25 }),
        svgEl("circle", { cx: 22, cy: 24, r: 7, fill: "currentColor", opacity: 0.25 }),
        svgEl("circle", { cx: 34, cy: 23, r: 6.5, fill: "currentColor", opacity: 0.25 }),
      );
      const brush = svgEl("g", { class: "gd-anim-sweep" });
      brush.append(
        svgEl("rect", { x: 26, y: 12, width: 22, height: 6, rx: 3, fill: "var(--gd-accent)" }),
        svgEl("rect", { x: 28, y: 18, width: 12, height: 6, rx: 1.5, fill: "currentColor", opacity: 0.85 }),
      );
      svg.append(
        brush,
        svgEl("circle", { cx: 18, cy: 15, r: 2.2, fill: "var(--gd-accent-2)", class: "gd-anim-pop" }),
        svgEl("circle", { cx: 46, cy: 31, r: 1.8, fill: "var(--gd-accent)", class: "gd-anim-pop-delay" }),
      );
      break;
    }
    case "carry":
    case "feed": {
      svg.append(
        svgEl("circle", { cx: 20, cy: 32, r: 8, fill: "currentColor", opacity: 0.28 }),
        svgEl("circle", { cx: 46, cy: 28, r: 10, fill: "currentColor", opacity: 0.22 }),
        svgEl("circle", { cx: 43, cy: 26, r: 1.8, fill: "currentColor" }),
      );
      const item = svgEl("g", { class: "gd-anim-arc" });
      item.append(
        svgEl("circle", { cx: 22, cy: 22, r: 5, fill: "var(--gd-accent-2)" }),
        svgEl("path", { d: "M22 17 q3 -4 6 -2", fill: "none", stroke: "var(--gd-success)", "stroke-width": 2 }),
      );
      svg.append(item);
      break;
    }
    case "swap": {
      svg.append(
        svgEl("rect", { x: 9, y: 16, width: 12, height: 18, rx: 3, fill: "var(--gd-accent)", opacity: 0.9, class: "gd-anim-slot-1" }),
        svgEl("rect", { x: 26, y: 14, width: 12, height: 20, rx: 3, fill: "var(--gd-accent-2)", opacity: 0.72, class: "gd-anim-slot-2" }),
        svgEl("rect", { x: 43, y: 16, width: 12, height: 18, rx: 3, fill: "var(--gd-success)", opacity: 0.72, class: "gd-anim-slot-3" }),
      );
      break;
    }
    case "shockwave": {
      svg.append(
        svgEl("circle", { cx: 32, cy: 24, r: 6, fill: "var(--gd-accent)" }),
        svgEl("circle", { cx: 32, cy: 24, r: 13, fill: "none", stroke: "var(--gd-accent-2)", "stroke-width": 2.5, class: "gd-anim-pulse-ring" }),
        svgEl("circle", { cx: 32, cy: 24, r: 20, fill: "none", stroke: "currentColor", "stroke-width": 2, opacity: 0.55, class: "gd-anim-pulse-ring-delay" }),
      );
      break;
    }
    case "dash":
    case "charge": {
      svg.append(
        svgEl("path", { d: "M8 18 H26 M6 25 H30 M10 32 H24", stroke: "var(--gd-accent-2)", "stroke-width": 2.5, "stroke-linecap": "round", opacity: 0.7 }),
        svgEl("path", {
          d: "M30 16 L48 24 L30 32 L36 24 Z",
          fill: kind === "charge" ? "var(--gd-danger)" : "var(--gd-accent)",
          class: "gd-anim-dart",
        }),
      );
      break;
    }
    case "plant": {
      svg.append(
        svgEl("ellipse", { cx: 32, cy: 38, rx: 18, ry: 5, fill: "currentColor", opacity: 0.28 }),
        svgEl("path", { d: "M32 38 V20", stroke: "var(--gd-success)", "stroke-width": 3, "stroke-linecap": "round", class: "gd-anim-grow" }),
        svgEl("ellipse", { cx: 25, cy: 23, rx: 6, ry: 3.5, transform: "rotate(-28 25 23)", fill: "var(--gd-success)", class: "gd-anim-grow" }),
        svgEl("ellipse", { cx: 39, cy: 21, rx: 6, ry: 3.5, transform: "rotate(28 39 21)", fill: "var(--gd-success)", class: "gd-anim-grow" }),
        svgEl("circle", { cx: 32, cy: 14, r: 4, fill: "var(--gd-accent-2)", class: "gd-anim-pop" }),
      );
      break;
    }
    case "mutation":
    case "breed": {
      svg.append(
        svgEl("circle", { cx: 18, cy: 16, r: 7, fill: "currentColor", opacity: 0.55 }),
        svgEl("circle", { cx: 46, cy: 16, r: 7, fill: "var(--gd-accent)", opacity: 0.85 }),
        svgEl("path", { d: "M18 23 Q32 28 32 32 M46 23 Q32 28 32 32", fill: "none", stroke: "currentColor", "stroke-width": 2, opacity: 0.5 }),
        svgEl("circle", { cx: 32, cy: 36, r: 8, fill: "var(--gd-accent-2)", class: "gd-anim-pop" }),
      );
      break;
    }
    case "hazard": {
      svg.append(
        svgEl("path", {
          d: "M32 8 L52 39 H12 Z",
          fill: "none",
          stroke: "var(--gd-danger)",
          "stroke-width": 3,
          "stroke-linejoin": "round",
          class: "gd-anim-bob",
        }),
        svgEl("path", { d: "M32 20 V30", stroke: "var(--gd-danger)", "stroke-width": 3, "stroke-linecap": "round" }),
        svgEl("circle", { cx: 32, cy: 34.5, r: 1.8, fill: "var(--gd-danger)" }),
      );
      break;
    }
    case "boss": {
      svg.append(
        svgEl("rect", { x: 16, y: 18, width: 32, height: 18, rx: 4, fill: "var(--gd-danger)", opacity: 0.85 }),
        svgEl("path", { d: "M18 18 L24 9 L32 16 L40 9 L46 18", fill: "var(--gd-accent-2)" }),
        svgEl("circle", { cx: 26, cy: 27, r: 3.5, fill: "var(--gd-surface)", class: "gd-anim-pop" }),
        svgEl("circle", { cx: 38, cy: 27, r: 3.5, fill: "var(--gd-surface)", class: "gd-anim-pop-delay" }),
      );
      break;
    }
    case "bell":
    case "gate": {
      const bell = svgEl("g", { class: "gd-anim-swing" });
      bell.append(
        svgEl("path", { d: "M20 33 Q20 14 32 12 Q44 14 44 33 Z", fill: "var(--gd-accent-2)" }),
        svgEl("circle", { cx: 32, cy: 36, r: 3.5, fill: "var(--gd-accent)" }),
      );
      svg.append(bell);
      break;
    }
    case "taunt": {
      svg.append(
        svgEl("circle", { cx: 22, cy: 25, r: 9, fill: "currentColor", opacity: 0.35 }),
        svgEl("path", { d: "M35 16 Q42 24 35 32", fill: "none", stroke: "var(--gd-accent)", "stroke-width": 2.5, "stroke-linecap": "round", class: "gd-anim-pulse-ring" }),
        svgEl("path", { d: "M42 12 Q53 24 42 36", fill: "none", stroke: "var(--gd-accent-2)", "stroke-width": 2.5, "stroke-linecap": "round", class: "gd-anim-pulse-ring-delay" }),
      );
      break;
    }
    case "panel": {
      svg.append(
        svgEl("rect", { x: 12, y: 10, width: 40, height: 28, rx: 5, fill: "none", stroke: "currentColor", "stroke-width": 2.5 }),
        svgEl("line", { x1: 18, y1: 19, x2: 46, y2: 19, stroke: "var(--gd-accent-2)", "stroke-width": 3, "stroke-linecap": "round" }),
        svgEl("line", { x1: 18, y1: 26, x2: 38, y2: 26, stroke: "currentColor", "stroke-width": 2.5, "stroke-linecap": "round", opacity: 0.7 }),
        svgEl("line", { x1: 18, y1: 32, x2: 42, y2: 32, stroke: "var(--gd-success)", "stroke-width": 2.5, "stroke-linecap": "round", opacity: 0.8 }),
      );
      break;
    }
    default: {
      svg.append(
        svgEl("path", {
          d: "M32 8 L37.5 19.5 L50 21 L40.8 29.8 L43 42 L32 36 L21 42 L23.2 29.8 L14 21 L26.5 19.5 Z",
          fill: "var(--gd-accent-2)",
          class: "gd-anim-bob",
        }),
      );
      break;
    }
  }

  return svg;
}

/** Creates a compact inline SVG icon (e.g., `?` book/compass icon for the Help Codex launcher). */
export function createHelpIcon(): SVGSVGElement {
  const svg = svgEl("svg", {
    viewBox: "0 0 24 24",
    width: 22,
    height: 22,
    "aria-hidden": "true",
    focusable: "false",
  });
  svg.append(
    svgEl("circle", { cx: 12, cy: 12, r: 9.5, fill: "none", stroke: "currentColor", "stroke-width": 2.2 }),
    svgEl("path", {
      d: "M9.3 9.2a2.8 2.8 0 0 1 5.4.8c0 1.8-2.7 2.2-2.7 4",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 2.2,
      "stroke-linecap": "round",
    }),
    svgEl("circle", { cx: 12, cy: 17.4, r: 1.25, fill: "currentColor" }),
  );
  return svg;
}

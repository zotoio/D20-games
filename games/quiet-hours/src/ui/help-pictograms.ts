import type { GestureHintKind, HelpGoalGlyphId, HelpObjectGlyphId } from "../content/index.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function makeSketchSvg(viewBox = "0 0 64 64", className = "help-picto-svg", size?: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("class", className);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (size !== undefined) {
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
  }
  return svg;
}

function strokePath(svg: SVGSVGElement, d: string, width = 2.0, accent = false, delayMs = 0, len = 140): void {
  const p = svgEl("path", {
    d,
    "stroke-width": width,
    class: accent ? "help-draw-stroke is-accent" : "help-draw-stroke",
  });
  p.style.setProperty("--draw-len", String(len));
  p.style.setProperty("--draw-delay", `${delayMs}ms`);
  svg.appendChild(p);
}

function strokeCircle(svg: SVGSVGElement, cx: number, cy: number, r: number, width = 1.9, accent = false, delayMs = 0): void {
  const c = svgEl("circle", {
    cx,
    cy,
    r,
    "stroke-width": width,
    class: accent ? "help-draw-stroke is-accent" : "help-draw-stroke",
  });
  c.style.setProperty("--draw-len", String(Math.ceil(Math.PI * 2 * r + 4)));
  c.style.setProperty("--draw-delay", `${delayMs}ms`);
  svg.appendChild(c);
}

function fillDot(svg: SVGSVGElement, cx: number, cy: number, r: number, accent = true): void {
  svg.appendChild(
    svgEl("circle", {
      cx,
      cy,
      r,
      stroke: "none",
      fill: accent ? "var(--qh-gold)" : "currentColor",
      class: accent ? "help-draw-dot is-accent" : "help-draw-dot",
    }),
  );
}

function hatchLines(svg: SVGSVGElement, d: string, delayMs = 260): void {
  const p = svgEl("path", {
    d,
    "stroke-width": 1.1,
    opacity: 0.42,
    class: "help-draw-stroke is-hatch",
  });
  p.style.setProperty("--draw-len", "90");
  p.style.setProperty("--draw-delay", `${delayMs}ms`);
  svg.appendChild(p);
}

/** Hand-drawn charcoal question-mark & ember sigil for the corner help glyph (no box chrome!). */
export function createHelpGlyphSvg(): SVGSVGElement {
  const svg = makeSketchSvg("0 0 28 28", "help-glyph-svg", 22);
  // Subtle broken charcoal halo ring
  strokeCircle(svg, 14, 14, 10.6, 1.15, false, 0);
  // Wobbly hand-drawn question curve
  strokePath(svg, "M10.4 10.6 C10.6 7.4, 17.8 7.0, 17.9 10.8 C18.0 13.4, 14.2 13.8, 14.0 16.4", 1.85, false, 80, 32);
  // Tiny warm ember dot underneath
  fillDot(svg, 14.0, 19.6, 1.75, true);
  // Short delicate diagonal charcoal hatch marks at top-left edge
  hatchLines(svg, "M6.5 8.5 L8.2 6.8 M5.6 11.4 L7.1 9.9", 180);
  return svg;
}

/** Hand-drawn charcoal arrow connecting Gesture -> Object -> Goal pictograms. */
export function createBrushArrowSvg(delayMs = 220): SVGSVGElement {
  const svg = makeSketchSvg("0 0 40 24", "help-arrow-svg", 32);
  strokePath(svg, "M3 13 C12 9, 25 10, 35 12", 1.65, false, delayMs, 42);
  strokePath(svg, "M29 7 C31.5 9.5, 33.5 11, 35.5 12 C33 13.4, 30.8 15.2, 28.5 17.2", 1.65, true, delayMs + 90, 26);
  return svg;
}

/** Gesture pictogram (tap / drag / trace / dial / hold) drawn in charcoal-on-paper ink. */
export function createGesturePictogramSvg(kind: GestureHintKind): SVGSVGElement {
  const svg = makeSketchSvg();
  switch (kind) {
    case "tap":
      strokeCircle(svg, 32, 22, 10, 1.6, true, 60);
      strokeCircle(svg, 32, 22, 16, 1.0, true, 120);
      strokePath(svg, "M32 23 L32 45 C32 49, 28 52, 24 52 C20 52, 18 47, 19 41 L21 35", 2.0, false, 0, 90);
      strokePath(svg, "M32 34 C36 33, 41 35, 42 40 L42 45 C42 49, 38 52, 32 52", 1.9, false, 90, 60);
      fillDot(svg, 32, 22, 2.8, true);
      break;
    case "drag":
      strokePath(svg, "M13 24 C24 18, 39 18, 50 24", 1.9, true, 40, 56);
      strokePath(svg, "M43 18 L51 24 L43 30", 1.9, true, 110, 26);
      strokeCircle(svg, 15, 25, 5.5, 1.6, false, 0);
      strokePath(svg, "M15 27 L19 45 C20 51, 28 54, 34 49 L36 40", 1.9, false, 140, 70);
      hatchLines(svg, "M18 36 L22 33 M22 38 L26 35", 220);
      break;
    case "trace":
      strokePath(svg, "M10 46 C18 34, 24 44, 34 30 C41 20, 48 28, 54 18", 2.2, true, 40, 88);
      strokePath(svg, "M46 18 L54 14 L50 23 L42 36 L37 39 L39 33 Z", 1.8, false, 130, 68);
      fillDot(svg, 10, 46, 2.6, false);
      hatchLines(svg, "M14 50 L20 46 M22 50 L28 46", 240);
      break;
    case "dial":
      strokeCircle(svg, 32, 32, 18, 2.0, false, 0);
      strokePath(svg, "M20 14 A22 22 0 0 1 46 18", 1.7, true, 90, 40);
      strokePath(svg, "M42 12 L47 18 L40 21", 1.7, true, 140, 22);
      strokePath(svg, "M44 50 A22 22 0 0 1 18 46", 1.5, true, 160, 40);
      strokePath(svg, "M32 32 L32 20 M32 32 L40 35", 2.0, false, 180, 30);
      fillDot(svg, 32, 32, 2.4, true);
      break;
    case "hold":
      strokeCircle(svg, 32, 30, 11, 1.8, true, 60);
      strokeCircle(svg, 32, 30, 18, 1.25, true, 140);
      strokePath(svg, "M32 12 A18 18 0 0 1 49 30", 2.6, true, 190, 38);
      strokePath(svg, "M32 31 L32 49 C32 53, 27 55, 23 51", 2.0, false, 0, 50);
      fillDot(svg, 32, 30, 3.4, true);
      break;
  }
  return svg;
}

/** Chapter-specific hand-drawn charcoal object pictogram for all 19 chapters. */
export function createObjectPictogramSvg(id: HelpObjectGlyphId): SVGSVGElement {
  const svg = makeSketchSvg();
  switch (id) {
    case "cafe_table":
      strokePath(svg, "M12 28 C12 22, 52 22, 52 28 C52 34, 12 34, 12 28 Z", 2.0, false, 0, 100);
      strokePath(svg, "M32 34 L32 50 M22 52 L42 52", 2.0, false, 90, 60);
      strokePath(svg, "M25 22 L27 15 L37 15 L39 22", 1.7, true, 140, 40);
      hatchLines(svg, "M18 30 L22 27 M24 31 L28 28 M38 30 L42 27", 220);
      break;
    case "split_doors":
      strokePath(svg, "M10 52 L10 16 L26 16 L26 52 M38 52 L38 16 L54 16 L54 52", 2.0, false, 0, 150);
      strokePath(svg, "M32 10 L30 22 L34 32 L30 44 L32 56", 1.7, true, 120, 60);
      fillDot(svg, 22, 34, 1.8, false);
      fillDot(svg, 42, 34, 1.8, false);
      break;
    case "bus_shelter":
      strokePath(svg, "M14 50 L14 18 L50 18 L50 50", 2.0, false, 0, 120);
      strokePath(svg, "M10 18 L54 14", 2.4, false, 70, 50);
      strokePath(svg, "M22 28 L42 28 L42 40 L22 40 Z", 1.6, true, 130, 72);
      strokePath(svg, "M8 52 L56 52", 1.8, false, 180, 52);
      break;
    case "print_drums":
      strokeCircle(svg, 18, 24, 7, 1.8, false, 0);
      strokeCircle(svg, 32, 38, 7, 1.8, false, 60);
      strokeCircle(svg, 46, 22, 7, 1.8, false, 120);
      strokePath(svg, "M10 48 L54 48", 2.2, true, 180, 48);
      fillDot(svg, 18, 24, 2, true);
      fillDot(svg, 46, 22, 2, true);
      break;
    case "street_signs":
      strokePath(svg, "M12 18 L24 22 L22 32 L10 28 Z", 1.9, false, 0, 60);
      strokePath(svg, "M26 28 L40 24 L42 34 L28 38 Z", 1.9, true, 70, 60);
      strokePath(svg, "M42 16 L54 20 L52 30 L40 26 Z", 1.9, false, 140, 60);
      strokePath(svg, "M8 14 Q32 22 56 12", 1.2, false, 190, 60);
      break;
    case "storm_clouds":
      strokePath(svg, "M14 30 C10 24, 16 14, 26 16 C30 10, 42 12, 44 19 C54 18, 56 28, 48 32 L16 32 Z", 2.0, false, 0, 120);
      strokePath(svg, "M18 38 L15 47 M28 38 L25 49 M38 38 L35 47 M46 38 L43 46", 1.7, true, 130, 60);
      hatchLines(svg, "M20 24 L26 20 M30 25 L36 21 M38 26 L44 22", 210);
      break;
    case "door_plates":
      strokePath(svg, "M12 14 L26 14 L26 48 L12 48 Z M38 14 L52 14 L52 48 L38 48 Z", 1.8, false, 0, 140);
      strokePath(svg, "M16 26 L22 26 M16 31 L22 31", 1.7, true, 120, 20);
      strokePath(svg, "M26 22 Q32 14 38 22", 1.8, true, 160, 28);
      fillDot(svg, 45, 29, 3, true);
      break;
    case "brass_dials":
      for (let i = 0; i < 4; i++) {
        const x = 10 + i * 12;
        strokePath(svg, `M${x} 16 L${x + 8} 16 L${x + 8} 48 L${x} 48 Z`, 1.7, i === 2, i * 45, 84);
      }
      strokePath(svg, "M8 32 L56 32", 1.2, false, 200, 50);
      break;
    case "stair_gap":
      strokePath(svg, "M10 52 L22 52 L22 42 L30 42", 2.0, false, 0, 50);
      strokePath(svg, "M30 34 L42 34", 2.2, true, 110, 24);
      strokePath(svg, "M42 26 L54 26 L54 16", 2.0, false, 160, 40);
      hatchLines(svg, "M32 39 L39 39 M34 44 L37 44", 220);
      break;
    case "patch_board":
      strokeCircle(svg, 16, 18, 4.5, 1.8, false, 0);
      strokeCircle(svg, 32, 18, 4.5, 1.8, false, 30);
      strokeCircle(svg, 48, 18, 4.5, 1.8, false, 60);
      strokeCircle(svg, 16, 46, 4.5, 1.8, false, 90);
      strokeCircle(svg, 32, 46, 4.5, 1.8, false, 120);
      strokeCircle(svg, 48, 46, 4.5, 1.8, false, 150);
      strokePath(svg, "M16 22 C16 36, 48 30, 48 42", 1.8, true, 170, 50);
      strokePath(svg, "M32 22 C32 36, 16 30, 16 42", 1.8, false, 200, 50);
      break;
    case "scent_wisp":
      strokePath(svg, "M10 46 C18 42, 16 28, 28 30 C38 32, 34 18, 46 20", 2.1, true, 0, 80);
      strokePath(svg, "M14 52 C24 48, 22 36, 36 38", 1.4, false, 120, 42);
      strokePath(svg, "M46 18 L56 18 L56 46 L46 46 Z", 1.8, false, 160, 72);
      break;
    case "ink_tiles":
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const x = 14 + c * 13;
          const y = 14 + r * 13;
          strokePath(svg, `M${x} ${y} L${x + 10} ${y} L${x + 10} ${y + 10} L${x} ${y + 10} Z`, 1.4, r === 1 && c === 1, (r * 3 + c) * 28, 42);
        }
      }
      hatchLines(svg, "M29 16 L36 22 M29 29 L36 35", 250);
      break;
    case "mirror_quay":
      strokePath(svg, "M8 32 L56 32", 2.0, true, 0, 50);
      strokePath(svg, "M18 30 L18 18 L30 18 L30 30", 1.5, false, 90, 42);
      strokePath(svg, "M36 34 L36 48 L48 48 L48 34", 1.9, false, 130, 42);
      hatchLines(svg, "M14 40 L26 40 M18 46 L28 46", 200);
      break;
    case "voice_jar":
      strokePath(svg, "M22 14 L42 14 M24 14 L20 26 L20 48 C20 53, 44 53, 44 48 L44 26 L40 14", 2.0, false, 0, 120);
      strokePath(svg, "M24 38 Q32 34 40 38", 1.8, true, 130, 26);
      fillDot(svg, 32, 44, 2.5, true);
      hatchLines(svg, "M25 22 L25 32", 200);
      break;
    case "cave_cairn":
      strokePath(svg, "M20 46 C20 40, 44 40, 44 46 Z", 1.9, false, 0, 62);
      strokePath(svg, "M24 40 C24 33, 40 33, 40 40 Z", 1.9, false, 70, 52);
      strokePath(svg, "M27 33 C27 26, 37 26, 37 33 Z", 1.9, true, 130, 42);
      strokeCircle(svg, 32, 34, 19, 1.15, true, 190);
      break;
    case "tally_rack":
      for (let i = 0; i < 3; i++) {
        const y = 16 + i * 14;
        strokePath(svg, `M14 ${y} L50 ${y}`, 1.9, false, i * 50, 40);
        strokePath(svg, `M22 ${y - 4} L22 ${y + 4} M30 ${y - 4} L30 ${y + 4} M38 ${y - 4} L38 ${y + 4}`, 1.7, i < 2, 120 + i * 40, 32);
      }
      break;
    case "lighthouse_lens":
      strokePath(svg, "M16 52 L20 26 L30 26 L34 52 Z", 2.0, false, 0, 90);
      strokePath(svg, "M25 26 L56 14 L56 38 Z", 1.8, true, 110, 82);
      fillDot(svg, 25, 22, 3.2, true);
      break;
    case "pocket_watch":
      strokeCircle(svg, 32, 34, 17, 2.0, false, 0);
      strokePath(svg, "M27 12 L37 12 M32 12 L32 17", 1.8, false, 90, 24);
      strokePath(svg, "M32 34 L32 23 M32 34 L41 37", 1.9, true, 130, 30);
      strokePath(svg, "M18 19 L14 14 M22 15 L17 11", 1.3, true, 180, 20);
      break;
    case "orbit_rings":
      strokeCircle(svg, 32, 32, 7, 1.9, true, 0);
      strokeCircle(svg, 32, 32, 15, 1.4, false, 70);
      strokeCircle(svg, 32, 32, 23, 1.2, false, 140);
      fillDot(svg, 47, 32, 2.8, false);
      fillDot(svg, 19, 13, 2.6, true);
      break;
  }
  return svg;
}

/** Chapter-specific hand-drawn charcoal goal-state pictogram for all 19 chapters. */
export function createGoalPictogramSvg(id: HelpGoalGlyphId): SVGSVGElement {
  const svg = makeSketchSvg();
  switch (id) {
    case "open_space":
      strokeCircle(svg, 20, 22, 8, 1.8, true, 0);
      strokeCircle(svg, 44, 24, 8, 1.8, true, 60);
      strokeCircle(svg, 32, 44, 8, 1.8, true, 120);
      fillDot(svg, 20, 22, 2.0, true);
      fillDot(svg, 44, 24, 2.0, true);
      fillDot(svg, 32, 44, 2.0, true);
      break;
    case "merged_arch":
      strokePath(svg, "M16 52 L16 28 A16 16 0 0 1 48 28 L48 52 Z", 2.1, false, 0, 128);
      fillDot(svg, 32, 30, 4.5, true);
      hatchLines(svg, "M22 44 L42 44 M24 48 L40 48", 180);
      break;
    case "kerb_anchor":
      strokePath(svg, "M10 48 L54 48", 2.2, false, 0, 48);
      strokePath(svg, "M20 48 L20 20 L44 20 L44 48", 2.0, true, 70, 90);
      strokeCircle(svg, 32, 32, 6, 1.6, false, 150);
      break;
    case "choir_wave":
      strokePath(svg, "M8 34 Q18 14 28 34 T48 34 T58 26", 2.0, true, 0, 90);
      strokePath(svg, "M12 44 Q22 30 32 44 T52 44", 1.6, false, 100, 72);
      fillDot(svg, 22, 18, 2.5, true);
      fillDot(svg, 44, 20, 2.2, true);
      break;
    case "steady_row":
      for (let i = 0; i < 3; i++) {
        const x = 9 + i * 16;
        strokePath(svg, `M${x} 48 L${x} 28 L${x + 7} 20 L${x + 14} 28 L${x + 14} 48 Z`, 1.8, false, i * 50, 80);
        fillDot(svg, x + 7, 36, 2.5, true);
      }
      break;
    case "clear_sun":
      strokeCircle(svg, 32, 32, 11, 2.0, true, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const x1 = 32 + Math.cos(a) * 16;
        const y1 = 32 + Math.sin(a) * 16;
        const x2 = 32 + Math.cos(a) * 23;
        const y2 = 32 + Math.sin(a) * 23;
        strokePath(svg, `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`, 1.7, true, 80 + i * 22, 12);
      }
      break;
    case "home_fourteen":
      strokePath(svg, "M16 52 L16 26 L32 14 L48 26 L48 52 Z", 2.0, false, 0, 140);
      strokePath(svg, "M27 30 L27 42 M37 30 L34 38 L40 38 M38 30 L38 42", 2.0, true, 120, 44);
      break;
    case "level_inland":
      strokePath(svg, "M10 40 L54 40", 2.1, false, 0, 48);
      for (let i = 0; i < 4; i++) {
        const x = 13 + i * 10;
        strokePath(svg, `M${x} 24 L${x + 7} 24 L${x + 7} 36 L${x} 36 Z`, 1.8, true, 70 + i * 30, 42);
      }
      strokePath(svg, "M18 16 L46 16", 1.5, true, 200, 32);
      break;
    case "open_attic":
      strokePath(svg, "M18 52 L18 20 L46 20 L46 52 Z", 2.0, false, 0, 120);
      strokePath(svg, "M32 20 L42 52", 1.8, true, 110, 42);
      fillDot(svg, 28, 36, 3.8, true);
      break;
    case "straight_lines":
      for (let i = 0; i < 4; i++) {
        const x = 14 + i * 12;
        strokeCircle(svg, x, 16, 3.5, 1.7, false, i * 25);
        strokeCircle(svg, x, 48, 3.5, 1.7, false, i * 25 + 40);
        strokePath(svg, `M${x} 20 L${x} 44`, 2.0, true, 90 + i * 35, 28);
      }
      break;
    case "warm_window":
      strokePath(svg, "M14 14 L50 14 L50 50 L14 50 Z M32 14 L32 50 M14 32 L50 32", 2.0, false, 0, 180);
      fillDot(svg, 23, 23, 3.2, true);
      fillDot(svg, 41, 41, 3.2, true);
      strokePath(svg, "M22 44 Q28 38 34 44", 1.6, true, 170, 22);
      break;
    case "bridged_study":
      strokePath(svg, "M8 42 L44 42", 2.4, true, 0, 40);
      strokePath(svg, "M42 48 L42 20 L54 20 L54 48", 1.9, false, 90, 68);
      fillDot(svg, 48, 32, 3.5, true);
      hatchLines(svg, "M14 46 L22 46 M26 46 L34 46", 170);
      break;
    case "solid_bridge":
      strokePath(svg, "M10 38 Q32 18 54 38", 2.4, true, 0, 62);
      strokePath(svg, "M10 38 L54 38", 1.8, false, 90, 46);
      strokePath(svg, "M16 48 Q26 44 36 48 T52 46", 1.3, false, 150, 42);
      break;
    case "reed_path":
      strokePath(svg, "M10 48 L54 48", 1.6, false, 0, 48);
      strokePath(svg, "M18 48 L18 32 M28 48 L28 24 M38 48 L38 28 M48 48 L48 18", 2.1, true, 70, 96);
      fillDot(svg, 48, 16, 3.2, true);
      break;
    case "mapped_cave":
      strokeCircle(svg, 18, 22, 4.5, 1.8, true, 0);
      strokeCircle(svg, 34, 44, 4.5, 1.8, true, 60);
      strokeCircle(svg, 48, 26, 4.5, 1.8, true, 120);
      strokePath(svg, "M21 25 L32 40 M37 41 L46 30", 1.4, false, 150, 42);
      break;
    case "calm_tide":
      strokePath(svg, "M16 20 L48 20 M32 20 L32 42 M22 42 L42 42", 2.0, false, 0, 82);
      strokeCircle(svg, 20, 30, 5, 1.8, true, 100);
      strokeCircle(svg, 44, 30, 5, 1.8, true, 130);
      strokePath(svg, "M10 50 Q22 46 32 50 T54 50", 1.5, true, 170, 50);
      break;
    case "ferry_pier":
      strokePath(svg, "M8 46 L56 46", 1.6, false, 0, 48);
      strokePath(svg, "M18 40 L44 40 L48 32 L14 32 Z", 2.0, false, 60, 80);
      strokePath(svg, "M28 32 L28 18 L38 18 L38 32", 1.8, true, 130, 44);
      fillDot(svg, 46, 28, 3.0, true);
      break;
    case "shared_tea":
      strokePath(svg, "M14 48 L50 48", 1.8, false, 0, 40);
      strokePath(svg, "M16 44 L16 32 L28 32 L28 44 Z M36 44 L36 32 L48 32 L48 44 Z", 1.9, false, 70, 96);
      strokePath(svg, "M22 28 C20 22, 26 20, 24 14 M42 28 C40 22, 46 20, 44 14", 1.6, true, 140, 44);
      break;
    case "dawn_constellation":
      strokeCircle(svg, 32, 32, 8, 2.0, true, 0);
      strokeCircle(svg, 32, 32, 19, 1.4, true, 80);
      fillDot(svg, 32, 32, 3.2, true);
      fillDot(svg, 32, 13, 2.8, false);
      fillDot(svg, 48, 41, 2.8, true);
      fillDot(svg, 15, 39, 2.6, false);
      break;
  }
  return svg;
}

/** Safe DOM helpers — all dynamic text is assigned strictly via textContent. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: {
    className?: string;
    text?: string;
    id?: string;
    role?: string;
    ariaLabel?: string;
    ariaExpanded?: string;
    ariaPressed?: string;
    dataPage?: string;
    dataModal?: string;
    dataDensity?: string;
    title?: string;
    type?: string;
  },
  children?: readonly (Node | null | undefined)[],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs?.className) node.className = attrs.className;
  if (attrs?.id) node.id = attrs.id;
  if (attrs?.text !== undefined) node.textContent = attrs.text;
  if (attrs?.role) node.setAttribute("role", attrs.role);
  if (attrs?.ariaLabel) node.setAttribute("aria-label", attrs.ariaLabel);
  if (attrs?.ariaExpanded) node.setAttribute("aria-expanded", attrs.ariaExpanded);
  if (attrs?.ariaPressed) node.setAttribute("aria-pressed", attrs.ariaPressed);
  if (attrs?.dataPage) node.setAttribute("data-page", attrs.dataPage);
  if (attrs?.dataModal) node.setAttribute("data-modal", attrs.dataModal);
  if (attrs?.dataDensity) node.setAttribute("data-density", attrs.dataDensity);
  if (attrs?.title) node.title = attrs.title;
  if (attrs?.type && "type" in node) (node as HTMLButtonElement | HTMLInputElement).type = attrs.type;
  if (children) {
    for (const c of children) {
      if (c) node.appendChild(c);
    }
  }
  return node;
}

/** Creates a delicate minimalist lantern/menu corner glyph purely with DOM SVG APIs. */
export function createCornerGlyphSvg(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.45");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("aria-hidden", "true");

  const ring = document.createElementNS(ns, "circle");
  ring.setAttribute("cx", "12");
  ring.setAttribute("cy", "12");
  ring.setAttribute("r", "3.2");
  svg.appendChild(ring);

  const outer = document.createElementNS(ns, "circle");
  outer.setAttribute("cx", "12");
  outer.setAttribute("cy", "12");
  outer.setAttribute("r", "8.2");
  outer.setAttribute("stroke-dasharray", "2.2 4.2");
  svg.appendChild(outer);

  const dot = document.createElementNS(ns, "circle");
  dot.setAttribute("cx", "12");
  dot.setAttribute("cy", "12");
  dot.setAttribute("r", "0.9");
  dot.setAttribute("fill", "currentColor");
  svg.appendChild(dot);

  return svg;
}

export function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

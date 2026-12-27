/** Creates a typed HTML element safely using textContent and attributes only (never innerHTML). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | boolean | undefined>,
  ...children: Array<Node | string | null | undefined>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === false) continue;
      if (key === "class") node.className = String(value);
      else if (value === true) node.setAttribute(key, "");
      else node.setAttribute(key, value);
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Creates an SVG element safely without raw HTML string injection. */
export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string>,
  ...children: Array<SVGElement | string>
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  }
  for (const child of children) {
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

/** Copies plain text to clipboard with an execCommand fallback for non-secure local origins. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea fallback.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    area.style.pointerEvents = "none";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Creates an accessible copy-to-clipboard button with live confirmation feedback. */
export function makeCopyButton(
  textToCopy: string,
  idleLabel = "Copy prompt",
  className = "btn-copy",
): HTMLButtonElement {
  const button = el("button", { type: "button", class: className, "aria-live": "polite" }, idleLabel);
  let timer = 0;

  button.addEventListener("click", () => {
    void copyText(textToCopy).then((ok) => {
      window.clearTimeout(timer);
      button.textContent = ok ? "Copied" : "Copy failed";
      button.dataset.state = ok ? "copied" : "error";
      timer = window.setTimeout(() => {
        button.textContent = idleLabel;
        delete button.dataset.state;
      }, 2200);
    });
  });

  return button;
}

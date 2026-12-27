import { type ToolId, type ToolInfo, getTool } from "../content/tools.ts";
import { el, svgEl } from "./dom.ts";

export interface ToolModalController {
  element: HTMLElement;
  open: (tool: ToolInfo, trigger?: HTMLElement | null) => void;
  close: () => void;
  isOpen: () => boolean;
}

function buildExternalIcon(): SVGSVGElement {
  return svgEl(
    "svg",
    {
      viewBox: "0 0 16 16",
      width: "14",
      height: "14",
      class: "tool-modal-link-icon",
      "aria-hidden": "true",
    },
    svgEl("path", {
      d: "M6.5 3.5H3.5v9h9v-3M9.5 2.5h4v4M8 8l5.5-5.5",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  );
}

/** Creates an accessible, compact modal showing a tool's description, D20 usage, and verified external links. */
export function createToolModal(): ToolModalController {
  let activeTool: ToolInfo | null = null;
  let lastTrigger: HTMLElement | null = null;

  const kindBadge = el("span", { class: "tool-meta-pill is-kind" });
  const licenseBadge = el("span", { class: "tool-meta-pill" });
  const hardwareBadge = el("span", { class: "tool-meta-pill is-hw" });

  const closeBtn = el(
    "button",
    {
      type: "button",
      class: "tool-modal-close",
      "aria-label": "Close tool details",
    },
    "Close (Esc)",
  );

  const titleEl = el("h3", { class: "tool-modal-title", id: "tool-modal-title" });
  const skillEl = el("p", { class: "tool-modal-skill" });
  const descEl = el("p", { class: "tool-modal-desc", id: "tool-modal-desc" });
  const howUsedEl = el("p", { class: "tool-modal-usage" });
  const noteEl = el("p", { class: "tool-modal-note", hidden: true });

  const primaryLinkLabel = el("span", {});
  const primaryLink = el(
    "a",
    {
      class: "btn btn-primary btn-sm tool-modal-link",
      target: "_blank",
      rel: "noopener noreferrer",
    },
    primaryLinkLabel,
    buildExternalIcon(),
  );

  const secondaryLinkLabel = el("span", {});
  const secondaryLink = el(
    "a",
    {
      class: "btn btn-secondary btn-sm tool-modal-link",
      target: "_blank",
      rel: "noopener noreferrer",
      hidden: true,
    },
    secondaryLinkLabel,
    buildExternalIcon(),
  );

  const card = el(
    "div",
    { class: "tool-modal-card" },
    el(
      "div",
      { class: "tool-modal-top" },
      el("div", { class: "tool-modal-badges" }, kindBadge, licenseBadge, hardwareBadge),
      closeBtn,
    ),
    el("div", { class: "tool-modal-head" }, titleEl, skillEl),
    descEl,
    el(
      "div",
      { class: "tool-modal-section" },
      el("span", { class: "tool-modal-label" }, "How D20 uses it"),
      howUsedEl,
    ),
    noteEl,
    el("div", { class: "tool-modal-links" }, primaryLink, secondaryLink),
  );

  const backdrop = el(
    "div",
    {
      class: "tool-modal-backdrop",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "tool-modal-title",
      "aria-describedby": "tool-modal-desc",
      hidden: true,
    },
    card,
  );

  const getFocusables = (): HTMLElement[] => {
    const items: HTMLElement[] = [closeBtn, primaryLink];
    if (!secondaryLink.hidden) items.push(secondaryLink);
    return items;
  };

  const close = (): void => {
    if (!activeTool) return;
    activeTool = null;
    backdrop.hidden = true;
    document.body.classList.remove("no-scroll");
    const restoreTarget = lastTrigger;
    lastTrigger = null;
    if (restoreTarget && typeof restoreTarget.focus === "function") {
      restoreTarget.focus();
    }
  };

  const open = (tool: ToolInfo, trigger?: HTMLElement | null): void => {
    activeTool = tool;
    const activeEl =
      typeof HTMLElement !== "undefined" && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    lastTrigger = trigger ?? activeEl;

    kindBadge.textContent = tool.kind;
    licenseBadge.textContent = tool.license;
    hardwareBadge.textContent = tool.hardware;
    titleEl.textContent = tool.name;
    skillEl.textContent = `D20 skill: ${tool.skill}`;
    descEl.textContent = tool.description;
    howUsedEl.textContent = tool.howUsed;

    if (tool.note) {
      noteEl.textContent = tool.note;
      noteEl.hidden = false;
    } else {
      noteEl.textContent = "";
      noteEl.hidden = true;
    }

    primaryLink.href = tool.url;
    primaryLinkLabel.textContent = tool.urlLabel;

    if (tool.secondaryUrl && tool.secondaryUrlLabel) {
      secondaryLink.href = tool.secondaryUrl;
      secondaryLinkLabel.textContent = tool.secondaryUrlLabel;
      secondaryLink.hidden = false;
    } else {
      secondaryLink.removeAttribute("href");
      secondaryLinkLabel.textContent = "";
      secondaryLink.hidden = true;
    }

    backdrop.hidden = false;
    document.body.classList.add("no-scroll");
    closeBtn.focus();
  };

  closeBtn.addEventListener("click", close);
  backdrop.addEventListener("click", (ev) => {
    if (ev.target === backdrop) close();
  });

  window.addEventListener("keydown", (ev) => {
    if (!activeTool) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      close();
      return;
    }
    if (ev.key === "Tab") {
      const focusables = getFocusables();
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;
      if (ev.shiftKey) {
        if (active === first || !focusables.includes(active as HTMLElement)) {
          ev.preventDefault();
          last.focus();
        }
      } else if (active === last || !focusables.includes(active as HTMLElement)) {
        ev.preventDefault();
        first.focus();
      }
    }
  });

  return {
    element: backdrop,
    open,
    close,
    isOpen: () => activeTool !== null,
  };
}

/** Creates a clickable tool pill button that opens the tool info modal on click or keyboard activation. */
export function makeToolPill(
  toolId: ToolId,
  openToolModal: (tool: ToolInfo, trigger?: HTMLElement | null) => void,
  variant: "default" | "compact" = "default",
): HTMLButtonElement {
  const tool = getTool(toolId);
  const btn = el(
    "button",
    {
      type: "button",
      class: variant === "compact" ? "tool-pill tool-pill-compact" : "tool-pill",
      "data-tool-id": tool.id,
      "aria-haspopup": "dialog",
      "aria-label": `${tool.name} — view description and links`,
    },
    el("span", { class: "tool-pill-name" }, tool.name),
    el("span", { class: "tool-pill-hint", "aria-hidden": "true" }, "i"),
  );
  btn.addEventListener("click", () => openToolModal(tool, btn));
  return btn;
}

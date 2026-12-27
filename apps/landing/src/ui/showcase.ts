import {
  SHOWCASE_CATEGORIES,
  SHOWCASE_SCREENS,
  type ShowcaseCategoryId,
  type ShowcaseScreen,
} from "../content/showcase.ts";
import { getTool, type ToolInfo } from "../content/tools.ts";
import { el } from "./dom.ts";
import { makeToolPill } from "./tool-modal.ts";

export type OpenToolModal = (tool: ToolInfo, trigger?: HTMLElement | null) => void;

function buildShowcaseCard(screen: ShowcaseScreen, openToolModal: OpenToolModal): HTMLElement {
  const pins: HTMLButtonElement[] = [];
  const rows: HTMLLIElement[] = [];

  const setActive = (index: number | null): void => {
    pins.forEach((pin, i) => {
      pin.classList.toggle("is-highlighted", index === i);
    });
    rows.forEach((row, i) => {
      row.classList.toggle("is-highlighted", index === i);
    });
  };

  screen.annotations.forEach((ann, idx) => {
    const tool = getTool(ann.toolId);
    const num = String(idx + 1);

    const pin = el(
      "button",
      {
        type: "button",
        class: `showcase-pin align-${ann.align}`,
        "data-tool-id": ann.toolId,
        "aria-haspopup": "dialog",
        "aria-label": `${num}. ${tool.name} — ${ann.feature}. Open tool details`,
      },
      el("span", { class: "showcase-pin-num", "aria-hidden": "true" }, num),
      el("span", { class: "showcase-pin-tag" }, tool.name),
    );
    pin.style.setProperty("--pin-x", `${ann.x}%`);
    pin.style.setProperty("--pin-y", `${ann.y}%`);
    pin.addEventListener("mouseenter", () => setActive(idx));
    pin.addEventListener("mouseleave", () => setActive(null));
    pin.addEventListener("focus", () => setActive(idx));
    pin.addEventListener("blur", () => setActive(null));
    pin.addEventListener("click", () => openToolModal(tool, pin));
    pins.push(pin);

    const row = el(
      "li",
      { class: "showcase-feature-item" },
      el("span", { class: "showcase-feature-num", "aria-hidden": "true" }, num),
      el(
        "div",
        { class: "showcase-feature-copy" },
        el(
          "div",
          { class: "showcase-feature-head" },
          el("strong", { class: "showcase-feature-title" }, ann.feature),
          makeToolPill(ann.toolId, openToolModal, "compact"),
        ),
        el("p", { class: "showcase-feature-detail" }, ann.detail),
      ),
    );
    row.addEventListener("mouseenter", () => setActive(idx));
    row.addEventListener("mouseleave", () => setActive(null));
    rows.push(row);
  });

  const badgeClass =
    screen.sourceKind === "real-capture" ? "showcase-source-badge is-real" : "showcase-source-badge is-concept";

  return el(
    "article",
    { class: "showcase-card", "data-showcase-category": screen.category },
    el(
      "div",
      { class: "showcase-card-head" },
      el(
        "div",
        { class: "showcase-card-meta" },
        el("span", { class: "showcase-category-label" }, screen.categoryLabel),
        el("span", { class: badgeClass }, screen.sourceBadge),
      ),
      el("h3", { class: "showcase-card-title" }, screen.title),
      el("p", { class: "showcase-card-summary" }, screen.summary),
    ),
    el(
      "div",
      { class: "showcase-body" },
      el(
        "figure",
        { class: "showcase-stage" },
        el(
          "div",
          { class: "showcase-canvas" },
          el("img", {
            class: "showcase-img",
            src: screen.imageSrc,
            alt: screen.imageAlt,
            width: "1280",
            height: "720",
            loading: "lazy",
            decoding: "async",
          }),
          el("div", { class: "showcase-pins-layer" }, ...pins),
        ),
        el("figcaption", { class: "showcase-provenance" }, screen.sourceNote),
      ),
      el(
        "div",
        { class: "showcase-legend" },
        el("p", { class: "showcase-legend-heading" }, "Labelled features by tool — click any pin or pill:"),
        el("ol", { class: "showcase-features" }, ...rows),
      ),
    ),
  );
}

export function buildLibraryShowcaseSection(openToolModal: OpenToolModal): HTMLElement {
  let activeCategory: ShowcaseCategoryId = "all";
  const listEl = el("div", { class: "showcase-stack" });
  const filterButtons: HTMLButtonElement[] = [];

  const renderScreens = (category: ShowcaseCategoryId): void => {
    activeCategory = category;
    listEl.replaceChildren();
    const filtered =
      category === "all" ? SHOWCASE_SCREENS : SHOWCASE_SCREENS.filter((s) => s.category === category);
    for (const screen of filtered) {
      listEl.append(buildShowcaseCard(screen, openToolModal));
    }
    filterButtons.forEach((btn) => {
      const match = btn.dataset.category === activeCategory;
      btn.classList.toggle("is-active", match);
      btn.setAttribute("aria-pressed", String(match));
    });
  };

  const filterBar = el("div", { class: "filter-bar", role: "group", "aria-label": "Filter library showcase by category" });
  for (const cat of SHOWCASE_CATEGORIES) {
    const btn = el("button", { type: "button", class: "filter-btn", "data-category": cat.id }, cat.label);
    btn.addEventListener("click", () => renderScreens(cat.id));
    filterButtons.push(btn);
    filterBar.append(btn);
  }
  renderScreens("all");

  const provenanceKey = el(
    "div",
    { class: "showcase-key" },
    el(
      "div",
      { class: "showcase-key-item" },
      el("span", { class: "showcase-source-badge is-real" }, "Real In-Game Capture"),
      el(
        "span",
        {},
        "Captured directly from playable D20 games in this repo — labels cover only libraries that actually run in those builds.",
      ),
    ),
    el(
      "div",
      { class: "showcase-key-item" },
      el("span", { class: "showcase-source-badge is-concept" }, "Illustrative Concept Mockup"),
      el(
        "span",
        {},
        "AI-generated concept scenes illustrating what D20's other third-party library categories power — clearly marked as illustrative, not raw tool output.",
      ),
    ),
  );

  return el(
    "section",
    { class: "section section-alt", id: "showcase" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "3RD-PARTY LIBRARY SHOWCASE · ANNOTATED BY TOOL"),
        el("h2", { class: "section-title" }, "Visual breakdown of D20's third-party libraries by category"),
        el(
          "p",
          { class: "section-desc" },
          "Seven annotated game screens mapping specific visual and functional features to the open-source libraries in zotoio/D20 that power them. Click any numbered marker on a screen or any tool pill in the breakdown to inspect licence, hardware, and links.",
        ),
      ),
      provenanceKey,
      filterBar,
      listEl,
    ),
  );
}

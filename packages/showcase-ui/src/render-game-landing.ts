import type { GameManifest } from "@demos/hosting/browser";
import { GAME_PLAY_PATH, studioGuideUrl } from "@demos/hosting/browser";
import { gameAccentColors } from "./content/palette.ts";
import { AAA_PROMPT_FOOTNOTE } from "./content/studio-snippet.ts";
import { TOOL_CATALOG, type ToolId, type ToolInfo } from "./content/tools.ts";
import { el, makeCopyButton, svgEl } from "./ui/dom.ts";
import { createToolModal, makeToolPill } from "./ui/tool-modal.ts";

export interface GameShowcaseView {
  manifest: GameManifest;
  pluginVersion: string;
  baseDomain: string;
}

interface RelativeVideo {
  id: string;
  title: string;
  duration: string;
  caption: string;
  src: string;
  poster: string;
}

interface RelativeScreenshot {
  src: string;
  alt: string;
  caption: string;
}

type OpenToolModal = (tool: ToolInfo, trigger?: HTMLElement | null) => void;

interface VideoController {
  register: (video: HTMLVideoElement) => void;
  pauseOthers: (active: HTMLVideoElement) => void;
}

function buildPlayIcon(): SVGSVGElement {
  return svgEl(
    "svg",
    { viewBox: "0 0 24 24", width: "26", height: "26", class: "play-badge-icon", "aria-hidden": "true" },
    svgEl("polygon", { points: "8,5 20,12 8,19", fill: "currentColor" }),
  );
}

function buildD20Mark(): SVGSVGElement {
  return svgEl(
    "svg",
    { viewBox: "0 0 64 64", width: "36", height: "36", class: "brand-mark", "aria-hidden": "true" },
    svgEl("polygon", {
      points: "32,4 56,18 56,46 32,60 8,46 8,18",
      fill: "var(--bg-elevated)",
      stroke: "var(--accent-gold)",
      "stroke-width": "2.4",
      "stroke-linejoin": "round",
    }),
    svgEl("polygon", {
      points: "32,4 50,25 14,25",
      fill: "var(--accent-gold-soft)",
      stroke: "var(--accent-gold)",
      "stroke-width": "1.4",
      "stroke-linejoin": "round",
    }),
    svgEl("polygon", {
      points: "14,25 50,25 32,53",
      fill: "var(--accent-teal-soft)",
      stroke: "var(--accent-teal)",
      "stroke-width": "1.5",
      "stroke-linejoin": "round",
    }),
    svgEl("line", { x1: "8", y1: "18", x2: "14", y2: "25", stroke: "var(--accent-gold)", "stroke-width": "1.3" }),
    svgEl("line", { x1: "56", y1: "18", x2: "50", y2: "25", stroke: "var(--accent-gold)", "stroke-width": "1.3" }),
    svgEl("line", { x1: "8", y1: "46", x2: "32", y2: "53", stroke: "var(--accent-teal)", "stroke-width": "1.3" }),
    svgEl("line", { x1: "56", y1: "46", x2: "32", y2: "53", stroke: "var(--accent-teal)", "stroke-width": "1.3" }),
    svgEl(
      "text",
      {
        x: "32",
        y: "39",
        "text-anchor": "middle",
        fill: "var(--ink-primary)",
        "font-family": "'IBM Plex Mono', monospace",
        "font-size": "13",
        "font-weight": "700",
      },
      "20",
    ),
  );
}

function createVideoController(): VideoController {
  const videos = new Set<HTMLVideoElement>();
  const pauseOthers = (active: HTMLVideoElement): void => {
    for (const v of videos) {
      if (v !== active && !v.paused) v.pause();
    }
  };
  return {
    register(video) {
      videos.add(video);
      video.addEventListener("play", () => pauseOthers(video));
    },
    pauseOthers,
  };
}

function startVideoWithSound(video: HTMLVideoElement, src: string): Promise<void> {
  if (video.getAttribute("src") !== src) video.setAttribute("src", src);
  video.muted = false;
  video.volume = 1;
  return video.play() ?? Promise.resolve();
}

function relAsset(relativePath: string): string {
  return `./${relativePath.replace(/^\.\//, "")}`;
}

function currentGuideHref(baseDomain: string): string {
  return studioGuideUrl(baseDomain, {
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    port: window.location.port,
  });
}

function buildLightbox(gameTitle: string): {
  element: HTMLElement;
  open: (shots: readonly RelativeScreenshot[], index: number, trigger?: HTMLElement | null) => void;
} {
  let shots: readonly RelativeScreenshot[] = [];
  let index = 0;
  let openState = false;
  let lastTrigger: HTMLElement | null = null;
  const img = el("img", { class: "lightbox-img", alt: "" });
  const titleEl = el("span", { class: "lightbox-game" }, gameTitle);
  const counterEl = el("span", { class: "lightbox-counter" });
  const captionEl = el("p", { class: "lightbox-caption" });
  const prevBtn = el("button", { type: "button", class: "lightbox-nav", "aria-label": "Previous screenshot" }, "← Prev");
  const nextBtn = el("button", { type: "button", class: "lightbox-nav", "aria-label": "Next screenshot" }, "Next →");
  const closeBtn = el("button", { type: "button", class: "lightbox-close", "aria-label": "Close lightbox" }, "Close (Esc)");

  const dialog = el(
    "div",
    { class: "lightbox", role: "dialog", "aria-modal": "true", "aria-label": "Screenshot viewer", hidden: true },
    el(
      "div",
      { class: "lightbox-card" },
      el("div", { class: "lightbox-bar" }, el("div", { class: "lightbox-meta" }, titleEl, counterEl), closeBtn),
      el("figure", { class: "lightbox-stage" }, img, el("figcaption", {}, captionEl)),
      el("div", { class: "lightbox-actions" }, prevBtn, nextBtn),
    ),
  );

  const sync = (): void => {
    const shot = shots[index];
    if (!shot) return;
    img.src = shot.src;
    img.alt = shot.alt;
    captionEl.textContent = shot.caption;
    counterEl.textContent = `${index + 1} / ${shots.length}`;
  };

  const close = (): void => {
    if (!openState) return;
    openState = false;
    dialog.hidden = true;
    document.body.classList.remove("no-scroll");
    const target = lastTrigger;
    lastTrigger = null;
    if (target && typeof target.focus === "function") target.focus();
  };

  const step = (delta: number): void => {
    if (!openState || shots.length === 0) return;
    index = (index + delta + shots.length) % shots.length;
    sync();
  };

  prevBtn.addEventListener("click", () => step(-1));
  nextBtn.addEventListener("click", () => step(1));
  closeBtn.addEventListener("click", close);
  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) close();
  });

  window.addEventListener("keydown", (ev) => {
    if (!openState) return;
    if (ev.key === "Escape") close();
    else if (ev.key === "ArrowLeft") step(-1);
    else if (ev.key === "ArrowRight") step(1);
  });

  return {
    element: dialog,
    open(nextShots, startIndex, trigger) {
      shots = nextShots;
      index = startIndex;
      openState = true;
      lastTrigger = trigger ?? null;
      sync();
      dialog.hidden = false;
      document.body.classList.add("no-scroll");
      closeBtn.focus();
    },
  };
}

function buildHeader(view: GameShowcaseView): HTMLElement {
  const guideHref = currentGuideHref(view.baseDomain);
  return el(
    "header",
    { class: "site-header" },
    el(
      "div",
      { class: "container header-inner" },
      el(
        "a",
        { class: "brand", href: guideHref },
        buildD20Mark(),
        el(
          "span",
          { class: "brand-text" },
          el("span", { class: "brand-title" }, view.manifest.title.toUpperCase()),
          el("span", { class: "brand-sub" }, `Built with D20 · ${view.manifest.studioVersion}`),
        ),
      ),
      el(
        "nav",
        { class: "header-nav", "aria-label": "Game showcase" },
        el("a", { href: "#film" }, "Film & Screens"),
        el("a", { href: "#stack" }, "OSS Stack"),
        el("a", { href: "#prompts" }, "Prompts"),
        el("a", { href: guideHref }, "D20 Guide"),
      ),
      el(
        "div",
        { class: "header-launch" },
        el("a", { class: "btn btn-primary btn-sm", href: `.${GAME_PLAY_PATH}` }, "Play Now →"),
      ),
    ),
  );
}

function buildHero(view: GameShowcaseView, videos: VideoController): HTMLElement {
  const m = view.manifest;
  const accents = gameAccentColors(m.accent, m.accentSecondary);
  const relativeVideos: RelativeVideo[] = m.videos.map((v) => ({
    ...v,
    src: relAsset(v.src),
    poster: relAsset(v.poster),
  }));
  const relativeShots: RelativeScreenshot[] = m.screenshots.map((s) => ({
    ...s,
    src: relAsset(s.src),
  }));

  const badges: HTMLElement[] = [
    el("span", { class: "pill pill-accent" }, m.genre),
    el("span", { class: "pill" }, m.studioVersion),
  ];
  if (m.status === "flagship") badges.unshift(el("span", { class: "pill pill-gold" }, "Early Example"));
  if (m.multiplayer) badges.push(el("span", { class: "pill pill-teal" }, "Online Multiplayer"));

  const theater = el("div", { class: "game-theater", id: "film" });
  const lightbox = buildLightbox(m.title);

  if (relativeVideos.length > 0) {
    let activeIdx = 0;
    let activeSrc = "";
    const videoEl = el("video", { class: "theater-video", playsinline: true, preload: "metadata" });
    videoEl.playsInline = true;
    videos.register(videoEl);
    const playOverlay = el(
      "button",
      { type: "button", class: "theater-play" },
      el("span", { class: "play-badge", "aria-hidden": "true" }, buildPlayIcon()),
    );
    const captionTitle = el("strong", { class: "theater-caption-title" });
    const captionDuration = el("span", { class: "theater-duration" });
    const captionBody = el("p", { class: "theater-caption-text" });
    const filmBtns: HTMLButtonElement[] = [];

    const setVideo = (idx: number): void => {
      const v = relativeVideos[idx];
      if (!v) return;
      activeIdx = idx;
      activeSrc = v.src;
      videoEl.pause();
      videoEl.controls = false;
      videoEl.poster = v.poster;
      videoEl.setAttribute("src", v.src);
      videoEl.load();
      playOverlay.hidden = false;
      playOverlay.setAttribute("aria-label", `Play ${m.title} ${v.title} (${v.duration})`);
      captionTitle.textContent = v.title;
      captionDuration.textContent = v.duration;
      captionBody.textContent = v.caption;
      filmBtns.forEach((b, i) => {
        b.classList.toggle("is-active", i === activeIdx);
        b.setAttribute("aria-pressed", String(i === activeIdx));
      });
    };

    playOverlay.addEventListener("click", () => {
      if (!activeSrc) return;
      playOverlay.hidden = true;
      videoEl.controls = true;
      videos.pauseOthers(videoEl);
      void startVideoWithSound(videoEl, activeSrc).catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (videoEl.error) {
          videoEl.controls = false;
          playOverlay.hidden = false;
        }
      });
      videoEl.focus({ preventScroll: true });
    });

    videoEl.addEventListener("play", () => {
      playOverlay.hidden = true;
      videoEl.controls = true;
    });

    videoEl.addEventListener("ended", () => {
      if (document.fullscreenElement === videoEl) return;
      videoEl.currentTime = 0;
      videoEl.controls = false;
      playOverlay.hidden = false;
    });

    if (relativeVideos.length > 1) {
      const switcher = el("div", { class: "video-switcher", role: "group", "aria-label": `${m.title} videos` });
      relativeVideos.forEach((v, idx) => {
        const b = el("button", { type: "button", class: "video-tab" }, `${v.title} (${v.duration})`);
        b.addEventListener("click", () => setVideo(idx));
        filmBtns.push(b);
        switcher.append(b);
      });
      theater.append(switcher);
    }

    setVideo(0);
    theater.append(
      el("div", { class: "video-frame" }, videoEl, playOverlay),
      el(
        "div",
        { class: "theater-caption" },
        el("div", { class: "theater-caption-head" }, captionTitle, captionDuration),
        captionBody,
      ),
    );
  }

  if (relativeShots.length > 0) {
    const gallery = el("div", { class: "screenshot-strip", role: "list", "aria-label": `${m.title} screenshots` });
    relativeShots.forEach((shot, idx) => {
      const thumb = el(
        "button",
        { type: "button", class: "shot-thumb", role: "listitem", "aria-label": `Open screenshot: ${shot.alt}` },
        el("img", { src: shot.src, alt: shot.alt, loading: "lazy" }),
        el("span", { class: "shot-caption" }, shot.caption),
      );
      thumb.addEventListener("click", () => lightbox.open(relativeShots, idx, thumb));
      gallery.append(thumb);
    });
    theater.append(gallery);
  }

  const highlights = el("ul", { class: "highlights-list" }, ...m.highlights.map((h) => el("li", {}, h)));

  const hero = el(
    "section",
    { class: "section game-showcase-hero", id: "top" },
    el(
      "div",
      { class: "container" },
      el("div", { class: "pill-row" }, ...badges),
      el("h1", { class: "section-title game-showcase-title" }, m.title),
      el("p", { class: "section-desc game-showcase-tagline" }, m.tagline),
      el("p", { class: "game-card-summary" }, m.summary),
      el(
        "div",
        { class: "hero-stage-actions game-showcase-actions" },
        el("a", { class: "btn btn-primary", href: `.${GAME_PLAY_PATH}` }, `Play ${m.title} in your browser →`),
        el("a", { class: "btn btn-ghost", href: currentGuideHref(view.baseDomain) }, "Back to D20 guide"),
      ),
      el(
        "div",
        { class: "game-card-body" },
        theater,
        el("div", { class: "game-card-side" }, highlights),
      ),
    ),
    lightbox.element,
  );
  hero.style.setProperty("--card-accent", accents.primary);
  hero.style.setProperty("--card-accent-soft", accents.primarySoft);
  hero.style.setProperty("--card-accent-edge", accents.primaryEdge);
  hero.style.setProperty("--card-accent-2", accents.secondary);
  return hero;
}

function buildStackSection(view: GameShowcaseView, openToolModal: OpenToolModal): HTMLElement {
  const m = view.manifest;
  const toolIds = m.showcaseToolIds ?? [];
  const pills = toolIds.flatMap((id) =>
    id in TOOL_CATALOG ? [makeToolPill(id as ToolId, openToolModal)] : [],
  );

  return el(
    "section",
    { class: "section section-alt", id: "stack" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "OPEN SOURCE & FREE TOOLS · CLICK ANY PILL"),
        el("h2", { class: "section-title" }, "How this game was built with D20"),
        el(
          "p",
          { class: "section-desc" },
          m.showcaseStory ??
            `${m.title} was authored with ${m.studioVersion} in the zotoio/D20-games monorepo. The stack below lists the OSS libraries and workflows this shipped build actually depends on.`,
        ),
      ),
      el("p", { class: "game-card-summary" }, `Plugin ${view.pluginVersion} on ${view.baseDomain} · released ${m.released}.`),
      el("div", { class: "tool-pill-row tool-pill-grid" }, ...pills),
    ),
  );
}

function buildPromptsSection(view: GameShowcaseView): HTMLElement {
  const m = view.manifest;
  const accents = gameAccentColors(m.accent, m.accentSecondary);
  const panel = el("div", { class: "prompts-panel" });

  // 1) starterPrompts → "Starter Prompt In This Vein" (intent-first, copyable)
  const starters = m.starterPrompts ?? [];
  if (starters.length > 0) {
    panel.append(
      el(
        "div",
        { class: "prompts-header" },
        el("h2", { class: "section-title" }, "Starter prompt in this vein"),
        el(
          "span",
          { class: "panel-sub" },
          "Intent only — D20 supplies frameworks, tools, and best practices",
        ),
      ),
    );
    for (const sp of starters) {
      panel.append(
        el(
          "article",
          { class: "prompt-card is-starter" },
          el(
            "div",
            { class: "prompt-meta" },
            el(
              "div",
              { class: "prompt-meta-left" },
              el("strong", { class: "prompt-label" }, sp.title),
              el("span", { class: "prompt-kind is-starter" }, "Starter · New builds"),
              sp.target ? el("span", { class: "prompt-model" }, sp.target) : null,
            ),
            makeCopyButton(sp.prompt, "Copy prompt"),
          ),
          el("blockquote", { class: "prompt-quote" }, sp.prompt),
        ),
      );
    }
  }

  // 2) prompts → "Prompts that built this example" (historical, archival)
  const historyHeadingTag = starters.length > 0 ? "h3" : "h2";
  const historyHeadingClass = starters.length > 0 ? "sub-heading showcase-prompts-sub" : "section-title";
  panel.append(
    el(
      "div",
      { class: starters.length > 0 ? "prompts-header showcase-prompts-divider" : "prompts-header" },
      el(historyHeadingTag, { class: historyHeadingClass }, "Prompts that built this example"),
      el(
        "span",
        { class: "panel-sub" },
        "Historical record — the prompt or brief that actually generated this build",
      ),
    ),
  );

  if (m.prompts.length === 0) {
    panel.append(el("p", { class: "empty-note" }, "No generation prompt recorded yet."));
  } else {
    let hasAaa = false;
    for (const p of m.prompts) {
      const mentionsAaa = /\bAAA\b/.test(p.label) || /\bAAA\b/.test(p.text);
      if (mentionsAaa) hasAaa = true;
      const displayLabel = mentionsAaa ? p.label.replace(/\bAAA\b/g, "AAA*") : p.label;
      const displayText = mentionsAaa ? p.text.replace(/\bAAA\b/g, "AAA*") : p.text;
      const kindBadge = el(
        "span",
        { class: p.kind === "verbatim" ? "prompt-kind is-verbatim" : "prompt-kind" },
        p.kind === "verbatim" ? "Verbatim Prompt" : "Approved Brief Summary",
      );
      panel.append(
        el(
          "article",
          { class: "prompt-card is-historical" },
          el(
            "div",
            { class: "prompt-meta" },
            el(
              "div",
              { class: "prompt-meta-left" },
              el("strong", { class: "prompt-label" }, displayLabel),
              kindBadge,
              el("span", { class: "prompt-model" }, `${p.model} · ${p.date}`),
            ),
            makeCopyButton(p.text, "Copy prompt"),
          ),
          el("blockquote", { class: "prompt-quote" }, displayText),
        ),
      );
    }
    if (hasAaa) panel.append(el("p", { class: "prompt-footnote" }, AAA_PROMPT_FOOTNOTE));
  }

  const extras: HTMLElement[] = [];
  if (m.photosensitivityNote) {
    extras.push(
      el(
        "p",
        { class: "comfort-note" },
        el("strong", {}, "Photosensitivity & Comfort: "),
        m.photosensitivityNote,
      ),
    );
  }
  if (m.controls.length > 0) {
    extras.push(
      el(
        "details",
        { class: "controls-drawer", open: true },
        el("summary", {}, `Controls (${m.controls.length} bindings)`),
        el(
          "dl",
          { class: "controls-grid" },
          ...m.controls.flatMap((c) => [
            el("div", { class: "control-row" }, el("dt", {}, c.keys), el("dd", {}, c.action)),
          ]),
        ),
      ),
    );
  }

  const section = el(
    "section",
    { class: "section", id: "prompts" },
    el("div", { class: "container game-showcase-prompts" }, panel, ...extras),
  );
  section.style.setProperty("--card-accent", accents.primary);
  section.style.setProperty("--card-accent-soft", accents.primarySoft);
  section.style.setProperty("--card-accent-edge", accents.primaryEdge);
  return section;
}

function buildFooter(view: GameShowcaseView): HTMLElement {
  const guideHref = currentGuideHref(view.baseDomain);
  return el(
    "footer",
    { class: "site-footer" },
    el(
      "div",
      { class: "container footer-grid" },
      el(
        "div",
        { class: "footer-brand" },
        el("div", { class: "brand" }, buildD20Mark(), el("span", { class: "brand-title" }, view.manifest.title)),
        el(
          "p",
          { class: "footer-note" },
          `Part of the D20 Open Game Studio showcase on ${view.baseDomain}. Play live at ${view.manifest.slug}.${view.baseDomain}${GAME_PLAY_PATH}`,
        ),
        el(
          "ul",
          { class: "footer-games" },
          el("li", {}, el("a", { href: guideHref }, "← D20 AI Game Creation Guide")),
          el("li", {}, el("a", { href: `.${GAME_PLAY_PATH}` }, `Play ${view.manifest.title} →`)),
        ),
      ),
    ),
  );
}

/** Renders a per-game showcase landing page (subdomain `/`) into `root`. */
export function renderGameLandingPage(root: HTMLElement, view: GameShowcaseView): void {
  const toolModal = createToolModal();
  const videos = createVideoController();
  root.replaceChildren(
    buildHeader(view),
    el("main", {}, buildHero(view, videos), buildStackSection(view, toolModal.open), buildPromptsSection(view)),
    buildFooter(view),
    toolModal.element,
  );
  document.title = `${view.manifest.title} · D20 Showcase`;
}

import {
  type PublicGameEntry,
  type PublicScreenshot,
  type SiteCatalog,
  gameLandingUrl,
  gamePlayUrl,
} from "@demos/hosting/browser";
import {
  type ToolInfo,
  createToolModal,
  el,
  gameAccentColors,
  makeCopyButton,
  makeToolPill,
  svgEl,
} from "@demos/showcase-ui";
import {
  AAA_PROMPT_FOOTNOTE,
  CLIENT_ECOSYSTEM,
  EIGHT_STAGES,
  HARDWARE_INTENT_CALLOUT,
  HERO_FEATURED_TOOLS,
  INSTALL_SNIPPETS,
  LOCAL_GPU_TOOLS,
  PLATFORM_ALTERNATIVES_NOTE,
  SECURITY_HOOKS,
  SKILL_CATEGORIES,
  STUDIO_METRICS,
  STUDIO_RULES,
  STUDIO_SKILLS,
  WORKFLOW_PRIMERS,
  type SkillCategory,
} from "../content/studio.ts";
import { buildLibraryShowcaseSection } from "./showcase.ts";
import { buildTreeGenSection } from "./treegen-demo.ts";

interface LightboxState {
  shots: readonly PublicScreenshot[];
  gameTitle: string;
  index: number;
}

interface VideoController {
  register: (video: HTMLVideoElement) => void;
  pauseOthers: (active: HTMLVideoElement) => void;
}

type OpenToolModal = (tool: ToolInfo, trigger?: HTMLElement | null) => void;

function buildPlayIcon(): SVGSVGElement {
  return svgEl(
    "svg",
    { viewBox: "0 0 24 24", width: "26", height: "26", class: "play-badge-icon", "aria-hidden": "true" },
    svgEl("polygon", { points: "8,5 20,12 8,19", fill: "currentColor" }),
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
  if (video.getAttribute("src") !== src) {
    video.setAttribute("src", src);
  }
  video.muted = false;
  video.volume = 1;
  return video.play() ?? Promise.resolve();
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

function loc(): { protocol: string; hostname: string; port: string } {
  return {
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    port: window.location.port,
  };
}

function playHref(slug: string, baseDomain: string): string {
  return gamePlayUrl(slug, baseDomain, loc());
}

function landingHref(slug: string, baseDomain: string): string {
  return gameLandingUrl(slug, baseDomain, loc());
}

function createLightbox(): {
  element: HTMLElement;
  open: (shots: readonly PublicScreenshot[], index: number, gameTitle: string, trigger?: HTMLElement | null) => void;
} {
  let state: LightboxState | null = null;
  let lastTrigger: HTMLElement | null = null;
  const img = el("img", { class: "lightbox-img", alt: "" });
  const titleEl = el("span", { class: "lightbox-game" });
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
    if (!state) return;
    const shot = state.shots[state.index];
    if (!shot) return;
    img.src = shot.src;
    img.alt = shot.alt;
    titleEl.textContent = state.gameTitle;
    counterEl.textContent = `${state.index + 1} / ${state.shots.length}`;
    captionEl.textContent = shot.caption;
  };

  const close = (): void => {
    state = null;
    dialog.hidden = true;
    document.body.classList.remove("no-scroll");
    const target = lastTrigger;
    lastTrigger = null;
    if (target && typeof target.focus === "function") target.focus();
  };

  const step = (delta: number): void => {
    if (!state || state.shots.length === 0) return;
    state.index = (state.index + delta + state.shots.length) % state.shots.length;
    sync();
  };

  prevBtn.addEventListener("click", () => step(-1));
  nextBtn.addEventListener("click", () => step(1));
  closeBtn.addEventListener("click", close);
  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) close();
  });
  window.addEventListener("keydown", (ev) => {
    if (!state) return;
    if (ev.key === "Escape") close();
    else if (ev.key === "ArrowLeft") step(-1);
    else if (ev.key === "ArrowRight") step(1);
  });

  return {
    element: dialog,
    open(shots, index, gameTitle, trigger) {
      state = { shots, index, gameTitle };
      lastTrigger = trigger ?? null;
      sync();
      dialog.hidden = false;
      document.body.classList.add("no-scroll");
      closeBtn.focus();
    },
  };
}

function buildHeader(catalog: SiteCatalog): HTMLElement {
  const quickLinks = catalog.games.map((g) =>
    el(
      "a",
      {
        class: "nav-game-pill",
        href: landingHref(g.slug, catalog.baseDomain),
        target: "_blank",
        rel: "noopener noreferrer",
      },
      g.title,
    ),
  );

  return el(
    "header",
    { class: "site-header" },
    el(
      "div",
      { class: "container header-inner" },
      el(
        "a",
        { class: "brand", href: "#top" },
        buildD20Mark(),
        el(
          "span",
          { class: "brand-text" },
          el("span", { class: "brand-title" }, "D20 GUIDE"),
          el("span", { class: "brand-sub" }, `AI Game Creation · D20 v${catalog.pluginVersion}`),
        ),
      ),
      el(
        "nav",
        { class: "header-nav", "aria-label": "Primary navigation" },
        el("a", { href: "#workflow" }, "Workflow"),
        el("a", { href: "#showcase" }, "Library Showcase"),
        el("a", { href: "#tools" }, "Tool Mashup"),
        el("a", { href: "#treegen" }, "TreeGen"),
        el("a", { href: "#examples" }, "Early Examples"),
        el("a", { href: "#guardrails" }, "Guardrails"),
      ),
      el("div", { class: "header-launch" }, ...quickLinks),
    ),
  );
}

function buildHeroExampleCard(
  game: PublicGameEntry,
  baseDomain: string,
  videos: VideoController,
  index: number,
): HTMLElement {
  const accents = gameAccentColors(game.accent, game.accentSecondary);
  const primaryVideo = game.videos[0] ?? null;
  const videoSrc = primaryVideo?.src ?? "";
  const posterSrc = primaryVideo?.poster ?? game.screenshots[0]?.src ?? "";

  const previewPoster = el("img", {
    class: "hero-stage-img",
    alt: `${game.title} preview`,
    src: posterSrc,
    width: "640",
    height: "360",
    // First card is above the fold; defer the rest so three posters stay cheap.
    loading: index === 0 ? "eager" : "lazy",
    decoding: "async",
    fetchpriority: index === 0 ? "high" : "low",
  });

  const previewVideo = el("video", {
    class: "hero-stage-video",
    controls: true,
    playsinline: true,
    // Defer network work until the visitor presses play (three inline films).
    preload: "none",
    hidden: true,
  });
  previewVideo.playsInline = true;
  if (primaryVideo) previewVideo.poster = primaryVideo.poster;
  videos.register(previewVideo);

  const previewPlayBtn = el(
    "button",
    {
      type: "button",
      class: "hero-stage-play",
      hidden: !primaryVideo,
      ...(primaryVideo
        ? {
            "aria-label": `Play ${game.title} ${primaryVideo.title} (${primaryVideo.duration})`,
          }
        : {}),
    },
    el("span", { class: "play-badge", "aria-hidden": "true" }, buildPlayIcon()),
  );

  const stageMedia = el(
    "div",
    { class: "hero-stage-media" },
    previewPoster,
    el("div", { class: "hero-stage-scrim" }),
    el(
      "div",
      { class: "hero-stage-overlay" },
      el("span", { class: "hero-stage-genre" }, `${game.genre} · Early Example`),
      el("h2", { class: "hero-stage-title" }, game.title),
    ),
    previewPlayBtn,
    previewVideo,
  );

  const stopHeroPreview = (): void => {
    stageMedia.classList.remove("is-playing");
    previewVideo.pause();
    previewVideo.hidden = true;
    previewPlayBtn.hidden = !primaryVideo;
  };

  previewPlayBtn.addEventListener("click", () => {
    if (!videoSrc) return;
    stageMedia.classList.add("is-playing");
    previewPlayBtn.hidden = true;
    previewVideo.hidden = false;
    videos.pauseOthers(previewVideo);
    void startVideoWithSound(previewVideo, videoSrc).catch((err: unknown) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (previewVideo.error) stopHeroPreview();
    });
    previewVideo.focus({ preventScroll: true });
  });

  previewVideo.addEventListener("ended", () => {
    if (document.fullscreenElement === previewVideo) return;
    previewVideo.currentTime = 0;
    stopHeroPreview();
  });

  const card = el(
    "article",
    {
      class: "hero-stage-card",
      role: "listitem",
      "aria-label": `${game.title} early example`,
    },
    stageMedia,
    el(
      "div",
      { class: "hero-stage-body" },
      el("p", { class: "hero-stage-tagline" }, game.tagline),
      el(
        "div",
        { class: "hero-stage-actions" },
        el(
          "a",
          {
            class: "btn btn-primary btn-sm",
            href: playHref(game.slug, baseDomain),
            target: "_blank",
            rel: "noopener noreferrer",
          },
          `Play ${game.title} →`,
        ),
        el("a", { class: "btn btn-ghost btn-sm", href: `#game-${game.slug}` }, "Prompts & Video"),
        el(
          "a",
          {
            class: "btn btn-ghost btn-sm",
            href: landingHref(game.slug, baseDomain),
            target: "_blank",
            rel: "noopener noreferrer",
          },
          "Showcase ↗",
        ),
      ),
    ),
  );

  card.style.setProperty("--card-accent", accents.primary);
  card.style.setProperty("--card-accent-soft", accents.primarySoft);
  card.style.setProperty("--card-accent-edge", accents.primaryEdge);
  return card;
}

function buildHero(catalog: SiteCatalog, videos: VideoController, openToolModal: OpenToolModal): HTMLElement {
  const games = catalog.games;

  const stats = [
    ...STUDIO_METRICS,
    { value: String(games.length), label: "Early Examples" },
  ].map((s) =>
    el(
      "div",
      { class: "metric-cell" },
      el("span", { class: "metric-value" }, s.value),
      el("span", { class: "metric-label" }, s.label),
    ),
  );

  const featuredToolsRow = el(
    "div",
    { class: "hero-tools" },
    el(
      "p",
      { class: "hero-tools-label" },
      "Experimental OSS & free stack — click any tool pill for details & links:",
    ),
    el(
      "div",
      { class: "tool-pill-row" },
      ...HERO_FEATURED_TOOLS.map((id) => makeToolPill(id, openToolModal)),
    ),
  );

  const intentCallout = el(
    "details",
    { class: "intent-callout" },
    el(
      "summary",
      { class: "intent-callout-summary" },
      el("span", { class: "intent-callout-badge" }, HARDWARE_INTENT_CALLOUT.badge),
      el("span", { class: "intent-callout-title" }, HARDWARE_INTENT_CALLOUT.summary),
      el("span", { class: "intent-callout-chevron", "aria-hidden": "true" }, "▾"),
    ),
    el(
      "div",
      { class: "intent-callout-body" },
      el("p", {}, HARDWARE_INTENT_CALLOUT.intro),
      el("p", {}, HARDWARE_INTENT_CALLOUT.diyIntro),
      el(
        "ul",
        { class: "intent-callout-examples" },
        ...HARDWARE_INTENT_CALLOUT.diyPoints.map((point) =>
          el(
            "li",
            {},
            el("strong", {}, `${point.label}: `),
            point.detail,
          ),
        ),
      ),
      el("p", {}, HARDWARE_INTENT_CALLOUT.outro),
    ),
  );

  const exampleCards = games.map((game, index) =>
    buildHeroExampleCard(game, catalog.baseDomain, videos, index),
  );

  return el(
    "section",
    { class: "hero", id: "top" },
    el(
      "div",
      { class: "container hero-stack" },
      el(
        "div",
        { class: "hero-copy" },
        el(
          "p",
          { class: "eyebrow" },
          `HANDS-ON AI GAME-DEV GUIDE · EXPERIMENTAL OSS MASHUP · D20 v${catalog.pluginVersion}`,
        ),
        el("h1", { class: "hero-title" }, "Get your hands dirty building games with AI & open-source tools."),
        el(
          "p",
          { class: "hero-lead" },
          "D20 (zotoio/D20) is an experimental mashup of 47 open-source and free tools packaged into 20 vendor-neutral skills — built for tinkerers who want to break things on their own hardware, experiment with LLM inference approaches and AI library combinations, and maybe contribute back to open source, but also kinda want a sugar hit to get started 🎆 This guide shows how to speed up going from a simple hook to a playable build.",
        ),
        el(
          "div",
          { class: "hero-ctas" },
          el("a", { class: "btn btn-primary", href: "#workflow" }, "See the 8-Stage Workflow"),
          el("a", { class: "btn btn-secondary", href: "#hero-examples" }, `Try ${games.length} Early Examples`),
        ),
      ),
      el(
        "div",
        { class: "hero-examples", id: "hero-examples" },
        el("p", { class: "hero-stage-kicker" }, "EARLY EXAMPLES BUILT WITH THIS GUIDE"),
        el(
          "div",
          { class: "hero-examples-grid", role: "list", "aria-label": "Early example games" },
          ...exampleCards,
        ),
      ),
      el(
        "div",
        { class: "hero-meta" },
        intentCallout,
        featuredToolsRow,
        el("div", { class: "metrics-strip" }, ...stats),
      ),
    ),
  );
}

function buildWorkflowSection(openToolModal: OpenToolModal): HTMLElement {
  const primerCards = WORKFLOW_PRIMERS.map((primer) => {
    const children: Array<HTMLElement | null> = [
      el("span", { class: "workflow-primer-kicker" }, primer.kicker),
      el("h3", { class: "workflow-primer-title" }, primer.title),
      el("p", { class: "workflow-primer-body" }, primer.body),
    ];

    if (primer.linkUrl && primer.linkLabel) {
      children.push(
        el(
          "div",
          { class: "workflow-primer-link-box" },
          el(
            "a",
            {
              class: "workflow-primer-link",
              href: primer.linkUrl,
              target: "_blank",
              rel: "noopener noreferrer",
            },
            primer.linkLabel,
          ),
          primer.linkDetail ? el("p", { class: "workflow-primer-link-detail" }, primer.linkDetail) : null,
        ),
      );
    }

    if (primer.tools && primer.tools.length > 0) {
      children.push(
        el(
          "div",
          { class: "tool-pill-row workflow-primer-tools" },
          ...primer.tools.map((id) => makeToolPill(id, openToolModal, "compact")),
        ),
      );
    }

    return el("article", { class: "workflow-primer-card" }, ...children);
  });

  const nodes = EIGHT_STAGES.map((stage) =>
    el(
      "li",
      { class: stage.checkpoint ? "stage-card has-gate" : "stage-card" },
      el(
        "div",
        { class: "stage-top" },
        el("span", { class: "stage-step" }, `STAGE 0${stage.step}`),
        stage.checkpoint ? el("span", { class: "stage-gate" }, stage.checkpoint) : null,
      ),
      el("h3", { class: "stage-name" }, stage.name),
      el("p", { class: "stage-outcome" }, stage.outcome),
      el(
        "div",
        { class: "stage-details" },
        el(
          "div",
          { class: "stage-detail-block is-why" },
          el("span", { class: "stage-detail-label" }, "Why it matters"),
          el("p", { class: "stage-detail-text" }, stage.why),
        ),
        el(
          "div",
          { class: "stage-detail-block is-thread" },
          el("span", { class: "stage-detail-label" }, "Context thread"),
          el("p", { class: "stage-detail-text" }, stage.thread),
        ),
      ),
      el(
        "div",
        { class: "tool-pill-row stage-tools" },
        ...stage.tools.map((id) => makeToolPill(id, openToolModal, "compact")),
      ),
    ),
  );

  return el(
    "section",
    { class: "section", id: "workflow" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "EXAMPLE WORKFLOW · FUN BEFORE POLISH"),
        el("h2", { class: "section-title" }, "An example 8-stage workflow D20 uses"),
        el(
          "p",
          { class: "section-desc" },
          "This is one example workflow D20 defaults to — threading your simple hook (the goal, or what goes wrong) from a one-sentence brief through grey boxes to a tested build. There may be better ways depending on what you want or how vibe-codey vs. structured you like to operate: stop after a one-shot prompt if it already nails your idea, or walk through the stages below when building something deeper. Click any tool pill to see how it fits.",
        ),
      ),
      el("div", { class: "workflow-primers" }, ...primerCards),
      el("ol", { class: "stages-grid" }, ...nodes),
    ),
  );
}

function buildToolMashupSection(openToolModal: OpenToolModal): HTMLElement {
  let activeCategory: SkillCategory = "all";
  const grid = el("div", { class: "skills-grid" });
  const filterButtons: HTMLButtonElement[] = [];

  const renderSkills = (category: SkillCategory): void => {
    activeCategory = category;
    grid.replaceChildren();
    const list = category === "all" ? STUDIO_SKILLS : STUDIO_SKILLS.filter((s) => s.category === category);
    for (const skill of list) {
      grid.append(
        el(
          "article",
          { class: "skill-card" },
          el(
            "div",
            { class: "skill-head" },
            el("code", { class: "skill-id" }, skill.id),
            el("span", { class: "skill-count" }, `${skill.tools.length} ${skill.tools.length === 1 ? "tool" : "tools"}`),
          ),
          el("p", { class: "skill-summary" }, skill.summary),
          el(
            "div",
            { class: "tool-pill-row skill-repos" },
            ...skill.tools.map((id) => makeToolPill(id, openToolModal, "compact")),
          ),
        ),
      );
    }
    filterButtons.forEach((btn) => {
      const match = btn.dataset.category === activeCategory;
      btn.classList.toggle("is-active", match);
      btn.setAttribute("aria-pressed", String(match));
    });
  };

  const filterBar = el("div", { class: "filter-bar", role: "group", "aria-label": "Filter D20 skills" });
  for (const cat of SKILL_CATEGORIES) {
    const btn = el("button", { type: "button", class: "filter-btn", "data-category": cat.id }, cat.label);
    btn.addEventListener("click", () => renderSkills(cat.id));
    filterButtons.push(btn);
    filterBar.append(btn);
  }
  renderSkills("all");

  const localGpuBox = el(
    "div",
    { class: "local-gpu-card" },
    el(
      "div",
      { class: "local-gpu-head" },
      el("span", { class: "local-gpu-badge" }, "Optional · NVIDIA GPU Hosts"),
      el("h3", { class: "sub-heading" }, "Local-GPU Asset & Audio Upstreams"),
      el(
        "p",
        { class: "sub-desc" },
        "Have a local GPU (e.g. RTX 4090)? D20's optional setup script pins these free open-weights image, 3D, rigging, voice, and SFX tools on loopback so you can generate assets without cloud subscriptions. Click any pill for licence and VRAM details.",
      ),
    ),
    el(
      "div",
      { class: "tool-pill-row" },
      ...LOCAL_GPU_TOOLS.map((id) => makeToolPill(id, openToolModal)),
    ),
  );

  const installGrid = el(
    "div",
    { class: "install-grid" },
    ...INSTALL_SNIPPETS.map((snippet) =>
      el(
        "article",
        { class: "install-card" },
        el(
          "div",
          { class: "install-head" },
          el(
            "div",
            {},
            el("h4", { class: "install-title" }, snippet.label),
            el("p", { class: "install-clients" }, snippet.clients),
          ),
          makeCopyButton(snippet.command, "Copy", "btn-copy btn-copy-sm"),
        ),
        el("pre", { class: "install-code" }, el("code", {}, snippet.command)),
      ),
    ),
  );

  return el(
    "section",
    { class: "section", id: "tools" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "EXPERIMENTAL OSS & FREE TOOL MASHUP · CLICK ANY PILL"),
        el("h2", { class: "section-title" }, "20 skills unifying 47 commit-pinned open-source tools"),
        el(
          "p",
          { class: "section-desc" },
          "D20 stitches together the best free and open-source game engines, physics solvers, audio synths, AI models, and packagers so your agent loads only the right specialist skill per phase. Click any tool pill to read what it does, how D20 uses it, and open its GitHub, Hugging Face, or official page.",
        ),
      ),
      el(
        "aside",
        { class: "platform-note-card", "aria-label": "Platform alternatives note" },
        el("strong", { class: "platform-note-title" }, PLATFORM_ALTERNATIVES_NOTE.heading),
        el("p", { class: "platform-note-body" }, PLATFORM_ALTERNATIVES_NOTE.body),
      ),
      filterBar,
      grid,
      el("div", { class: "sub-block" }, localGpuBox),
      el(
        "div",
        { class: "sub-block", id: "blood" },
        el("h3", { class: "sub-heading" }, "Blood and Bloodshot"),
        el(
          "p",
          { class: "sub-desc" },
          "Experimental and pre-alpha. Blood WebAssembly is a player opt-in and stays off unless the player turns it on. A failed load keeps the TypeScript path. Bloodshot is a code-first Blender alternative for props, GLB checks, short shots and foley. Shipped game assets were not replaced.",
        ),
        el(
          "div",
          { class: "blood-limits", "data-blood-limits": "" },
          el(
            "p",
            {},
            "Blood and Bloodshot are early releases from late December 2026. This page pins Blood v0.0.30 and Bloodshot 0.1.0 as of that time. Both are pre-alpha.",
          ),
          el(
            "ul",
            {},
            el("li", {}, "Bloodshot has no alpha-blend or glass."),
            el("li", {}, "Its Linux path tracer is CPU or WGSL only."),
            el("li", {}, "Its geometry and foliage look stylised or chunky next to Blender, which is why Blender stays the tool for hero close-ups."),
            el("li", {}, "Blood speedups are modest and depend on the kernel. TypeScript still ties or wins on some kernels."),
            el("li", {}, "This showcase shows what these versions can do. It is not their ceiling."),
          ),
        ),
        el(
          "div",
          { class: "tool-pill-row" },
          makeToolPill("blood", openToolModal),
          makeToolPill("bloodshot", openToolModal),
        ),
        el(
          "p",
          { class: "sub-desc" },
          "Same shipped kernels, timed on this device. Left is TypeScript. Right is Blood WASM. Each side steps 4096 Helios particles and regenerates an fbm terrain tile.",
        ),
        el(
          "div",
          { class: "blood-bench", "data-blood-bench": "" },
          el("p", { class: "blood-bench-status", "data-blood-status": "" }, "The benchmark starts when this section is on screen."),
          el(
            "div",
            { class: "blood-bench-grid" },
            el(
              "figure",
              { class: "blood-lane" },
              el("figcaption", {}, "TypeScript"),
              el("canvas", { class: "blood-canvas", "data-blood-ts": "", width: "640", height: "360", "aria-label": "TypeScript particles and terrain" }),
              el("p", { class: "blood-ms", "data-blood-ts-ms": "" }, "—"),
              el("canvas", { class: "blood-spark", "data-blood-ts-spark": "", width: "280", height: "36", "aria-hidden": "true" }),
            ),
            el(
              "figure",
              { class: "blood-lane" },
              el("figcaption", {}, "Blood WASM"),
              el("canvas", { class: "blood-canvas", "data-blood-wasm": "", width: "640", height: "360", "aria-label": "Blood WASM particles and terrain" }),
              el("p", { class: "blood-ms", "data-blood-wasm-ms": "" }, "—"),
              el("canvas", { class: "blood-spark", "data-blood-wasm-spark": "", width: "280", height: "36", "aria-hidden": "true" }),
            ),
          ),
          el("p", { class: "blood-speedup", "data-blood-speedup": "" }, "Waiting for a measurement"),
          el("p", { class: "blood-meta", "data-blood-meta": "" }, "WASM size and instantiate time appear after the module loads."),
          el(
            "p",
            { class: "blood-stone", "data-blood-stone": "" },
            "Stone impulse is the case where TypeScript can win. D20 only switches to Blood where Blood wins, and only as a player opt-in.",
          ),
        ),
        el(
          "div",
          { class: "bloodshot-reel", "data-bloodshot-reel": "" },
          el("img", {
            class: "bloodshot-poster",
            src: "./demos/bloodshot/poster.jpg",
            alt: "A frame from the D20 by Bloodshot reel",
            width: "1280",
            height: "720",
          }),
          el("video", {
            class: "bloodshot-video",
            playsinline: true,
            controls: true,
            preload: "none",
            hidden: true,
            poster: "./demos/bloodshot/poster.jpg",
          }),
          el("button", { type: "button", class: "bloodshot-play" }, "Play the reel"),
        ),
        el(
          "p",
          { class: "bloodshot-caption", "data-bloodshot-caption": "" },
          "Bloodshot 0.1.0, late December 2026. No alpha-blend or glass. On Linux the path tracer is CPU or WGSL. Geometry and foliage look stylised next to Blender.",
        ),
        el(
          "p",
          { class: "bloodshot-stats", "data-bloodshot-stats": "" },
          "This reel: 336 frames at 1920×1080 in 302.9 s, about 0.90 s/frame. Earlier intro comparison on the same machine: Blender about 8.2 s/frame, Bloodshot about 0.26 s/frame. Soundtrack mastered to −16.3 LUFS.",
        ),
        el("p", { class: "sub-desc" }, "Code to film. This is the island sculpt, the campfire plume and the title from the reel source."),
        el(
          "pre",
          { class: "install-code bloodshot-code" },
          el(
            "code",
            {},
            `let ops: Vec<bloodshot.SdfOp3D> = [
    .Sphere { center: v(0.0, -0.72, 0.0), radius: 1.62 },
    .Sphere { center: v(0.78, -0.42, 0.28), radius: 0.78 },
    .SmoothUnion { k: 0.26 },
    .Plane { point: v(0.0, -0.08, 0.0), normal: v(0.0, 1.0, 0.0) },
    .Subtract
]
stage.scene3d.plume(r.panel, bloodshot.Plume3D {
    base: v(-1.15, 0.34, 0.85), radius: 0.08, height: 0.55, age_s: age
    resolution: 40u32, radiance: v(12.0, 4.2, 0.7), soot: 0.22
})
stage.text(
    mut view, "title", "D20 × Bloodshot",
    bloodshot.AlignX.Center(480.0), bloodshot.AlignY.CapCenter(392.0),
stage.text(
    mut view, "subtitle", "code → film",
    bloodshot.AlignX.Center(480.0), bloodshot.AlignY.CapCenter(448.0),`,
          ),
        ),
      ),
      el(
        "div",
        { class: "sub-block" },
        el("h3", { class: "sub-heading" }, "Install in Any Agent Client"),
        el(
          "p",
          { class: "sub-desc" },
          `Vendor-neutral Agent Plugins v1.1.0 & Agent Skills compatible: ${CLIENT_ECOSYSTEM.join(" · ")}.`,
        ),
        installGrid,
      ),
    ),
  );
}

function buildGameCard(
  game: PublicGameEntry,
  baseDomain: string,
  openLightbox: (shots: readonly PublicScreenshot[], index: number, gameTitle: string, trigger?: HTMLElement | null) => void,
  videos: VideoController,
): HTMLElement {
  const accents = gameAccentColors(game.accent, game.accentSecondary);
  const url = playHref(game.slug, baseDomain);

  const badges: HTMLElement[] = [
    el("span", { class: "pill pill-accent" }, game.genre),
    el("span", { class: "pill" }, game.studioVersion),
  ];
  if (game.status === "flagship") badges.unshift(el("span", { class: "pill pill-gold" }, "Early Example"));
  if (game.multiplayer) badges.push(el("span", { class: "pill pill-teal" }, "Online Multiplayer"));

  // Video theater with optional multi-film switcher (preserves PR #10 sound playback)
  const theater = el("div", { class: "game-theater" });
  if (game.videos.length > 0) {
    let activeVideoIdx = 0;
    let activeSrc = "";
    const videoEl = el("video", {
      class: "theater-video",
      playsinline: true,
      preload: "metadata",
    });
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
      const v = game.videos[idx];
      if (!v) return;
      activeVideoIdx = idx;
      activeSrc = v.src;
      videoEl.pause();
      videoEl.controls = false;
      videoEl.poster = v.poster;
      videoEl.setAttribute("src", v.src);
      videoEl.load();
      playOverlay.hidden = false;
      playOverlay.setAttribute("aria-label", `Play ${game.title} ${v.title} (${v.duration})`);
      captionTitle.textContent = v.title;
      captionDuration.textContent = v.duration;
      captionBody.textContent = v.caption;
      filmBtns.forEach((b, i) => {
        b.classList.toggle("is-active", i === activeVideoIdx);
        b.setAttribute("aria-pressed", String(i === activeVideoIdx));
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

    if (game.videos.length > 1) {
      const switcher = el("div", { class: "video-switcher", role: "group", "aria-label": `${game.title} videos` });
      game.videos.forEach((v, idx) => {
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
      el("div", { class: "theater-caption" }, el("div", { class: "theater-caption-head" }, captionTitle, captionDuration), captionBody),
    );
  }

  // Screenshot gallery strip
  if (game.screenshots.length > 0) {
    const gallery = el("div", { class: "screenshot-strip", role: "list", "aria-label": `${game.title} screenshots` });
    game.screenshots.forEach((shot, idx) => {
      const thumb = el(
        "button",
        {
          type: "button",
          class: "shot-thumb",
          role: "listitem",
          "aria-label": `Open screenshot: ${shot.alt}`,
        },
        el("img", { src: shot.src, alt: shot.alt, loading: "lazy" }),
        el("span", { class: "shot-caption" }, shot.caption),
      );
      thumb.addEventListener("click", () => openLightbox(game.screenshots, idx, game.title, thumb));
      gallery.append(thumb);
    });
    theater.append(gallery);
  }

  // Starter prompts (intent for new users) + archival generation history
  const promptsPanel = el("div", { class: "prompts-panel" });

  if (game.starterPrompts.length > 0) {
    promptsPanel.append(
      el(
        "div",
        { class: "prompts-header" },
        el("h4", { class: "panel-heading" }, "Starter Prompt In This Vein"),
        el(
          "span",
          { class: "panel-sub" },
          "Intent only — D20 supplies frameworks, tools, and best practices",
        ),
      ),
    );
    for (const sp of game.starterPrompts) {
      promptsPanel.append(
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

  promptsPanel.append(
    el(
      "div",
      { class: "prompts-header" },
      el("h4", { class: "panel-heading" }, "Prompts That Built This Example"),
      el(
        "span",
        { class: "panel-sub" },
        "Historical record — the prompt or brief that actually generated this build",
      ),
    ),
  );

  if (game.prompts.length === 0) {
    promptsPanel.append(el("p", { class: "empty-note" }, "No generation prompt recorded in d20-game.json yet."));
  } else {
    let hasAaaMention = false;
    for (const p of game.prompts) {
      const mentionsAaa = /\bAAA\b/.test(p.label) || /\bAAA\b/.test(p.text);
      if (mentionsAaa) hasAaaMention = true;
      const displayLabel = mentionsAaa ? p.label.replace(/\bAAA\b/g, "AAA*") : p.label;
      const displayText = mentionsAaa ? p.text.replace(/\bAAA\b/g, "AAA*") : p.text;
      const kindBadge = el(
        "span",
        { class: p.kind === "verbatim" ? "prompt-kind is-verbatim" : "prompt-kind" },
        p.kind === "verbatim" ? "Verbatim Prompt" : "Approved Brief Summary",
      );
      promptsPanel.append(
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
    if (hasAaaMention) {
      promptsPanel.append(el("p", { class: "prompt-footnote" }, AAA_PROMPT_FOOTNOTE));
    }
  }

  const highlightsRow = el(
    "ul",
    { class: "highlights-list" },
    ...game.highlights.map((h) => el("li", {}, h)),
  );

  const extraNodes: HTMLElement[] = [highlightsRow];

  if (game.photosensitivityNote) {
    extraNodes.push(
      el(
        "p",
        { class: "comfort-note" },
        el("strong", {}, "Photosensitivity & Comfort: "),
        game.photosensitivityNote,
      ),
    );
  }

  if (game.controls.length > 0) {
    const controlsGrid = el(
      "dl",
      { class: "controls-grid" },
      ...game.controls.flatMap((c) => [
        el("div", { class: "control-row" }, el("dt", {}, c.keys), el("dd", {}, c.action)),
      ]),
    );
    extraNodes.push(
      el(
        "details",
        { class: "controls-drawer" },
        el("summary", {}, `Controls Reference (${game.controls.length} bindings)`),
        controlsGrid,
      ),
    );
  }

  const card = el(
    "article",
    { class: "game-card", id: `game-${game.slug}` },
    el(
      "div",
      { class: "game-card-head" },
      el(
        "div",
        { class: "game-card-title-group" },
        el("div", { class: "pill-row" }, ...badges),
        el("h3", { class: "game-card-title" }, game.title),
        el("p", { class: "game-card-tagline" }, game.tagline),
      ),
      el(
        "div",
        { class: "game-card-launch" },
        el(
          "a",
          {
            class: "btn btn-ghost btn-sm",
            href: landingHref(game.slug, baseDomain),
            target: "_blank",
            rel: "noopener noreferrer",
          },
          "Game showcase →",
        ),
        el(
          "a",
          {
            class: "btn btn-play",
            href: url,
            target: "_blank",
            rel: "noopener noreferrer",
          },
          `Play ${game.title} →`,
        ),
      ),
    ),
    el("p", { class: "game-card-summary" }, game.summary),
    el("div", { class: "game-card-body" }, theater, el("div", { class: "game-card-side" }, promptsPanel, ...extraNodes)),
  );

  card.style.setProperty("--card-accent", accents.primary);
  card.style.setProperty("--card-accent-soft", accents.primarySoft);
  card.style.setProperty("--card-accent-edge", accents.primaryEdge);
  card.style.setProperty("--card-accent-2", accents.secondary);
  return card;
}

function buildExamplesSection(
  catalog: SiteCatalog,
  openLightbox: (shots: readonly PublicScreenshot[], index: number, gameTitle: string, trigger?: HTMLElement | null) => void,
  videos: VideoController,
): HTMLElement {
  const jumpLinks = catalog.games.map((g) => {
    const accents = gameAccentColors(g.accent, g.accentSecondary);
    const link = el("a", { class: "jump-pill", href: `#game-${g.slug}` }, g.title);
    link.style.setProperty("--pill-dot", accents.primary);
    return link;
  });

  const cards = catalog.games.map((g) => buildGameCard(g, catalog.baseDomain, openLightbox, videos));

  return el(
    "section",
    { class: "section section-alt", id: "examples" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "EARLY EXAMPLES · BUILT WITH D20"),
        el("h2", { class: "section-title" }, "Early browser game examples made with this workflow"),
        el(
          "p",
          { class: "section-desc" },
          "These are early examples showing what intent-first prompts and iterative AI passes can produce. Watch each game's intro film, inspect screenshots, try a starter prompt in the same vein, or read the historical prompts that actually built each game — then click Play to try it live.",
        ),
        el("div", { class: "jump-bar" }, ...jumpLinks),
      ),
      el("div", { class: "games-stack" }, ...cards),
    ),
  );
}

function buildGuardrailsSection(): HTMLElement {
  const ruleCards = STUDIO_RULES.map((rule) =>
    el(
      "article",
      { class: "rule-card" },
      el("span", { class: "rule-num" }, rule.number),
      el("h3", { class: "rule-title" }, rule.title),
      el("p", { class: "rule-summary" }, rule.summary),
      el("p", { class: "rule-detail" }, rule.detail),
    ),
  );

  const hooksGrid = el(
    "div",
    { class: "hooks-grid" },
    ...SECURITY_HOOKS.map((h) =>
      el(
        "article",
        { class: "hook-card" },
        el("code", { class: "hook-event" }, h.event),
        el("h4", { class: "hook-title" }, h.title),
        el("p", { class: "hook-detail" }, h.detail),
      ),
    ),
  );

  return el(
    "section",
    { class: "section", id: "guardrails" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "STUDIO PRINCIPLES & SAFETY HOOKS"),
        el("h2", { class: "section-title" }, "Five standing rules & three automatic safety hooks"),
        el(
          "p",
          { class: "section-desc" },
          "D20 pairs creative studio standards — originality, real GPU intro films, adaptive harmonic music, and shared packages — with zero-dependency Node.js hooks that guard secrets, loopback servers, and package safety while your agent works.",
        ),
      ),
      el("div", { class: "rules-grid" }, ...ruleCards),
      el(
        "div",
        { class: "sub-block" },
        el("h3", { class: "sub-heading" }, "Portable Pure-Node Security Hooks"),
        hooksGrid,
      ),
    ),
  );
}

function buildFooter(catalog: SiteCatalog): HTMLElement {
  const exampleLinks = catalog.games.flatMap((g) => [
    el(
      "li",
      {},
      el(
        "a",
        { href: landingHref(g.slug, catalog.baseDomain), target: "_blank", rel: "noopener noreferrer" },
        `${g.title} showcase →`,
      ),
    ),
    el(
      "li",
      {},
      el(
        "a",
        { href: playHref(g.slug, catalog.baseDomain), target: "_blank", rel: "noopener noreferrer" },
        `Play ${g.title} →`,
      ),
    ),
  ]);

  const guideLinks = el(
    "ul",
    { class: "footer-nav-links" },
    el("li", {}, el("a", { href: "#workflow" }, "Example 8-Stage Workflow")),
    el("li", {}, el("a", { href: "#showcase" }, "3rd-Party Library Showcase")),
    el("li", {}, el("a", { href: "#tools" }, "20 Skills & 47 OSS Tools")),
    el("li", {}, el("a", { href: "#treegen" }, "TreeGen samples")),
    el("li", {}, el("a", { href: "#examples" }, "Early Game Examples")),
    el("li", {}, el("a", { href: "#guardrails" }, "Studio Rules & Security Hooks")),
    el(
      "li",
      {},
      el(
        "a",
        { href: "https://agent-plugins.org/specification", target: "_blank", rel: "noopener noreferrer" },
        "Agent Plugins v1.1.0 Spec ↗",
      ),
    ),
  );

  return el(
    "footer",
    { class: "site-footer" },
    el(
      "div",
      { class: "container footer-grid" },
      el(
        "div",
        { class: "footer-brand" },
        el("div", { class: "brand" }, buildD20Mark(), el("span", { class: "brand-title" }, "D20 · AI GAME CREATION GUIDE")),
        el(
          "p",
          { class: "footer-note" },
          `An experimental, hands-on mashup of open-source and free game-dev tools powered by zotoio/D20 v${catalog.pluginVersion} — built for tinkering on your own hardware, testing LLM inference and AI library combos, and contributing back to OSS.`,
        ),
        el("ul", { class: "footer-games" }, ...exampleLinks),
      ),
      el(
        "div",
        { class: "footer-col" },
        el("h3", { class: "footer-col-title" }, "Guide Sections"),
        guideLinks,
      ),
    ),
  );
}

/** Renders the complete D20 AI Game Creation Guide & Live Examples site into `root`. */
export function renderLandingPage(root: HTMLElement, catalog: SiteCatalog): void {
  const lightbox = createLightbox();
  const toolModal = createToolModal();
  const videos = createVideoController();
  root.replaceChildren(
    buildHeader(catalog),
    el(
      "main",
      {},
      buildHero(catalog, videos, toolModal.open),
      buildWorkflowSection(toolModal.open),
      buildLibraryShowcaseSection(toolModal.open),
      buildToolMashupSection(toolModal.open),
      buildTreeGenSection(),
      buildExamplesSection(catalog, lightbox.open, videos),
      buildGuardrailsSection(),
    ),
    buildFooter(catalog),
    lightbox.element,
    toolModal.element,
  );
}

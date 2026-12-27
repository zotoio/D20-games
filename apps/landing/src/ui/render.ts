import {
  type PublicGameEntry,
  type PublicScreenshot,
  type SiteCatalog,
  gamePlayUrl,
} from "@demos/hosting/browser";
import { COLOPHON_SWATCHES, gameAccentColors } from "../content/palette.ts";
import {
  CLIENT_ECOSYSTEM,
  EIGHT_STAGES,
  INSTALL_SNIPPETS,
  SECURITY_HOOKS,
  SKILL_CATEGORIES,
  STUDIO_METRICS,
  STUDIO_RULES,
  STUDIO_SKILLS,
  type SkillCategory,
} from "../content/studio.ts";
import { el, makeCopyButton, svgEl } from "./dom.ts";

interface LightboxState {
  shots: readonly PublicScreenshot[];
  gameTitle: string;
  index: number;
}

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

function playHref(slug: string, baseDomain: string): string {
  return gamePlayUrl(slug, baseDomain, {
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    port: window.location.port,
  });
}

function createLightbox(): {
  element: HTMLElement;
  open: (shots: readonly PublicScreenshot[], index: number, gameTitle: string) => void;
} {
  let state: LightboxState | null = null;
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
    open(shots, index, gameTitle) {
      state = { shots, index, gameTitle };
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
        href: playHref(g.slug, catalog.baseDomain),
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
          el("span", { class: "brand-title" }, "D20 STUDIO"),
          el("span", { class: "brand-sub" }, `Open Game Studio · v${catalog.pluginVersion}`),
        ),
      ),
      el(
        "nav",
        { class: "header-nav", "aria-label": "Primary navigation" },
        el("a", { href: "#games" }, "Playable Games"),
        el("a", { href: "#rules" }, "Studio Rules"),
        el("a", { href: "#workflow" }, "8 Stages"),
        el("a", { href: "#catalog" }, "44 Libraries"),
      ),
      el("div", { class: "header-launch" }, ...quickLinks),
    ),
  );
}

function buildHero(catalog: SiteCatalog, videos: VideoController): HTMLElement {
  const games = catalog.games;
  let activeIndex = -1;
  let activeVideoSrc = "";

  const previewPoster = el("img", { class: "hero-stage-img", alt: "" });
  const previewVideo = el("video", {
    class: "hero-stage-video",
    controls: true,
    playsinline: true,
    preload: "metadata",
    hidden: true,
  });
  previewVideo.playsInline = true;
  videos.register(previewVideo);

  const previewPlayBtn = el(
    "button",
    { type: "button", class: "hero-stage-play", hidden: true },
    el("span", { class: "play-badge", "aria-hidden": "true" }, buildPlayIcon()),
  );
  const previewBadge = el("span", { class: "hero-stage-genre" });
  const previewTitle = el("h2", { class: "hero-stage-title" });
  const previewTagline = el("p", { class: "hero-stage-tagline" });
  const previewHost = el("code", { class: "hero-stage-host" });
  const previewPlay = el(
    "a",
    { class: "btn btn-primary btn-sm", target: "_blank", rel: "noopener noreferrer" },
    "Play Now →",
  );
  const previewJump = el("a", { class: "btn btn-ghost btn-sm" }, "Watch & Prompts");
  const switcherButtons: HTMLButtonElement[] = [];

  const stageMedia = el(
    "div",
    { class: "hero-stage-media" },
    previewPoster,
    el("div", { class: "hero-stage-scrim" }),
    el("div", { class: "hero-stage-overlay" }, previewBadge, previewTitle),
    previewPlayBtn,
    previewVideo,
  );

  const stageCard = el(
    "div",
    { class: "hero-stage-card" },
    stageMedia,
    el(
      "div",
      { class: "hero-stage-body" },
      previewTagline,
      el("div", { class: "hero-stage-meta" }, previewHost),
      el("div", { class: "hero-stage-actions" }, previewPlay, previewJump),
    ),
  );

  const stopHeroPreview = (): void => {
    stageMedia.classList.remove("is-playing");
    previewVideo.pause();
    previewVideo.hidden = true;
    previewPlayBtn.hidden = activeVideoSrc === "";
  };

  previewPlayBtn.addEventListener("click", () => {
    if (!activeVideoSrc) return;
    stageMedia.classList.add("is-playing");
    previewPlayBtn.hidden = true;
    previewVideo.hidden = false;
    videos.pauseOthers(previewVideo);
    void startVideoWithSound(previewVideo, activeVideoSrc).catch((err: unknown) => {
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

  const selectFeatured = (index: number): void => {
    if (index === activeIndex) return;
    const game = games[index];
    if (!game) return;
    activeIndex = index;
    const accents = gameAccentColors(game.accent, game.accentSecondary);
    stageCard.style.setProperty("--card-accent", accents.primary);
    stageCard.style.setProperty("--card-accent-soft", accents.primarySoft);
    stageCard.style.setProperty("--card-accent-edge", accents.primaryEdge);

    const primaryVideo = game.videos[0] ?? null;
    activeVideoSrc = primaryVideo?.src ?? "";
    stopHeroPreview();

    const poster = primaryVideo?.poster ?? game.screenshots[0]?.src ?? "";
    previewPoster.src = poster;
    previewPoster.alt = `${game.title} preview`;

    if (primaryVideo) {
      previewPlayBtn.hidden = false;
      previewPlayBtn.setAttribute(
        "aria-label",
        `Play ${game.title} ${primaryVideo.title} (${primaryVideo.duration})`,
      );
      previewVideo.poster = primaryVideo.poster;
      previewVideo.setAttribute("src", primaryVideo.src);
      previewVideo.load();
    } else {
      previewPlayBtn.hidden = true;
      previewVideo.removeAttribute("poster");
      previewVideo.removeAttribute("src");
      previewVideo.load();
    }

    previewBadge.textContent = `${game.genre} · ${game.status === "flagship" ? "Flagship" : "Live"}`;
    previewTitle.textContent = game.title;
    previewTagline.textContent = game.tagline;
    previewHost.textContent = game.subdomain;
    previewPlay.href = playHref(game.slug, catalog.baseDomain);
    previewPlay.textContent = `Play ${game.title} →`;
    previewJump.href = `#game-${game.slug}`;

    switcherButtons.forEach((btn, i) => {
      btn.setAttribute("aria-pressed", String(i === activeIndex));
      btn.classList.toggle("is-active", i === activeIndex);
    });
  };

  for (let i = 0; i < games.length; i++) {
    const g = games[i]!;
    const btn = el("button", { type: "button", class: "hero-tab" }, g.title);
    btn.addEventListener("click", () => selectFeatured(i));
    switcherButtons.push(btn);
  }

  if (games.length > 0) selectFeatured(0);

  const stats = [
    { value: String(games.length), label: "Playable Games" },
    ...STUDIO_METRICS,
  ].map((s) =>
    el(
      "div",
      { class: "metric-cell" },
      el("span", { class: "metric-value" }, s.value),
      el("span", { class: "metric-label" }, s.label),
    ),
  );

  return el(
    "section",
    { class: "hero", id: "top" },
    el(
      "div",
      { class: "container hero-grid" },
      el(
        "div",
        { class: "hero-copy" },
        el("p", { class: "eyebrow" }, `OPEN GAME STUDIO · AGENT PLUGIN v${catalog.pluginVersion} · ${catalog.baseDomain.toUpperCase()}`),
        el("h1", { class: "hero-title" }, "From a single prompt to a playable world."),
        el(
          "p",
          { class: "hero-lead" },
          "D20 (zotoio/D20) is a vendor-neutral Agent Plugin that unifies 44 security-reviewed open-source engines, physics, AI, 4-pillar adaptive audio, and GPU intro capture across 16 cohesive skills. Every game below runs live in your browser on its own subdomain.",
        ),
        el(
          "div",
          { class: "hero-ctas" },
          el("a", { class: "btn btn-primary", href: "#games" }, `Explore ${games.length} Playable Games`),
          el("a", { class: "btn btn-secondary", href: "#workflow" }, "How D20 Builds Games"),
        ),
        el("div", { class: "metrics-strip" }, ...stats),
      ),
      el(
        "div",
        { class: "hero-stage" },
        el("div", { class: "hero-tabs", role: "group", "aria-label": "Featured games" }, ...switcherButtons),
        stageCard,
      ),
    ),
  );
}

function buildGameCard(
  game: PublicGameEntry,
  baseDomain: string,
  openLightbox: (shots: readonly PublicScreenshot[], index: number, gameTitle: string) => void,
  videos: VideoController,
): HTMLElement {
  const accents = gameAccentColors(game.accent, game.accentSecondary);
  const url = playHref(game.slug, baseDomain);

  const badges: HTMLElement[] = [
    el("span", { class: "pill pill-accent" }, game.genre),
    el("span", { class: "pill" }, game.studioVersion),
  ];
  if (game.status === "flagship") badges.unshift(el("span", { class: "pill pill-gold" }, "Flagship"));
  if (game.multiplayer) badges.push(el("span", { class: "pill pill-teal" }, "Online Multiplayer"));

  // Video theater with optional multi-film switcher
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
      thumb.addEventListener("click", () => openLightbox(game.screenshots, idx, game.title));
      gallery.append(thumb);
    });
    theater.append(gallery);
  }

  // Prompts column
  const promptsPanel = el("div", { class: "prompts-panel" });
  promptsPanel.append(
    el(
      "div",
      { class: "prompts-header" },
      el("h4", { class: "panel-heading" }, "Prompts That Built This Game"),
      el("span", { class: "panel-sub" }, "Click Copy to reuse or remix with D20"),
    ),
  );

  if (game.prompts.length === 0) {
    promptsPanel.append(el("p", { class: "empty-note" }, "No generation prompt recorded in d20-game.json yet."));
  } else {
    for (const p of game.prompts) {
      const kindBadge = el(
        "span",
        { class: p.kind === "verbatim" ? "prompt-kind is-verbatim" : "prompt-kind" },
        p.kind === "verbatim" ? "Verbatim Prompt" : "Approved Brief Summary",
      );
      promptsPanel.append(
        el(
          "article",
          { class: "prompt-card" },
          el(
            "div",
            { class: "prompt-meta" },
            el(
              "div",
              { class: "prompt-meta-left" },
              el("strong", { class: "prompt-label" }, p.label),
              kindBadge,
              el("span", { class: "prompt-model" }, `${p.model} · ${p.date}`),
            ),
            makeCopyButton(p.text, "Copy prompt"),
          ),
          el("blockquote", { class: "prompt-quote" }, p.text),
        ),
      );
    }
  }

  // Highlights & controls drawer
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
            class: "btn btn-play",
            href: url,
            target: "_blank",
            rel: "noopener noreferrer",
          },
          `Play ${game.title} →`,
        ),
        el("code", { class: "subdomain-chip" }, game.subdomain),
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

function buildGamesSection(
  catalog: SiteCatalog,
  openLightbox: (shots: readonly PublicScreenshot[], index: number, gameTitle: string) => void,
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
    { class: "section", id: "games" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "PLAYABLE MONOREPO SHOWCASE"),
        el("h2", { class: "section-title" }, "Play every game on its own subdomain"),
        el(
          "p",
          { class: "section-desc" },
          `Each title in zotoio/D20-games ships as a self-contained browser build at [game].${catalog.baseDomain} — complete with its intro film, screenshots, and the exact prompts that created it.`,
        ),
        el("div", { class: "jump-bar" }, ...jumpLinks),
      ),
      el("div", { class: "games-stack" }, ...cards),
    ),
  );
}

function buildRulesSection(): HTMLElement {
  const cards = STUDIO_RULES.map((rule) =>
    el(
      "article",
      { class: "rule-card" },
      el("span", { class: "rule-num" }, rule.number),
      el("h3", { class: "rule-title" }, rule.title),
      el("p", { class: "rule-summary" }, rule.summary),
      el("p", { class: "rule-detail" }, rule.detail),
    ),
  );

  return el(
    "section",
    { class: "section section-alt", id: "rules" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "D20 STUDIO PLUGIN · v1.1.0"),
        el("h2", { class: "section-title" }, "Four standing studio rules"),
        el(
          "p",
          { class: "section-desc" },
          "Every game produced with Open Game Studio enforces real GPU intro films, dynamic adaptive music, gameplay-synced harmonic audio, and shared workspace packages.",
        ),
      ),
      el("div", { class: "rules-grid" }, ...cards),
    ),
  );
}

function buildWorkflowSection(): HTMLElement {
  const nodes = EIGHT_STAGES.map((stage) =>
    el(
      "li",
      { class: stage.checkpoint ? "stage-card has-gate" : "stage-card" },
      el(
        "div",
        { class: "stage-top" },
        el("span", { class: "stage-step" }, `0${stage.step}`),
        stage.checkpoint ? el("span", { class: "stage-gate" }, stage.checkpoint) : null,
      ),
      el("h3", { class: "stage-name" }, stage.name),
      el("p", { class: "stage-outcome" }, stage.outcome),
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
        el("p", { class: "section-kicker" }, "FUN BEFORE POLISH"),
        el("h2", { class: "section-title" }, "Eight stages with human checkpoints"),
        el(
          "p",
          { class: "section-desc" },
          "New games start as flat grey boxes checked by bots over 40 random seeds. Art, shaders, and asset downloads wait until a real player plays three rounds and wants a fourth.",
        ),
      ),
      el("ol", { class: "stages-grid" }, ...nodes),
    ),
  );
}

function buildCatalogSection(): HTMLElement {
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
            el("span", { class: "skill-count" }, `${skill.repos.length} ${skill.repos.length === 1 ? "tool" : "tools"}`),
          ),
          el("p", { class: "skill-summary" }, skill.summary),
          el("div", { class: "skill-repos" }, ...skill.repos.map((r) => el("span", { class: "repo-chip" }, r))),
        ),
      );
    }
    filterButtons.forEach((btn) => {
      const match = btn.dataset.category === activeCategory;
      btn.classList.toggle("is-active", match);
      btn.setAttribute("aria-pressed", String(match));
    });
  };

  const filterBar = el("div", { class: "filter-bar", role: "group", "aria-label": "Filter studio skills" });
  for (const cat of SKILL_CATEGORIES) {
    const btn = el("button", { type: "button", class: "filter-btn", "data-category": cat.id }, cat.label);
    btn.addEventListener("click", () => renderSkills(cat.id));
    filterButtons.push(btn);
    filterBar.append(btn);
  }
  renderSkills("all");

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
          el("div", {}, el("h4", { class: "install-title" }, snippet.label), el("p", { class: "install-clients" }, snippet.clients)),
          makeCopyButton(snippet.command, "Copy", "btn-copy btn-copy-sm"),
        ),
        el("pre", { class: "install-code" }, el("code", {}, snippet.command)),
      ),
    ),
  );

  return el(
    "section",
    { class: "section section-alt", id: "catalog" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "COMMIT-PINNED SECURITY AUDIT"),
        el("h2", { class: "section-title" }, "16 cohesive skills across 44 open-source libraries"),
        el(
          "p",
          { class: "section-desc" },
          "Vendor-neutral Agent Plugins v1.1.0 architecture — load only the specialist skills needed per stage, backed by hardware probing, licence checks, and three pure-Node security hooks.",
        ),
      ),
      filterBar,
      grid,
      el(
        "div",
        { class: "sub-block" },
        el("h3", { class: "sub-heading" }, "Portable Pure-Node Security Hooks"),
        hooksGrid,
      ),
      el(
        "div",
        { class: "sub-block" },
        el("h3", { class: "sub-heading" }, "Vendor-Neutral Agent Installation"),
        el("div", { class: "clients-row" }, ...CLIENT_ECOSYSTEM.map((c) => el("span", { class: "client-pill" }, c))),
        installGrid,
      ),
    ),
  );
}

function buildFooter(catalog: SiteCatalog): HTMLElement {
  const swatches = COLOPHON_SWATCHES.map((s) => {
    const chip = el("span", { class: "swatch-chip" });
    chip.style.backgroundColor = s.hex;
    return el(
      "div",
      { class: "swatch-item" },
      chip,
      el(
        "div",
        { class: "swatch-meta" },
        el("strong", {}, s.label),
        el("code", {}, `${s.notation} · ${s.hex}`),
      ),
    );
  });

  const subdomainLinks = catalog.games.map((g) =>
    el(
      "li",
      {},
      el(
        "a",
        { href: playHref(g.slug, catalog.baseDomain), target: "_blank", rel: "noopener noreferrer" },
        g.title,
      ),
      el("code", {}, g.subdomain),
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
        el("div", { class: "brand" }, buildD20Mark(), el("span", { class: "brand-title" }, "D20 OPEN GAME STUDIO")),
        el(
          "p",
          { class: "footer-note" },
          `Hosted on ${catalog.baseDomain}. Built with zotoio/D20 v${catalog.pluginVersion} and zotoio/D20-games. Zero external trackers, self-hosted typography, and strict client-side schema validation.`,
        ),
        el("ul", { class: "footer-games" }, ...subdomainLinks),
      ),
      el(
        "div",
        { class: "colophon" },
        el("h3", { class: "colophon-title" }, "Munsell Colour Colophon"),
        el("p", { class: "colophon-desc" }, "Split-complementary harmony computed in CIELAB from 100-step Munsell notation via @demos/core."),
        el("div", { class: "swatch-grid" }, ...swatches),
      ),
    ),
  );
}

/** Renders the complete D20 Open Game Studio landing page into `root`. */
export function renderLandingPage(root: HTMLElement, catalog: SiteCatalog): void {
  const lightbox = createLightbox();
  const videos = createVideoController();
  root.replaceChildren(
    buildHeader(catalog),
    el(
      "main",
      {},
      buildHero(catalog, videos),
      buildGamesSection(catalog, lightbox.open, videos),
      buildRulesSection(),
      buildWorkflowSection(),
      buildCatalogSection(),
    ),
    buildFooter(catalog),
    lightbox.element,
  );
}

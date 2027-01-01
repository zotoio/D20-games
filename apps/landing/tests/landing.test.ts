import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { contrastRatio } from "@demos/core";
import type { SiteCatalog } from "@demos/hosting/browser";
import { ALL_TOOLS, PALETTE_BY_VAR, PALETTE_TOKENS, TOOL_CATALOG, gameAccentColors } from "@demos/showcase-ui";
import { describe, expect, it } from "vitest";
import { SHOWCASE_CATEGORIES, SHOWCASE_SCREENS } from "../src/content/showcase.ts";
import {
  EIGHT_STAGES,
  HERO_FEATURED_TOOLS,
  LOCAL_GPU_TOOLS,
  SECURITY_HOOKS,
  STUDIO_RULES,
  STUDIO_SKILLS,
  WORKFLOW_PRIMERS,
} from "../src/content/studio.ts";
import { renderLandingPage } from "../src/ui/render.ts";

describe("Munsell landing palette", () => {
  it("resolves every token to valid hex and maintains WCAG AA text contrast", () => {
    for (const token of PALETTE_TOKENS) {
      expect(token.hex).toMatch(/^#[0-9a-f]{6}$/);
    }

    const pairs: Array<[string, string, number]> = [
      ["--ink-primary", "--bg-void", 12],
      ["--ink-primary", "--bg-surface", 10],
      ["--ink-primary", "--bg-elevated", 9],
      ["--ink-secondary", "--bg-surface", 7],
      ["--ink-muted", "--bg-surface", 4.5],
      ["--ink-muted", "--bg-elevated", 4.5],
      ["--accent-gold", "--bg-void", 7],
      ["--accent-gold", "--bg-surface", 6],
      ["--accent-gold-ink", "--accent-gold", 7],
      ["--accent-teal", "--bg-surface", 5],
      ["--accent-coral", "--bg-surface", 4.5],
    ];

    for (const [fgVar, bgVar, minRatio] of pairs) {
      const fg = PALETTE_BY_VAR[fgVar]!.color;
      const bg = PALETTE_BY_VAR[bgVar]!.color;
      expect(contrastRatio(fg, bg), `${fgVar} on ${bgVar}`).toBeGreaterThanOrEqual(minRatio);
    }
  });

  it("computes per-game Munsell accents cleanly", () => {
    const aegis = gameAccentColors("5BG 6.8/8", "7.5YR 6.8/10");
    expect(aegis.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(aegis.primarySoft).toMatch(/^rgba\(/);
  });
});

describe("D20 Open Game Studio v1.1.0 guide & tool tables", () => {
  it("documents the workflow primers, 8 stages, 20 skills, 5 rules, and 3 hooks", () => {
    expect(WORKFLOW_PRIMERS).toHaveLength(2);
    expect(EIGHT_STAGES).toHaveLength(8);
    for (const stage of EIGHT_STAGES) {
      expect(stage.why.trim().length, `stage ${stage.step} why`).toBeGreaterThan(20);
      expect(stage.thread.trim().length, `stage ${stage.step} thread`).toBeGreaterThan(20);
    }
    expect(STUDIO_SKILLS).toHaveLength(20);
    expect(STUDIO_RULES).toHaveLength(5);
    expect(SECURITY_HOOKS).toHaveLength(3);
  });

  it("verifies every tool entry has valid metadata and HTTPS links", () => {
    expect(ALL_TOOLS.length).toBeGreaterThanOrEqual(47);
    for (const tool of ALL_TOOLS) {
      expect(tool.name.trim().length, tool.id).toBeGreaterThan(0);
      expect(tool.description.trim().length, tool.id).toBeGreaterThan(20);
      expect(tool.howUsed.trim().length, tool.id).toBeGreaterThan(20);
      expect(tool.license.trim().length, tool.id).toBeGreaterThan(0);
      expect(tool.hardware.trim().length, tool.id).toBeGreaterThan(0);
      expect(tool.url, tool.id).toMatch(/^https:\/\//);
      expect(tool.urlLabel.trim().length, tool.id).toBeGreaterThan(0);
      if (tool.secondaryUrl) {
        expect(tool.secondaryUrl, tool.id).toMatch(/^https:\/\//);
        expect(tool.secondaryUrlLabel?.trim().length, tool.id).toBeGreaterThan(0);
      }
    }

    const referencedIds = [
      ...HERO_FEATURED_TOOLS,
      ...WORKFLOW_PRIMERS.flatMap((p) => p.tools ?? []),
      ...EIGHT_STAGES.flatMap((s) => s.tools),
      ...SHOWCASE_SCREENS.flatMap((s) => s.annotations.map((a) => a.toolId)),
      ...STUDIO_SKILLS.flatMap((s) => s.tools),
      ...LOCAL_GPU_TOOLS,
    ];
    for (const id of referencedIds) {
      expect(TOOL_CATALOG[id], `Missing tool catalog entry for ${id}`).toBeDefined();
    }
  });

  it("verifies every 3rd-party library showcase screen has bundled webp media, valid coordinates, and honest provenance", async () => {
    expect(SHOWCASE_SCREENS.length).toBeGreaterThanOrEqual(7);
    const categoryIds = new Set(SHOWCASE_CATEGORIES.map((c) => c.id));
    const publicDir = path.resolve(import.meta.dirname, "../public");

    let realCount = 0;
    let conceptCount = 0;
    for (const screen of SHOWCASE_SCREENS) {
      expect(categoryIds.has(screen.category), `Unknown category ${screen.category}`).toBe(true);
      expect(screen.imageSrc).toMatch(/^\.\/showcase\/[a-z0-9-]+\.webp$/);
      expect(screen.sourceNote.trim().length, screen.id).toBeGreaterThan(30);
      expect(screen.annotations.length, screen.id).toBeGreaterThanOrEqual(3);

      if (screen.sourceKind === "real-capture") {
        realCount++;
        expect(screen.sourceBadge.toLowerCase()).toContain("real");
      } else {
        conceptCount++;
        expect(screen.sourceBadge.toLowerCase()).toContain("illustrative");
        expect(screen.sourceNote.toLowerCase()).toContain("not");
      }

      const filePath = path.join(publicDir, screen.imageSrc.slice(2));
      const buf = await readFile(filePath);
      expect(buf.byteLength, `Empty image ${screen.imageSrc}`).toBeGreaterThan(10_000);

      for (const ann of screen.annotations) {
        expect(TOOL_CATALOG[ann.toolId], `Missing showcase tool ${ann.toolId}`).toBeDefined();
        expect(ann.x).toBeGreaterThanOrEqual(5);
        expect(ann.x).toBeLessThanOrEqual(95);
        expect(ann.y).toBeGreaterThanOrEqual(5);
        expect(ann.y).toBeLessThanOrEqual(95);
      }
    }
    expect(realCount).toBeGreaterThanOrEqual(2);
    expect(conceptCount).toBeGreaterThanOrEqual(4);
  });
});

describe("DOM safety", () => {
  it("never uses innerHTML or outerHTML anywhere in apps/landing/src", async () => {
    const srcDir = path.resolve(import.meta.dirname, "../src");
    const files: string[] = [];
    async function walk(dir: string): Promise<void> {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.name.endsWith(".ts")) files.push(full);
      }
    }
    await walk(srcDir);
    expect(files.length).toBeGreaterThan(4);
    for (const file of files) {
      const text = await readFile(file, "utf8");
      expect(text, file).not.toMatch(/\.(?:innerHTML|outerHTML)\b/);
      expect(text, file).not.toMatch(/insertAdjacentHTML/);
    }
  });
});

interface FakeElement {
  tagName: string;
  className: string;
  textContent: string;
  hidden: boolean;
  controls: boolean;
  playsInline: boolean;
  muted: boolean;
  volume: number;
  paused: boolean;
  currentTime: number;
  poster: string;
  href: string;
  src: string;
  alt: string;
  error: null;
  playCalls: number;
  pauseCalls: number;
  loadCalls: number;
  focusCalls: number;
  attrs: Map<string, string>;
  dataset: Record<string, string>;
  children: Array<FakeElement | string>;
  listeners: Map<string, Array<(ev: unknown) => void>>;
  classList: {
    add: (...names: string[]) => void;
    remove: (...names: string[]) => void;
    toggle: (name: string, force?: boolean) => boolean;
    contains: (name: string) => boolean;
  };
  style: {
    backgroundColor: string;
    props: Map<string, string>;
    setProperty: (k: string, v: string) => void;
  };
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  append: (...nodes: Array<FakeElement | string>) => void;
  replaceChildren: (...nodes: Array<FakeElement | string>) => void;
  addEventListener: (type: string, fn: (ev: unknown) => void) => void;
  dispatch: (type: string, ev?: unknown) => void;
  play: () => Promise<void>;
  pause: () => void;
  load: () => void;
  focus: () => void;
}

function createFakeEnv() {
  const winListeners = new Map<string, Array<(ev: unknown) => void>>();
  let activeElement: FakeElement | null = null;

  function createFakeElement(tag: string): FakeElement {
    const classes = new Set<string>();
    const attrs = new Map<string, string>();
    const listeners = new Map<string, Array<(ev: unknown) => void>>();
    const props = new Map<string, string>();

    const node: FakeElement = {
      tagName: tag.toUpperCase(),
      get className() {
        return [...classes].join(" ");
      },
      set className(value: string) {
        classes.clear();
        for (const token of value.split(/\s+/).filter(Boolean)) classes.add(token);
      },
      textContent: "",
      hidden: false,
      controls: false,
      playsInline: false,
      muted: false,
      volume: 1,
      paused: true,
      currentTime: 0,
      poster: "",
      href: "",
      src: "",
      alt: "",
      error: null,
      playCalls: 0,
      pauseCalls: 0,
      loadCalls: 0,
      focusCalls: 0,
      attrs,
      dataset: {},
      children: [],
      listeners,
      classList: {
        add(...names: string[]) {
          for (const n of names) classes.add(n);
        },
        remove(...names: string[]) {
          for (const n of names) classes.delete(n);
        },
        toggle(name: string, force?: boolean) {
          if (force === undefined) {
            if (classes.has(name)) {
              classes.delete(name);
              return false;
            }
            classes.add(name);
            return true;
          }
          if (force) classes.add(name);
          else classes.delete(name);
          return force;
        },
        contains(name: string) {
          return classes.has(name);
        },
      },
      style: {
        backgroundColor: "",
        props,
        setProperty(k: string, v: string) {
          props.set(k, v);
        },
      },
      setAttribute(k: string, v: string) {
        attrs.set(k, v);
        if (k === "hidden") node.hidden = true;
        else if (k === "controls") node.controls = true;
        else if (k === "playsinline") node.playsInline = true;
        else if (k === "src") node.src = v;
        else if (k === "poster") node.poster = v;
        else if (k === "href") node.href = v;
        else if (k.startsWith("data-")) {
          const key = k.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
          node.dataset[key] = v;
        }
      },
      getAttribute(k: string) {
        return attrs.get(k) ?? null;
      },
      removeAttribute(k: string) {
        attrs.delete(k);
        if (k === "src") node.src = "";
        else if (k === "poster") node.poster = "";
        else if (k === "href") node.href = "";
        else if (k === "hidden") node.hidden = false;
        else if (k === "controls") node.controls = false;
      },
      append(...nodes) {
        node.children.push(...nodes);
      },
      replaceChildren(...nodes) {
        node.children = [...nodes];
      },
      addEventListener(type, fn) {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      dispatch(type, ev = { target: node }) {
        for (const fn of listeners.get(type) ?? []) fn(ev);
      },
      play() {
        node.playCalls++;
        node.paused = false;
        node.dispatch("play");
        return Promise.resolve();
      },
      pause() {
        node.pauseCalls++;
        node.paused = true;
      },
      load() {
        node.loadCalls++;
      },
      focus() {
        node.focusCalls++;
        activeElement = node;
      },
    };

    return node;
  }

  const fakeBody = createFakeElement("body");
  const fakeDoc = {
    body: fakeBody,
    fullscreenElement: null,
    get activeElement() {
      return activeElement;
    },
    createElement: (tag: string) => createFakeElement(tag),
    createElementNS: (_ns: string, tag: string) => createFakeElement(tag),
    createTextNode: (text: string) => text,
  };
  const fakeWin = {
    location: { protocol: "https:", hostname: "d20.zoto.io", port: "" },
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      const list = winListeners.get(type) ?? [];
      list.push(fn);
      winListeners.set(type, list);
    },
    dispatchKeydown: (key: string, shiftKey = false) => {
      let prevented = false;
      const ev = {
        key,
        shiftKey,
        preventDefault: () => {
          prevented = true;
        },
      };
      for (const fn of winListeners.get("keydown") ?? []) fn(ev);
      return prevented;
    },
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  };

  return { createFakeElement, fakeBody, fakeDoc, fakeWin };
}

function findAll(root: FakeElement, pred: (el: FakeElement) => boolean): FakeElement[] {
  const out: FakeElement[] = [];
  const visit = (node: FakeElement | string): void => {
    if (typeof node === "string") return;
    if (pred(node)) out.push(node);
    for (const child of node.children) visit(child);
  };
  visit(root);
  return out;
}

const SAMPLE_CATALOG: SiteCatalog = {
  schemaVersion: 1,
  baseDomain: "d20.zoto.io",
  studioName: "Open Game Studio (D20)",
  pluginVersion: "1.1.0",
  games: [
    {
      slug: "aegis-island",
      title: "Isle of Aegis",
      tagline: "Volcanic island FPS.",
      summary: "Summary.",
      genre: "Open-World Sci-Fi FPS",
      status: "flagship",
      released: "2026-12-24",
      order: 1,
      accent: "5BG 6.8/8",
      accentSecondary: "7.5YR 6.8/10",
      multiplayer: true,
      studioVersion: "D20 v1.1.0",
      subdomain: "aegis-island.d20.zoto.io",
      landingUrl: "https://aegis-island.d20.zoto.io/",
      playUrl: "https://aegis-island.d20.zoto.io/play/",
      highlights: ["Biomes"],
      controls: [],
      starterPrompts: [
        {
          id: "aegis-vein",
          title: "Occupied island uprising",
          target: "Open-world sci-fi FPS · browser",
          prompt:
            "/D20-inception\n\nI want an open-world sci-fi FPS on a volcanic island taken over by an AI. Mood: humid coasts. Goal: cut the relays and escape.",
        },
      ],
      prompts: [
        {
          label: "AAA visual upgrade",
          date: "2026-12-24",
          model: "gemini-4-neon (xhigh)",
          kind: "verbatim",
          text: "ok now improve all graphics fidelity at AAA studio quality",
        },
      ],
      videos: [
        {
          id: "gameplay-trailer",
          title: "Gameplay Trailer",
          duration: "1:34",
          caption: "Trailer.",
          src: "/media/aegis-island/video-gameplay-trailer-gameplay-trailer.mp4",
          poster: "/media/aegis-island/poster-gameplay-trailer-trailer-poster.jpg",
        },
      ],
      screenshots: [],
    },
    {
      slug: "helios-drift",
      title: "Helios Drift",
      tagline: "Sublight space sim.",
      summary: "Summary.",
      genre: "First-Person Space Sim",
      status: "playable",
      released: "2026-12-24",
      order: 2,
      accent: "2.5Y 7.8/9",
      accentSecondary: "5PB 6.5/9",
      multiplayer: false,
      studioVersion: "D20 v1.1.0",
      subdomain: "helios-drift.d20.zoto.io",
      landingUrl: "https://helios-drift.d20.zoto.io/",
      playUrl: "https://helios-drift.d20.zoto.io/play/",
      highlights: ["Ships"],
      controls: [],
      starterPrompts: [],
      prompts: [],
      videos: [
        {
          id: "intro",
          title: "Opening Intro Film",
          duration: "1:22",
          caption: "Intro.",
          src: "/media/helios-drift/video-intro-intro.mp4",
          poster: "/media/helios-drift/poster-intro-intro-poster.jpg",
        },
        {
          id: "gameplay-trailer",
          title: "Gameplay Trailer",
          duration: "1:12",
          caption: "Trailer.",
          src: "/media/helios-drift/video-gameplay-trailer-gameplay-trailer.mp4",
          poster: "/media/helios-drift/poster-gameplay-trailer-trailer-poster.jpg",
        },
      ],
      screenshots: [],
    },
    {
      slug: "prism-overdrive",
      title: "Prism Overdrive",
      tagline: "Psychedelic hover racer.",
      summary: "Summary.",
      genre: "Psychedelic Anti-Gravity Racer",
      status: "playable",
      released: "2026-12-26",
      order: 3,
      accent: "5RP 6.4/12",
      accentSecondary: "5BG 7.2/9",
      multiplayer: false,
      studioVersion: "D20 v1.1.0",
      subdomain: "prism-overdrive.d20.zoto.io",
      landingUrl: "https://prism-overdrive.d20.zoto.io/",
      playUrl: "https://prism-overdrive.d20.zoto.io/play/",
      highlights: ["Racer"],
      controls: [],
      starterPrompts: [],
      prompts: [],
      videos: [
        {
          id: "intro",
          title: "1080p60 Intro Film",
          duration: "1:17",
          caption: "Intro.",
          src: "/media/prism-overdrive/video-intro-prism-overdrive-intro.mp4",
          poster: "/media/prism-overdrive/poster-intro-prism-overdrive-poster.png",
        },
      ],
      screenshots: [],
    },
  ],
};

describe("main guide header overflow breakpoints", () => {
  it.each([
    "../../../packages/showcase-ui/src/styles/showcase.css",
    "../src/styles/main.css",
  ])("wraps the header and preserves navigation breakpoints in %s", async (file) => {
    const css = (await readFile(new URL(file, import.meta.url), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (selector: string): string => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return css.match(new RegExp(`(?:^|})\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    };
    expect(rule(".header-inner")).toMatch(/flex-wrap:\s*wrap/);
    expect(rule(".header-nav")).toMatch(/flex-wrap:\s*wrap/);
    expect(rule(".header-launch")).toMatch(/flex-wrap:\s*wrap/);
    expect(rule(".brand")).toMatch(/flex:\s*0 0 auto/);
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/\.brand/.test(m[1]!)) expect(m[2]).not.toMatch(/text-overflow|overflow:\s*hidden/);
    }

    const media: { query: string; body: string }[] = [];
    for (const m of css.matchAll(/@media\s*([^{]+)\{/g)) {
      const start = m.index! + m[0].length;
      let depth = 1;
      let end = start;
      while (end < css.length && depth > 0) {
        if (css[end] === "{") depth++;
        if (css[end] === "}") depth--;
        end++;
      }
      media.push({ query: m[1]!.trim(), body: css.slice(start, end - 1) });
    }
    const hiding = (selector: string) =>
      media.filter(({ body }) => [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some((r) => r[1]!.split(",").map((s) => s.trim()).includes(selector) && /display:\s*none/.test(r[2]!))).map((m) => m.query);
    expect(hiding(".header-launch")).toEqual(["(max-width: 1120px)"]);
    expect(hiding(".header-nav")).toEqual(["(max-width: 760px)"]);

    for (const selector of [".showcase-body", ".showcase-key", ".game-card-body", ".footer-grid", ".showcase-features", ".stages-grid", ".skills-grid", ".hooks-grid", ".install-grid"]) {
      const queries = media.filter(({ body }) => [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some((r) => r[1]!.split(",").map((s) => s.trim()).includes(selector))).map((m) => m.query);
      expect(queries, selector).toContain("(max-width: 1120px)");
      expect(queries.every((q) => q === "(max-width: 1120px)" || q === "(max-width: 760px)"), selector).toBe(true);
    }
  });
});

describe("TreeGen and Bloodshot landing demos", () => {
  it("keeps the viewer and the reel behind a poster until they are opened", () => {
    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;
    const { createFakeElement, fakeDoc, fakeWin } = createFakeEnv();
    Object.defineProperty(globalThis, "document", { value: fakeDoc, configurable: true });
    Object.defineProperty(globalThis, "window", { value: fakeWin, configurable: true });

    try {
      const root = createFakeElement("div");
      renderLandingPage(root as unknown as HTMLElement, SAMPLE_CATALOG);

      const treegen = findAll(root, (n) => n.getAttribute("id") === "treegen")[0]!;
      expect(treegen).toBeTruthy();
      expect(findAll(treegen, (n) => n.classList.contains("treegen-species"))).toHaveLength(3);
      const lod = findAll(treegen, (n) => n.getAttribute("data-treegen-lod") === "")[0]!;
      expect(lod.getAttribute("max")).toBe("2");
      const canvas = findAll(treegen, (n) => n.classList.contains("treegen-canvas"))[0]!;
      expect(canvas.tagName).toBe("CANVAS");
      const poster = findAll(treegen, (n) => n.classList.contains("treegen-poster"))[0]!;
      expect(poster.getAttribute("src")).toBe("./demos/treegen/aegis-coconut-palm/poster.jpg");

      const bench = findAll(root, (n) => n.getAttribute("data-blood-bench") === "")[0]!;
      expect(bench).toBeTruthy();
      expect(findAll(bench, (n) => n.tagName === "CANVAS")).toHaveLength(4);
      expect(findAll(root, (n) => n.classList.contains("blood-results"))).toHaveLength(0);
      const stone = findAll(bench, (n) => n.getAttribute("data-blood-stone") === "")[0]!;
      const stoneText = stone.children.filter((child) => typeof child === "string").join("");
      expect(stoneText).toContain("opt-in");
      const limits = findAll(root, (n) => n.getAttribute("data-blood-limits") === "")[0]!;
      const limitText = findAll(limits, () => true)
        .flatMap((n) => n.children.filter((child) => typeof child === "string"))
        .join(" ");
      expect(limitText).toContain("late December 2026");
      expect(limitText).toContain("alpha-blend");
      expect(limitText).toContain("not their ceiling");
      const caption = findAll(root, (n) => n.getAttribute("data-bloodshot-caption") === "")[0]!;
      const captionText = caption.children.filter((child) => typeof child === "string").join("");
      expect(captionText).toContain("Bloodshot 0.1.0");
      expect(TOOL_CATALOG.blood.description).toContain("late December 2026");
      expect(TOOL_CATALOG.bloodshot.description).toContain("hero close-ups");

      const reel = findAll(root, (n) => n.classList.contains("bloodshot-reel"))[0]!;
      const video = findAll(reel, (n) => n.tagName === "VIDEO")[0]!;
      expect(video.getAttribute("src")).toBeNull();
      expect(video.getAttribute("preload")).toBe("none");
      expect(findAll(reel, (n) => n.classList.contains("bloodshot-play"))).toHaveLength(1);
      const code = findAll(root, (n) => n.classList.contains("bloodshot-code"))[0]!;
      const snippet = findAll(code, (n) => n.tagName === "CODE")[0]!;
      const source = snippet.children.filter((child) => typeof child === "string").join("");
      expect(source).toContain("D20 × Bloodshot");
      expect(source).toContain(".SmoothUnion");
    } finally {
      Object.defineProperty(globalThis, "document", { value: prevDocument, configurable: true });
      Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
    }
  });
});

describe("landing hero and theater video playback", () => {
  it("renders three inline hero previews with deferred video src, sound on play, and pauses siblings", () => {
    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;
    const { createFakeElement, fakeDoc, fakeWin } = createFakeEnv();
    Object.defineProperty(globalThis, "document", { value: fakeDoc, configurable: true });
    Object.defineProperty(globalThis, "window", { value: fakeWin, configurable: true });

    try {
      const root = createFakeElement("div");
      renderLandingPage(root as unknown as HTMLElement, SAMPLE_CATALOG);

      expect(findAll(root, (n) => n.classList.contains("hero-tab"))).toHaveLength(0);
      expect(findAll(root, (n) => n.classList.contains("hero-tabs"))).toHaveLength(0);

      const heroCards = findAll(root, (n) => n.classList.contains("hero-stage-card"));
      const heroPlays = findAll(root, (n) => n.classList.contains("hero-stage-play"));
      const heroVideos = findAll(root, (n) => n.classList.contains("hero-stage-video"));
      const heroMedia = findAll(root, (n) => n.classList.contains("hero-stage-media"));
      const heroExamples = findAll(root, (n) => n.getAttribute("id") === "hero-examples")[0]!;

      expect(heroCards).toHaveLength(3);
      expect(heroPlays).toHaveLength(3);
      expect(heroVideos).toHaveLength(3);
      expect(heroMedia).toHaveLength(3);
      expect(heroExamples).toBeTruthy();

      const expectedSrcs = SAMPLE_CATALOG.games.map((g) => g.videos[0]!.src);
      for (let i = 0; i < heroVideos.length; i++) {
        expect(heroPlays[i]!.hidden).toBe(false);
        expect(heroVideos[i]!.hidden).toBe(true);
        expect(heroVideos[i]!.playsInline).toBe(true);
        expect(heroVideos[i]!.controls).toBe(true);
        expect(heroVideos[i]!.getAttribute("preload")).toBe("none");
        // Media stays off the network until the visitor presses play.
        expect(heroVideos[i]!.getAttribute("src")).toBeNull();
      }

      heroPlays[0]!.dispatch("click");
      expect(heroMedia[0]!.classList.contains("is-playing")).toBe(true);
      expect(heroPlays[0]!.hidden).toBe(true);
      expect(heroVideos[0]!.hidden).toBe(false);
      expect(heroVideos[0]!.paused).toBe(false);
      expect(heroVideos[0]!.muted).toBe(false);
      expect(heroVideos[0]!.volume).toBe(1);
      expect(heroVideos[0]!.getAttribute("src")).toBe(expectedSrcs[0]);

      heroPlays[1]!.dispatch("click");
      expect(heroVideos[1]!.paused).toBe(false);
      expect(heroVideos[1]!.getAttribute("src")).toBe(expectedSrcs[1]);
      expect(heroVideos[0]!.paused).toBe(true);

      heroPlays[2]!.dispatch("click");
      expect(heroVideos[2]!.paused).toBe(false);
      expect(heroVideos[2]!.getAttribute("src")).toBe(expectedSrcs[2]);
      expect(heroVideos[1]!.paused).toBe(true);

      const theaterPlayBtns = findAll(root, (n) => n.classList.contains("theater-play"));
      const theaterVideos = findAll(root, (n) => n.classList.contains("theater-video"));
      expect(theaterPlayBtns).toHaveLength(3);
      expect(theaterVideos).toHaveLength(3);

      theaterPlayBtns[0]!.dispatch("click");
      expect(theaterVideos[0]!.paused).toBe(false);
      expect(theaterVideos[0]!.muted).toBe(false);
      expect(theaterVideos[0]!.controls).toBe(true);
      expect(theaterPlayBtns[0]!.hidden).toBe(true);
      expect(heroVideos[2]!.paused).toBe(true);

      const heliosVideoTabs = findAll(root, (n) => n.classList.contains("video-tab"));
      expect(heliosVideoTabs).toHaveLength(2);
      heliosVideoTabs[1]!.dispatch("click");
      expect(theaterPlayBtns[1]!.hidden).toBe(false);
      expect(theaterVideos[1]!.getAttribute("src")).toBe(SAMPLE_CATALOG.games[1]!.videos[1]!.src);
      theaterPlayBtns[1]!.dispatch("click");
      expect(theaterVideos[1]!.paused).toBe(false);
      expect(theaterVideos[0]!.paused).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "document", { value: prevDocument, configurable: true });
      Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
    }
  });
});

describe("clickable tool pills and accessible tool modal", () => {
  it("makes every tool pill a button that opens the modal with verified links and keyboard navigation", () => {
    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;
    const { createFakeElement, fakeBody, fakeDoc, fakeWin } = createFakeEnv();
    Object.defineProperty(globalThis, "document", { value: fakeDoc, configurable: true });
    Object.defineProperty(globalThis, "window", { value: fakeWin, configurable: true });

    try {
      const root = createFakeElement("div");
      renderLandingPage(root as unknown as HTMLElement, SAMPLE_CATALOG);

      const toolPills = findAll(root, (n) => n.classList.contains("tool-pill"));
      expect(toolPills.length).toBeGreaterThan(60);

      for (const pill of toolPills) {
        expect(pill.tagName).toBe("BUTTON");
        expect(pill.getAttribute("type")).toBe("button");
        expect(pill.getAttribute("aria-haspopup")).toBe("dialog");
        const id = pill.dataset.toolId;
        expect(id && id in TOOL_CATALOG, `Unknown tool pill id: ${String(id)}`).toBe(true);
      }

      const modal = findAll(root, (n) => n.classList.contains("tool-modal-backdrop"))[0]!;
      const titleEl = findAll(modal, (n) => n.classList.contains("tool-modal-title"))[0]!;
      const descEl = findAll(modal, (n) => n.classList.contains("tool-modal-desc"))[0]!;
      const usageEl = findAll(modal, (n) => n.classList.contains("tool-modal-usage"))[0]!;
      const noteEl = findAll(modal, (n) => n.classList.contains("tool-modal-note"))[0]!;
      const closeBtn = findAll(modal, (n) => n.classList.contains("tool-modal-close"))[0]!;
      const links = findAll(modal, (n) => n.classList.contains("tool-modal-link"));
      const primaryLink = links[0]!;
      const secondaryLink = links[1]!;

      expect(modal.hidden).toBe(true);
      expect(modal.getAttribute("role")).toBe("dialog");
      expect(modal.getAttribute("aria-modal")).toBe("true");

      // Open a tool with both Hugging Face and GitHub links (Kokoro-82M)
      const kokoroPill = toolPills.find((p) => p.dataset.toolId === "kokoro")!;
      kokoroPill.dispatch("click");

      expect(modal.hidden).toBe(false);
      expect(fakeBody.classList.contains("no-scroll")).toBe(true);
      expect(titleEl.textContent).toBe("Kokoro-82M");
      expect(descEl.textContent).toContain("82M");
      expect(usageEl.textContent).toContain("Rigby2D");
      expect(noteEl.hidden).toBe(true);
      expect(primaryLink.href).toBe("https://huggingface.co/hexgrad/Kokoro-82M");
      expect(secondaryLink.hidden).toBe(false);
      expect(secondaryLink.href).toBe("https://github.com/hexgrad/kokoro");
      expect(fakeDoc.activeElement).toBe(closeBtn);

      // Tab wraps focus inside the modal cleanly
      secondaryLink.focus();
      expect(fakeWin.dispatchKeydown("Tab", false)).toBe(true);
      expect(fakeDoc.activeElement).toBe(closeBtn);

      // Shift+Tab from first focusable wraps to last focusable
      expect(fakeWin.dispatchKeydown("Tab", true)).toBe(true);
      expect(fakeDoc.activeElement).toBe(secondaryLink);

      // Escape closes modal and restores focus to the trigger pill
      expect(fakeWin.dispatchKeydown("Escape", false)).toBe(true);
      expect(modal.hidden).toBe(true);
      expect(fakeBody.classList.contains("no-scroll")).toBe(false);
      expect(fakeDoc.activeElement).toBe(kokoroPill);

      // Open a tool with a licence caveat note and verify backdrop click closes it
      const hyMotionPill = toolPills.find((p) => p.dataset.toolId === "hy-motion")!;
      hyMotionPill.dispatch("click");
      expect(modal.hidden).toBe(false);
      expect(titleEl.textContent).toBe("HY-Motion-1.0");
      expect(noteEl.hidden).toBe(false);
      expect(noteEl.textContent).toContain("EU, UK, and South Korea");

      modal.dispatch("click", { target: modal });
      expect(modal.hidden).toBe(true);
      expect(fakeDoc.activeElement).toBe(hyMotionPill);

      // Filter skills to Audio and verify re-rendered pills still open the modal
      const audioFilter = findAll(root, (n) => n.classList.contains("filter-btn")).find(
        (b) => b.dataset.category === "audio",
      )!;
      audioFilter.dispatch("click");
      const skillPills = findAll(
        findAll(root, (n) => n.classList.contains("skills-grid"))[0]!,
        (n) => n.classList.contains("tool-pill"),
      );
      expect(skillPills).toHaveLength(5);
      const jsfxrPill = skillPills.find((p) => p.dataset.toolId === "jsfxr")!;
      jsfxrPill.dispatch("click");
      expect(modal.hidden).toBe(false);
      expect(titleEl.textContent).toBe("jsfxr");
      expect(primaryLink.href).toBe("https://github.com/chr15m/jsfxr");
      expect(secondaryLink.hidden).toBe(true);

      // Verify AAA prompt asterisk & footnote, platform alternatives note, and zero hosting-mechanics chips
      const promptLabels = findAll(root, (n) => n.classList.contains("prompt-label"));
      const promptQuotes = findAll(root, (n) => n.classList.contains("prompt-quote"));
      const footnotes = findAll(root, (n) => n.classList.contains("prompt-footnote"));
      expect(promptLabels.some((n) => n.children.includes("AAA* visual upgrade"))).toBe(true);
      expect(promptQuotes.some((n) => n.children.some((c) => typeof c === "string" && c.includes("AAA* studio quality")))).toBe(true);
      expect(footnotes).toHaveLength(1);
      expect(footnotes[0]!.children.some((c) => typeof c === "string" && c.includes("doe$"))).toBe(true);

      expect(findAll(root, (n) => n.classList.contains("platform-note-card"))).toHaveLength(1);
      expect(findAll(root, (n) => n.classList.contains("subdomain-chip"))).toHaveLength(0);
      expect(findAll(root, (n) => n.classList.contains("hero-stage-host"))).toHaveLength(0);

      // Verify the "How D20 speeds up AI game creation" (#guide) section is removed
      // while per-game starter prompts, workflow primers, and all 8 stage cards remain
      const collectText = (node: FakeElement): string =>
        node.children.map((c) => (typeof c === "string" ? c : collectText(c))).join(" ");
      expect(findAll(root, (n) => n.getAttribute("id") === "guide")).toHaveLength(0);
      expect(collectText(root)).not.toContain("How D20 speeds up AI game creation");
      expect(findAll(root, (n) => n.classList.contains("guide-steps-grid"))).toHaveLength(0);
      expect(findAll(root, (n) => n.classList.contains("guide-step-card"))).toHaveLength(0);
      expect(findAll(root, (n) => n.classList.contains("speedup-grid"))).toHaveLength(0);
      expect(findAll(root, (n) => n.classList.contains("speedup-card"))).toHaveLength(0);
      expect(findAll(root, (n) => n.classList.contains("starter-grid"))).toHaveLength(0);
      expect(findAll(root, (n) => n.classList.contains("starter-card"))).toHaveLength(0);
      expect(
        findAll(root, (n) => n.classList.contains("prompt-card") && n.classList.contains("is-starter")),
      ).toHaveLength(1);
      expect(
        findAll(root, (n) => n.classList.contains("prompt-kind") && n.classList.contains("is-starter")).some(
          (n) => n.children.includes("Starter · New builds"),
        ),
      ).toBe(true);

      const sectionIds = new Set(findAll(root, (n) => n.getAttribute("id") !== null).map((n) => n.getAttribute("id")!));
      const hashLinks = findAll(root, (n) => n.tagName === "A" && n.href.startsWith("#"));
      expect(hashLinks.length).toBeGreaterThan(0);
      for (const link of hashLinks) {
        expect(link.href).not.toBe("#guide");
        expect(sectionIds.has(link.href.slice(1)), `Broken anchor link: ${link.href}`).toBe(true);
      }

      const primerLinks = findAll(root, (n) => n.classList.contains("workflow-primer-link"));
      expect(primerLinks).toHaveLength(1);
      expect(primerLinks[0]!.href).toBe("https://zotoio.github.io/zoto-agents/spec-system/index.html");

      const primerCards = findAll(root, (n) => n.classList.contains("workflow-primer-card"));
      expect(primerCards).toHaveLength(2);

      const stageCards = findAll(root, (n) => n.classList.contains("stage-card"));
      expect(stageCards).toHaveLength(8);
      for (const card of stageCards) {
        expect(findAll(card, (n) => n.classList.contains("is-why"))).toHaveLength(1);
        expect(findAll(card, (n) => n.classList.contains("is-thread"))).toHaveLength(1);
      }

      const specPill = toolPills.find((p) => p.dataset.toolId === "zoto-spec-system")!;
      specPill.dispatch("click");
      expect(modal.hidden).toBe(false);
      expect(titleEl.textContent).toBe("Zoto Spec System");
      expect(primaryLink.href).toBe("https://zotoio.github.io/zoto-agents/spec-system/index.html");

      // Verify expandable hardware & hands-on intent callout near the top of the page
      const intentCallouts = findAll(root, (n) => n.classList.contains("intent-callout"));
      expect(intentCallouts).toHaveLength(1);
      expect(intentCallouts[0]!.tagName).toBe("DETAILS");
      const intentBody = findAll(intentCallouts[0]!, (n) => n.classList.contains("intent-callout-body"))[0]!;
      const intentText = collectText(intentBody);
      expect(intentText).toContain("not required");
      expect(intentText).toContain("optional");
      expect(intentText).toContain("NVIDIA");
      expect(intentText).toContain("Linux");
      expect(intentText).toContain("own way");
      expect(intentText).toContain("already have");
      expect(intentText).toContain("DIY");
      expect(intentText).not.toMatch(/ComfyUI/i);
      expect(intentText).not.toMatch(/hosted equivalent/i);
      expect(intentText).not.toMatch(/you really need access/i);
      expect(findAll(intentBody, (n) => n.tagName === "LI")).toHaveLength(3);

      const heroLead = findAll(root, (n) => n.classList.contains("hero-lead"))[0]!;
      expect(collectText(heroLead)).toContain(
        "and maybe contribute back to open source, but also kinda want a sugar hit to get started 🎆 This guide shows how to speed up going from a simple hook to a playable build.",
      );

      // Verify 3rd-party library showcase section renders all categories, filters cleanly, and opens tool modal from pins
      const showcaseSection = findAll(root, (n) => n.getAttribute("id") === "showcase")[0]!;
      expect(findAll(showcaseSection, (n) => n.classList.contains("showcase-card"))).toHaveLength(
        SHOWCASE_SCREENS.length,
      );
      const showcasePins = findAll(showcaseSection, (n) => n.classList.contains("showcase-pin"));
      expect(showcasePins.length).toBeGreaterThanOrEqual(30);
      const ezTreePin = showcasePins.find((p) => p.dataset.toolId === "ez-tree")!;
      ezTreePin.dispatch("click");
      expect(modal.hidden).toBe(false);
      expect(titleEl.textContent).toBe("EZ-Tree");
      expect(fakeWin.dispatchKeydown("Escape", false)).toBe(true);
      expect(modal.hidden).toBe(true);

      const engines2dFilter = findAll(showcaseSection, (n) => n.classList.contains("filter-btn")).find(
        (b) => b.dataset.category === "engines-2d",
      )!;
      engines2dFilter.dispatch("click");
      expect(findAll(showcaseSection, (n) => n.classList.contains("showcase-card"))).toHaveLength(1);

      // Verify per-game showcase landing links (/) and playable build links (/play/)
      const allAnchors = findAll(root, (n) => n.tagName === "A");
      expect(allAnchors.some((a) => a.href === "https://aegis-island.d20.zoto.io/")).toBe(true);
      expect(allAnchors.some((a) => a.href === "https://aegis-island.d20.zoto.io/play/")).toBe(true);
      expect(allAnchors.some((a) => a.href === "https://helios-drift.d20.zoto.io/")).toBe(true);
      expect(allAnchors.some((a) => a.href === "https://helios-drift.d20.zoto.io/play/")).toBe(true);
      expect(allAnchors.some((a) => a.href === "https://prism-overdrive.d20.zoto.io/")).toBe(true);
      expect(allAnchors.some((a) => a.href === "https://prism-overdrive.d20.zoto.io/play/")).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "document", { value: prevDocument, configurable: true });
      Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
    }
  });
});

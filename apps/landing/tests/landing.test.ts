import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { contrastRatio } from "@demos/core";
import type { SiteCatalog } from "@demos/hosting/browser";
import { describe, expect, it } from "vitest";
import { COLOPHON_SWATCHES, PALETTE_BY_VAR, PALETTE_TOKENS, gameAccentColors } from "../src/content/palette.ts";
import { EIGHT_STAGES, SECURITY_HOOKS, STUDIO_RULES, STUDIO_SKILLS } from "../src/content/studio.ts";
import { renderLandingPage } from "../src/ui/render.ts";

describe("Munsell landing palette", () => {
  it("resolves every token to valid hex and maintains WCAG AA text contrast", () => {
    for (const token of PALETTE_TOKENS) {
      expect(token.hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(COLOPHON_SWATCHES).toHaveLength(6);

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

describe("D20 Open Game Studio v1.1.0 showcase tables", () => {
  it("documents all 4 studio rules, 8 stages, 16 skills, and 3 portable hooks", () => {
    expect(STUDIO_RULES).toHaveLength(4);
    expect(EIGHT_STAGES).toHaveLength(8);
    expect(STUDIO_SKILLS).toHaveLength(16);
    expect(SECURITY_HOOKS).toHaveLength(3);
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
    expect(files.length).toBeGreaterThan(3);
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
    focus() {},
  };

  return node;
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
      playUrl: "https://aegis-island.d20.zoto.io/",
      highlights: ["Biomes"],
      controls: [],
      prompts: [],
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
      playUrl: "https://helios-drift.d20.zoto.io/",
      highlights: ["Ships"],
      controls: [],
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
      playUrl: "https://prism-overdrive.d20.zoto.io/",
      highlights: ["Racer"],
      controls: [],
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

describe("landing hero and theater video playback", () => {
  it("plays each featured hero preview with sound, stops on tab switch, and pauses other videos", () => {
    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;
    const fakeBody = createFakeElement("body");
    const fakeDoc = {
      body: fakeBody,
      fullscreenElement: null,
      createElement: (tag: string) => createFakeElement(tag),
      createElementNS: (_ns: string, tag: string) => createFakeElement(tag),
      createTextNode: (text: string) => text,
    };
    const fakeWin = {
      location: { protocol: "https:", hostname: "d20.zoto.io", port: "" },
      addEventListener: () => {},
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    };
    Object.defineProperty(globalThis, "document", { value: fakeDoc, configurable: true });
    Object.defineProperty(globalThis, "window", { value: fakeWin, configurable: true });

    try {
      const root = createFakeElement("div");
      renderLandingPage(root as unknown as HTMLElement, SAMPLE_CATALOG);

      const heroTabs = findAll(root, (n) => n.classList.contains("hero-tab"));
      const heroPlay = findAll(root, (n) => n.classList.contains("hero-stage-play"))[0]!;
      const heroVideo = findAll(root, (n) => n.classList.contains("hero-stage-video"))[0]!;
      const heroMedia = findAll(root, (n) => n.classList.contains("hero-stage-media"))[0]!;

      expect(heroTabs).toHaveLength(3);
      expect(heroPlay.hidden).toBe(false);
      expect(heroVideo.hidden).toBe(true);
      expect(heroVideo.playsInline).toBe(true);
      expect(heroVideo.controls).toBe(true);

      // Play each of the 3 featured hero games in turn.
      const expectedSrcs = SAMPLE_CATALOG.games.map((g) => g.videos[0]!.src);
      for (let i = 0; i < heroTabs.length; i++) {
        if (i > 0) heroTabs[i]!.dispatch("click");
        expect(heroPlay.hidden).toBe(false);
        expect(heroVideo.hidden).toBe(true);
        expect(heroVideo.paused).toBe(true);
        expect(heroVideo.getAttribute("src")).toBe(expectedSrcs[i]);

        heroPlay.dispatch("click");
        expect(heroMedia.classList.contains("is-playing")).toBe(true);
        expect(heroPlay.hidden).toBe(true);
        expect(heroVideo.hidden).toBe(false);
        expect(heroVideo.paused).toBe(false);
        expect(heroVideo.muted).toBe(false);
        expect(heroVideo.volume).toBe(1);

        // Clicking the active tab does not interrupt playback.
        heroTabs[i]!.dispatch("click");
        expect(heroVideo.paused).toBe(false);
      }

      // Starting a theater video below pauses the currently playing hero video.
      const theaterPlayBtns = findAll(root, (n) => n.classList.contains("theater-play"));
      const theaterVideos = findAll(root, (n) => n.classList.contains("theater-video"));
      expect(theaterPlayBtns).toHaveLength(3);
      expect(theaterVideos).toHaveLength(3);

      theaterPlayBtns[0]!.dispatch("click");
      expect(theaterVideos[0]!.paused).toBe(false);
      expect(theaterVideos[0]!.muted).toBe(false);
      expect(theaterVideos[0]!.controls).toBe(true);
      expect(theaterPlayBtns[0]!.hidden).toBe(true);
      expect(heroVideo.paused).toBe(true);

      // Switching Helios Drift's second theater video tab resets and plays cleanly.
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

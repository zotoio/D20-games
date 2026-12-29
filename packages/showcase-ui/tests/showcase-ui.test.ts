import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { GameManifest } from "@demos/hosting/browser";
import { describe, expect, it } from "vitest";
import { TOOL_CATALOG } from "../src/content/tools.ts";
import { renderGameLandingPage } from "../src/render-game-landing.ts";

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
        node.paused = false;
        node.dispatch("play");
        return Promise.resolve();
      },
      pause() {
        node.paused = true;
      },
      load() {},
      focus() {
        activeElement = node;
      },
    };
    return node;
  }

  const fakeBody = createFakeElement("body");
  const fakeDoc = {
    body: fakeBody,
    title: "",
    fullscreenElement: null,
    get activeElement() {
      return activeElement;
    },
    createElement: (tag: string) => createFakeElement(tag),
    createElementNS: (_ns: string, tag: string) => createFakeElement(tag),
    createTextNode: (text: string) => text,
  };
  const fakeWin = {
    location: { protocol: "https:", hostname: "aegis-island.d20.zoto.io", port: "" },
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      const list = winListeners.get(type) ?? [];
      list.push(fn);
      winListeners.set(type, list);
    },
    dispatchKeydown: (key: string) => {
      const ev = { key, shiftKey: false, preventDefault: () => {} };
      for (const fn of winListeners.get("keydown") ?? []) fn(ev);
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

const collectText = (node: FakeElement): string =>
  node.children.map((c) => (typeof c === "string" ? c : collectText(c))).join(" ");

const SAMPLE_MANIFEST: GameManifest = {
  slug: "aegis-island",
  title: "Isle of Aegis",
  tagline: "Volcanic island FPS.",
  summary: "An open-world sci-fi FPS on a procedural volcanic island.",
  genre: "Open-World Sci-Fi FPS",
  status: "flagship",
  listed: true,
  released: "2026-12-24",
  order: 1,
  accent: "5BG 6.8/8",
  accentSecondary: "7.5YR 6.8/10",
  multiplayer: true,
  wsPath: "/api/ws",
  studioVersion: "D20 v1.1.0",
  highlights: ["5 Procedural Biomes", "Online Multiplayer Hub (/api/ws)"],
  controls: [{ keys: "W A S D", action: "Move" }],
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
      src: "videos/gameplay-trailer.mp4",
      poster: "artifacts/media/trailer-poster.jpg",
    },
  ],
  screenshots: [
    {
      src: "artifacts/media/city.jpg",
      alt: "Citadel District",
      caption: "Daylight patrol.",
    },
  ],
  showcaseStory: "Isle of Aegis is a Vite + TypeScript WebGL 2 shooter.",
  showcaseToolIds: ["d20-plugin", "three", "ez-tree"],
};

describe("@demos/showcase-ui", () => {
  it("ships the shared OSS tool catalog", () => {
    expect(Object.keys(TOOL_CATALOG).length).toBeGreaterThan(40);
  });

  it("never uses innerHTML, outerHTML, or insertAdjacentHTML in packages/showcase-ui/src", async () => {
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

  it("renders intent-first starterPrompts, historical prompts with Copy buttons, /play/ links, and tool modal", () => {
    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;
    const { createFakeElement, fakeDoc, fakeWin } = createFakeEnv();
    Object.defineProperty(globalThis, "document", { value: fakeDoc, configurable: true });
    Object.defineProperty(globalThis, "window", { value: fakeWin, configurable: true });

    try {
      const root = createFakeElement("div");
      renderGameLandingPage(root as unknown as HTMLElement, {
        manifest: SAMPLE_MANIFEST,
        pluginVersion: "1.1.0",
        baseDomain: "d20.zoto.io",
      });

      expect(fakeDoc.title).toBe("Isle of Aegis · D20 Showcase");

      // Play links point to ./play/ and guide links point back to d20.zoto.io
      const playLinks = findAll(root, (n) => n.tagName === "A" && n.href === "./play/");
      expect(playLinks.length).toBeGreaterThanOrEqual(3);
      const guideLinks = findAll(root, (n) => n.tagName === "A" && n.href === "https://d20.zoto.io/");
      expect(guideLinks.length).toBeGreaterThanOrEqual(3);

      // Starter prompts render before historical prompts with Copy buttons
      const starterCards = findAll(root, (n) => n.classList.contains("prompt-card") && n.classList.contains("is-starter"));
      expect(starterCards).toHaveLength(1);
      expect(collectText(starterCards[0]!)).toContain("Occupied island uprising");
      expect(collectText(starterCards[0]!)).toContain("Starter · New builds");
      expect(collectText(starterCards[0]!)).toContain("/D20-inception");
      expect(findAll(starterCards[0]!, (n) => n.classList.contains("btn-copy"))).toHaveLength(1);

      const historyCards = findAll(
        root,
        (n) => n.classList.contains("prompt-card") && n.classList.contains("is-historical"),
      );
      expect(historyCards).toHaveLength(1);
      expect(collectText(historyCards[0]!)).toContain("AAA* visual upgrade");
      expect(collectText(historyCards[0]!)).toContain("Verbatim Prompt");
      expect(findAll(historyCards[0]!, (n) => n.classList.contains("btn-copy"))).toHaveLength(1);

      const footnotes = findAll(root, (n) => n.classList.contains("prompt-footnote"));
      expect(footnotes).toHaveLength(1);
      expect(collectText(footnotes[0]!)).toContain("doe$");

      // Tool pills open the accessible tool modal
      const pills = findAll(root, (n) => n.classList.contains("tool-pill"));
      expect(pills).toHaveLength(3);
      const modal = findAll(root, (n) => n.classList.contains("tool-modal-backdrop"))[0]!;
      expect(modal.hidden).toBe(true);
      pills[1]!.dispatch("click");
      expect(modal.hidden).toBe(false);
      fakeWin.dispatchKeydown("Escape");
      expect(modal.hidden).toBe(true);

      // Video theater plays with sound
      const playOverlay = findAll(root, (n) => n.classList.contains("theater-play"))[0]!;
      const videoEl = findAll(root, (n) => n.classList.contains("theater-video"))[0]!;
      expect(videoEl.getAttribute("src")).toBe("./videos/gameplay-trailer.mp4");
      playOverlay.dispatch("click");
      expect(videoEl.paused).toBe(false);
      expect(videoEl.muted).toBe(false);
      expect(playOverlay.hidden).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "document", { value: prevDocument, configurable: true });
      Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
    }
  });
});

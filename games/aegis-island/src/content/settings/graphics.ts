import { choice, orOff, pct, put, range, toggle } from "./kinds.ts";

export const GRAPHICS = {
  ...put("graphics", "Performance", {
    quality: choice("Detail level", "auto", [["auto", "Auto"], ["mobile", "Mobile"], ["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra"]], "Auto follows this device. A manual choice always wins. Rebuilds the island when you leave settings and keeps your run"),
    renderScale: range("Render scale", 1, 0.5, 1.5, 0.05, pct),
    frameCap: choice("Frame rate limit", "none", [["none", "None"], ["30", "30"], ["60", "60"], ["120", "120"]]),
    showFps: toggle("Show frame rate", false),
    bloodWasm: toggle("Blood WASM acceleration (experimental)", false, "Pre-alpha. Off by default. Speeds batched terrain noise when the module loads. Any failure keeps TypeScript."),
  }),
  ...put("graphics", "World detail", {
    shadows: toggle("Shadows", true),
    shadowRange: range("Shadow distance", 1, 0.4, 2, 0.1, pct),
    shadowDetail: choice("Shadow detail", "auto", [["auto", "Auto"], ["1024", "Low"], ["2048", "Medium"], ["4096", "High"]]),
    viewRange: range("View distance", 1, 0.4, 1.5, 0.05, pct),
    groundDetail: range("Terrain detail", 1, 0.5, 2, 0.1, pct),
    treeRange: range("Tree distance", 1, 0.4, 1.6, 0.05, pct),
    grass: range("Grass and ferns", 1, 0, 1, 0.05, orOff(pct), "Medium, High and Ultra"),
    particles: range("Particles", 1, 0.2, 1.5, 0.05, pct),
    gore: toggle("Gore", true, "On shows blood, giblets and torn metal. Off keeps sparks and dust only."),
  }),
  ...put("graphics", "Picture", {
    brightness: range("Brightness", 1, 0.5, 1.8, 0.05, pct),
    contrast: range("Contrast", 1, 0.7, 1.4, 0.05, pct, "This and the rest below need Medium, High or Ultra"),
    saturation: range("Colour", 1, 0, 1.6, 0.05, pct),
    bloom: range("Bloom", 1, 0, 2.5, 0.1, orOff(pct)),
    grain: range("Film grain", 1, 0, 3, 0.1, orOff(pct)),
    edgeDark: range("Darkened edges", 1, 0, 2, 0.1, orOff(pct)),
    fringe: range("Colour fringing", 1, 0, 3, 0.1, orOff(pct)),
  }),
};

import { choice, pct, put, range, times, toggle } from "./kinds.ts";

export const HUD = {
  ...put("hud", "Layout", {
    hudScale: range("HUD size", 1, 0.7, 1.5, 0.05, pct),
    hudOpacity: range("HUD opacity", 1, 0.2, 1, 0.05, pct),
    speedUnit: choice("Speed", "kmh", [["kmh", "km/h"], ["mph", "mph"]]),
  }),
  ...put("hud", "Crosshair", {
    crosshair: choice("Shape", "cross", [["cross", "Cross"], ["dot", "Dot"], ["ring", "Ring"], ["none", "None"]]),
    crosshairColour: choice("Colour", "white", [["white", "White"], ["green", "Green"], ["cyan", "Cyan"], ["yellow", "Yellow"], ["magenta", "Magenta"]]),
    crosshairSize: range("Size", 1, 0.5, 2.5, 0.1, pct),
    crosshairMoves: toggle("Widens with weapon spread", true),
    hitMarkers: toggle("Hit markers", true),
    damageArcs: toggle("Show where damage comes from", true),
  }),
  ...put("hud", "Panels", {
    showCompass: toggle("Compass", true),
    showMinimap: toggle("Minimap", true),
    minimapZoom: range("Minimap zoom", 1, 0.5, 2.5, 0.1, times),
    minimapTurns: toggle("Minimap turns with you", true),
    minimapFoes: toggle("Machines on the minimap", true),
    minimapCreatures: toggle("Creatures on the minimap", false),
    showClock: toggle("Clock and weather", true),
    showAlert: toggle("Alert level", true),
    showGoal: toggle("Objective", true),
    showMarks: toggle("Markers in the world", true),
    showVitals: toggle("Health and shield", true),
    showAmmo: toggle("Weapon and ammunition", true),
    showPrompts: toggle("Key prompts", true),
    showToasts: toggle("Pickup messages", true),
    showBanners: toggle("Place names", true),
    showFeed: toggle("Kill feed", true),
  }),
};

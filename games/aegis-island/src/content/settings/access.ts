import { choice, orOff, pct, put, range, times, toggle } from "./kinds.ts";

export const ACCESS = {
  ...put("access", "Motion", {
    cameraShake: range("Camera shake", 1, 0, 1.5, 0.05, orOff(pct)),
    headBob: range("Camera bob", 0.6, 0, 1.5, 0.05, orOff(pct), "Neck-stabilised gait motion. Reduced motion turns this off."),
    weaponSway: range("Weapon sway", 1, 0, 1.5, 0.05, orOff(pct)),
    cameraRoll: toggle("Camera leans in turns", true),
    flashes: range("Bright flashes", 1, 0, 1, 0.05, orOff(pct), "Lightning and explosions"),
    hurtEffect: range("Red edges when hurt", 1, 0, 1, 0.05, orOff(pct)),
  }),
  ...put("access", "Reading", {
    textScale: range("Menu text size", 1, 0.85, 1.5, 0.05, pct),
    radioText: toggle("Radio subtitles", true),
    radioScale: range("Subtitle size", 1, 0.8, 1.8, 0.05, pct),
    radioPace: range("Subtitles stay up", 1, 0.6, 3, 0.1, times),
    colours: choice("Marker colours", "standard", [["standard", "Standard"], ["redgreen", "Red-green"], ["blueyellow", "Blue-yellow"], ["contrast", "High contrast"]]),
  }),
  ...put("access", "Help", {
    aimHelp: range("Aim help", 0, 0, 1, 0.05, orOff(pct), "Slows the view as it crosses a target"),
    autoPause: toggle("Pause when you leave the window", true),
    slowMotion: range("Game speed", 1, 0.5, 1, 0.05, pct, "Solo only"),
  }),
};

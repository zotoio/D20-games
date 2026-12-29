import { choice, pct, put, range, toggle } from "./kinds.ts";

export const AUDIO = {
  ...put("audio", "Levels", {
    master: range("Master", 0.8, 0, 1, 0.05, pct),
    sfx: range("Weapons and effects", 0.9, 0, 1, 0.05, pct),
    music: range("Music", 0.7, 0, 1, 0.05, pct),
    ambience: range("Places", 0.9, 0, 1, 0.05, pct),
    weatherVolume: range("Rain, wind and thunder", 0.9, 0, 1, 0.05, pct),
    wildlifeVolume: range("Creatures", 0.9, 0, 1, 0.05, pct),
    engineVolume: range("Vehicles", 0.9, 0, 1, 0.05, pct),
    uiVolume: range("Menus and alerts", 0.9, 0, 1, 0.05, pct),
    voiceVolume: range("Voices and radio", 1, 0, 1, 0.05, pct),
  }),
  ...put("audio", "Mix", {
    dynamics: choice("Loud and quiet", "normal", [["wide", "Wide"], ["normal", "Normal"], ["night", "Night"]], "Night keeps explosions close to speech level"),
    mono: toggle("Mono sound", false),
    muteHidden: toggle("Mute when the tab is hidden", true),
    hitSounds: toggle("Hit and kill sounds", true),
    heartbeat: toggle("Heartbeat at low health", true),
    combatMusic: toggle("Combat drums", true),
  }),
};

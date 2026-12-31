import { orOff, pct, put, range, secs, times, toggle, whole } from "./kinds.ts";

export const CONTROLS = {
  ...put("controls", "Mouse", {
    sensitivity: range("Look sensitivity", 1, 0.1, 4, 0.05, times),
    sensitivityY: range("Vertical sensitivity", 1, 0.3, 2, 0.05, times),
    aimSensitivity: range("Sensitivity while aiming", 1, 0.2, 2, 0.05, times),
    driveSensitivity: range("Sensitivity while driving", 1, 0.2, 2, 0.05, times),
    invertY: toggle("Invert vertical look", false),
    smoothing: range("Mouse smoothing", 0, 0, 0.9, 0.05, orOff(pct)),
    edgeTurn: range("Screen edge turning", 1, 0, 2.5, 0.1, orOff(times), "Only when the browser refuses to capture the mouse"),
    swapButtons: toggle("Swap mouse buttons", false),
    invertWheel: toggle("Reverse weapon wheel", false),
  }),
  ...put("controls", "Hold or press", {
    toggleAim: toggle("Press to aim, press again to stop", false),
    toggleSprint: toggle("Press to sprint, press again to stop", false),
    toggleCrouch: toggle("Press to crouch, press again to stand", false),
    autoReload: toggle("Reload when the magazine is empty", true),
    weaponLaser: toggle("Weapon laser", false, "Projects a blue aiming laser from the rifle module. Off by default. L is already the lamp key, so the default bind is T"),
  }),
  ...put("controls", "Touch", {
    touchSensitivity: range("Touch look sensitivity", 1.6, 0.4, 4, 0.1, times),
    touchInvertY: toggle("Invert touch vertical look", false),
    touchAimAssist: toggle("Touch aim assist", true, "Light slowdown and magnetism near targets on touch only"),
    touchHaptics: toggle("Touch haptics", true, "Short vibrations on supported phones"),
    touchAutoSprint: toggle("Push stick forward to sprint", true),
  }),
  ...put("controls", "Camera", {
    fov: range("Field of view", 78, 60, 115, 1, whole),
    fovKick: range("Speed widens the view", 1, 0, 2, 0.1, orOff(pct)),
    weaponFov: range("Weapon field of view", 52, 40, 80, 1, whole),
    aimZoom: range("Aim zoom", 1, 0.5, 1.6, 0.05, pct),
    recoil: range("Weapon recoil", 1, 0.2, 1.5, 0.05, pct),
    chaseDistance: range("Vehicle camera distance", 1, 0.6, 2, 0.05, pct),
    driveCentre: range("Vehicle camera recentres after", 1.4, 0, 6, 0.2, (v) => (v ? secs(v) : "Never")),
    startCockpit: toggle("Enter vehicles in the cockpit view", false),
  }),
};

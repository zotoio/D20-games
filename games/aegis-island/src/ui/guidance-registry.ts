import { GuidanceDirector, HelpCodex, defineMechanic, type MechanicDef } from "@demos/guidance";

/** Context shape for Aegis mobile touch controls registered in the shared `@demos/guidance` codex. */
export interface AegisTouchGuidanceCtx {
  touchActive: boolean;
  riding: boolean;
  hasInteractPrompt: boolean;
}

/**
 * Registered Aegis touch-FPS mechanics for `@demos/guidance`.
 * All entries are unlocked immediately so mobile players can check controls anytime.
 */
export const AEGIS_TOUCH_MECHANICS: readonly MechanicDef<AegisTouchGuidanceCtx>[] = [
  defineMechanic<AegisTouchGuidanceCtx>({
    id: "touch-move-sprint",
    title: "Move & Auto-Sprint",
    verb: "Move",
    category: "move",
    summary: "Floating left thumbstick spawns under your thumb with a deadzone. Push fully forward to sprint.",
    controls: {
      keyboard: "WASD / Shift",
      touch: "Left thumbstick (push forward to sprint)",
      gamepad: "Left stick",
    },
    unlockedWhen: () => true,
    triggerWhen: () => false,
    steps: [
      {
        glyph: { keyboard: "WASD", touch: "LEFT STICK", gamepad: "LS" },
        line: "Drag anywhere on the lower-left side to move; push straight forward past the ring to sprint.",
      },
    ],
  }),
  defineMechanic<AegisTouchGuidanceCtx>({
    id: "touch-look",
    title: "Look & Aim",
    verb: "Turn",
    category: "move",
    summary: "Hold the right look stick to turn at a speed set by deflection, or drag empty right-side space. Tune sensitivity and Invert Y under TOUCH.",
    controls: {
      keyboard: "Mouse",
      touch: "Right look stick / right-half drag",
      gamepad: "Right stick",
    },
    unlockedWhen: () => true,
    triggerWhen: () => false,
    steps: [
      {
        glyph: { keyboard: "MOUSE", touch: "LOOK STICK", gamepad: "RS" },
        line: "Push the lower-right look stick to turn, or swipe empty right-side space; open TOUCH for sensitivity, Invert Y, and aim assist.",
      },
    ],
  }),
  defineMechanic<AegisTouchGuidanceCtx>({
    id: "touch-fire-ads",
    title: "Fire, Track & ADS",
    verb: "Fire",
    category: "combat",
    summary: "Hold FIRE for automatic fire and drag your thumb while firing to track targets. ADS tightens recoil so heavier shots stay controllable.",
    controls: {
      keyboard: "Left / Right click",
      touch: "Hold FIRE + drag / Tap ADS",
      gamepad: "RT / LT",
    },
    unlockedWhen: () => true,
    triggerWhen: () => false,
    steps: [
      {
        glyph: { keyboard: "LMB / RMB", touch: "FIRE / ADS", gamepad: "RT / LT" },
        line: "Hold FIRE and slide your thumb to stay on target. Tap ADS to cut recoil and keep the heavier kick controllable.",
      },
    ],
  }),
  defineMechanic<AegisTouchGuidanceCtx>({
    id: "touch-reload-swap",
    title: "Reload & Weapon Radial",
    verb: "Swap",
    category: "tool",
    summary: "Tap RLD to reload. Tap SWAP to cycle weapons, or long-press SWAP to open the weapon radial.",
    controls: {
      keyboard: "R / 1-7 / Wheel",
      touch: "RLD / Tap or Hold SWAP",
      gamepad: "X / Y",
    },
    unlockedWhen: () => true,
    triggerWhen: () => false,
    steps: [
      {
        glyph: { keyboard: "1-7", touch: "HOLD SWAP", gamepad: "Y" },
        line: "Tap SWAP to cycle to your next gun, or hold SWAP and slide onto a slice in the radial wheel.",
      },
    ],
  }),
  defineMechanic<AegisTouchGuidanceCtx>({
    id: "touch-stance-use",
    title: "Jump, Crouch & Interact",
    verb: "Use",
    category: "interact",
    summary: "Jump and crouch sit beside FIRE. A contextual USE/HACK/TALK button lights up near interactive objects.",
    controls: {
      keyboard: "Space / C / E",
      touch: "JMP / CRCH / USE",
      gamepad: "A / B / X",
    },
    unlockedWhen: () => true,
    triggerWhen: () => false,
    steps: [
      {
        glyph: { keyboard: "E", touch: "USE", gamepad: "X" },
        line: "Approach a relay, crate, or ally and tap the highlighted contextual button above the gun cluster.",
      },
    ],
  }),
  defineMechanic<AegisTouchGuidanceCtx>({
    id: "touch-vehicle",
    title: "Vehicle Controls",
    verb: "Drive",
    category: "move",
    summary: "Boarding a Rover or Skiff switches the right cluster to GAS, BRAKE, HBK, BOOST, EXIT, VIEW, and TURRET.",
    controls: {
      keyboard: "WASD / Space / V / F",
      touch: "Stick steer + GAS / BRAKE / HBK / EXIT",
      gamepad: "LS + RT / LT",
    },
    unlockedWhen: () => true,
    triggerWhen: () => false,
    steps: [
      {
        glyph: { keyboard: "F", touch: "GAS / EXIT", gamepad: "RT / B" },
        line: "Steer with the left stick and hold GAS, BRAKE, or HBK on the right. Tap EXIT to leave the vehicle.",
      },
    ],
  }),
  defineMechanic<AegisTouchGuidanceCtx>({
    id: "ally-friendly-fire",
    title: "Allies Remember Friendly Fire",
    verb: "Watch fire",
    category: "combat",
    summary: "Allied Chaos Bots remember being shot. One hit draws a warning, a second a threat, a third turns them hostile.",
    controls: {
      keyboard: "Watch your fire",
      touch: "Watch your fire",
      gamepad: "Watch your fire",
    },
    unlockedWhen: () => true,
    triggerWhen: () => false,
    steps: [
      {
        glyph: { keyboard: "FIRE", touch: "FIRE", gamepad: "RT" },
        line: "Allies remember friendly fire. Warn once, threaten twice, then they hunt you if you keep shooting.",
      },
    ],
  }),
  defineMechanic<AegisTouchGuidanceCtx>({
    id: "gore-toggle",
    title: "Gore",
    verb: "Tune",
    category: "move",
    summary: "Gore is on by default. Turn it off in Settings, Graphics, to keep sparks and dust only.",
    controls: {
      keyboard: "Esc, Settings",
      touch: "Pause, Settings",
      gamepad: "Start, Settings",
    },
    unlockedWhen: () => true,
    triggerWhen: () => false,
    steps: [
      {
        glyph: { keyboard: "ESC", touch: "PAUSE", gamepad: "START" },
        line: "Open Settings, then Graphics, and switch Gore. The choice is saved with the rest of your settings.",
      },
    ],
  }),
];

/** Builds a Help Codex instance scoped to Aegis touch controls without hijacking Aegis's `H` med-stim key. */
export function createAegisTouchCodex(container: HTMLElement): {
  director: GuidanceDirector<AegisTouchGuidanceCtx>;
  codex: HelpCodex<AegisTouchGuidanceCtx>;
} {
  const director = new GuidanceDirector<AegisTouchGuidanceCtx>({
    gameId: "aegis-island-touch",
    mechanics: AEGIS_TOUCH_MECHANICS,
  });
  director.update({ touchActive: true, riding: false, hasInteractPrompt: false }, 0, false);
  const codex = new HelpCodex<AegisTouchGuidanceCtx>(director, {
    container,
    title: "Touch Controls Guide",
    subtitle: "Mobile FPS, weapon radial, and vehicle controls",
    // Disable hotkey capture so `H` stays bound to Aegis's med-stim / horn action.
    canToggleFromKey: () => false,
  });
  codex.setLauncherVisible(false);
  return { director, codex };
}

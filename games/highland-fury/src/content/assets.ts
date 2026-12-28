import { z } from "zod";

/**
 * Optional local/`zoto` diorama asset manifest for Highland Fury:
 * - Rigged/animated diorama hero GLBs produced on `zoto` via ComfyUI (+ LoRA) -> TRELLIS.2 ->
 *   Blender 5.2.1 -> SkinTokens (`highland-cow.glb`, `farmer.glb`, `robo-mower.glb`, `seagull.glb`,
 *   `coastal-hut.glb`, `farmer-brush.glb`), with `Cow_Fringe_Brushable` bone/node support
 * - ComfyUI matte wool-felt/wood/tin PBR maps, Qwen3-TTS deadpan voice quips, and intro MP4
 * - Strictly NO Stable Audio 3 sounds (`@demos/audio` + Tone.js owns all music & foley)
 *
 * Every slot gracefully falls back to tactile procedural wool-felt meshes & `@demos/audio`
 * when the optional file is absent, keeping the build 100% self-contained with zero 404s.
 */

export const OptionalAssetManifestSchema = z
  .object({
    version: z.number().int().min(1).default(1),
    models: z
      .object({
        // Canonical diorama GLB slots (`public/assets/models/*.glb`)
        highlandCow: z.string().min(1).optional(),
        farmer: z.string().min(1).optional(),
        roboMower: z.string().min(1).optional(),
        seagull: z.string().min(1).optional(),
        coastalHut: z.string().min(1).optional(),
        farmerBrush: z.string().min(1).optional(),
        // Optional per-variant overrides (backward-compatible aliases)
        cowAdult: z.string().min(1).optional(),
        cowCalf: z.string().min(1).optional(),
        mowerTrimmer: z.string().min(1).optional(),
        mowerMulcher: z.string().min(1).optional(),
        rivalFarmer: z.string().min(1).optional(),
      })
      .strict()
      .default({}),
    textures: z
      .object({
        woolFeltAlbedo: z.string().min(1).optional(),
        woolFeltBump: z.string().min(1).optional(),
        driftwoodAlbedo: z.string().min(1).optional(),
        galvanizedTinAlbedo: z.string().min(1).optional(),
      })
      .strict()
      .default({}),
    voices: z
      .object({
        introWelcome: z.string().min(1).optional(),
        brushQuip: z.string().min(1).optional(),
        mowerBonk: z.string().min(1).optional(),
        barnacleLure: z.string().min(1).optional(),
        finalWave: z.string().min(1).optional(),
        gateOpen: z.string().min(1).optional(),
        winFanfare: z.string().min(1).optional(),
      })
      .strict()
      .default({}),
    introVideo: z.string().min(1).optional(),
  })
  .strict();

export type OptionalAssetManifest = z.infer<typeof OptionalAssetManifestSchema>;
export type DioramaModelSlot = keyof OptionalAssetManifest["models"];
export type DioramaClipName = "idle" | "walk" | "charge" | "brush" | "flap";
export type VoiceLineKey =
  | "introWelcome"
  | "brushQuip"
  | "mowerBonk"
  | "barnacleLure"
  | "finalWave"
  | "gateOpen"
  | "winFanfare";

/** Default relative URLs checked under `public/` (relative to `play/index.html` or root). */
export const DEFAULT_OPTIONAL_ASSETS: OptionalAssetManifest = {
  version: 1,
  models: {
    highlandCow: "../assets/models/highland-cow.glb",
    farmer: "../assets/models/farmer.glb",
    roboMower: "../assets/models/robo-mower.glb",
    seagull: "../assets/models/seagull.glb",
    coastalHut: "../assets/models/coastal-hut.glb",
    farmerBrush: "../assets/models/farmer-brush.glb",
  },
  textures: {
    woolFeltAlbedo: "../assets/textures/wool-felt-albedo.webp",
    woolFeltBump: "../assets/textures/wool-felt-bump.webp",
    driftwoodAlbedo: "../assets/textures/driftwood-albedo.webp",
    galvanizedTinAlbedo: "../assets/textures/galvanized-tin-albedo.webp",
  },
  voices: {
    introWelcome: "../assets/audio/voices/intro-welcome.ogg",
    brushQuip: "../assets/audio/voices/brush-quip.ogg",
    mowerBonk: "../assets/audio/voices/mower-bonk.ogg",
    barnacleLure: "../assets/audio/voices/barnacle-lure.ogg",
    finalWave: "../assets/audio/voices/final-wave.ogg",
    gateOpen: "../assets/audio/voices/gate-open.ogg",
    winFanfare: "../assets/audio/voices/win-fanfare.ogg",
  },
  introVideo: "../media/intro.mp4",
};

/** Validates an optional runtime manifest JSON payload with strict Zod parsing. */
export function parseOptionalAssetManifest(raw: unknown): OptionalAssetManifest {
  const parsed = OptionalAssetManifestSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_OPTIONAL_ASSETS;
}

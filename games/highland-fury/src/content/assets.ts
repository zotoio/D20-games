import { z } from "zod";

/**
 * Optional local/zoto asset hooks for Highland Fury (Blender 5.2.1 GLBs, ComfyUI matte
 * wool-felt/wood/tin PBR maps, Qwen3-TTS deadpan voice quips, and zoto-rendered intro MP4).
 *
 * Strictly NO TRELLIS.2 models and NO Stable Audio 3 sounds.
 * Every slot gracefully falls back to procedural wool-felt meshes & `@demos/audio` foley
 * when the optional file is absent, keeping the build 100% self-contained and deterministic.
 */

export const OptionalAssetManifestSchema = z
  .object({
    version: z.number().int().min(1).default(1),
    models: z
      .object({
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
    cowAdult: "../assets/models/highland-cow-adult.glb",
    cowCalf: "../assets/models/highland-cow-calf.glb",
    mowerTrimmer: "../assets/models/mower-trimmer.glb",
    mowerMulcher: "../assets/models/mower-mulcher.glb",
    rivalFarmer: "../assets/models/rival-farmer.glb",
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

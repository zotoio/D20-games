import { z } from "zod";

export const SLUG_RE = /^[a-z][a-z0-9-]{0,62}$/;

const MUNSELL_CHROMATIC_RE = /^(\d+(?:\.\d+)?)(R|YR|Y|GY|G|BG|B|PB|P|RP) (\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/;
const MUNSELL_NEUTRAL_RE = /^N (\d+(?:\.\d+)?)\/(?:0(?:\.0+)?)?$/;

function isValidMunsellNotation(value: string): boolean {
  const trimmed = value.trim();
  const neutral = MUNSELL_NEUTRAL_RE.exec(trimmed);
  if (neutral) {
    const v = Number(neutral[1]);
    return Number.isFinite(v) && v >= 0 && v <= 10;
  }
  const chromatic = MUNSELL_CHROMATIC_RE.exec(trimmed);
  if (!chromatic) return false;
  const step = Number(chromatic[1]);
  const v = Number(chromatic[3]);
  const c = Number(chromatic[4]);
  return Number.isFinite(step) && step >= 0 && step <= 10 && Number.isFinite(v) && v >= 0 && v <= 10 && Number.isFinite(c) && c >= 0;
}

const munsellString = z.string().refine(isValidMunsellNotation, {
  message: "Must be valid Munsell notation (e.g. 10YR 7.4/10)",
});

const relativeAssetPath = z
  .string()
  .min(1)
  .max(240)
  .refine((p) => !p.startsWith("/") && !p.includes("..") && !p.includes("\\") && !p.includes("\0"), {
    message: "Asset path must be a safe relative path inside the game folder",
  });

const publicMediaUrl = z
  .string()
  .min(1)
  .max(280)
  .refine((p) => p.startsWith("/media/") && !p.includes("..") && !p.includes("\\"), {
    message: "Public media URL must start with /media/",
  });

export const PromptEntrySchema = z.strictObject({
  label: z.string().min(1).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  model: z.string().min(1).max(120),
  kind: z.enum(["verbatim", "brief-summary"]),
  text: z.string().min(1).max(4000),
});

/**
 * Intent-first starters offered to new users (not archival generation history).
 * `prompt` should describe idea / experience / mood / goals — not named tools or build steps.
 */
export const StarterPromptEntrySchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/).max(40),
  title: z.string().min(1).max(80),
  target: z.string().min(1).max(120).optional(),
  prompt: z.string().min(1).max(2000),
});

export const ControlEntrySchema = z.strictObject({
  keys: z.string().min(1).max(60),
  action: z.string().min(1).max(160),
});

export const VideoSourceSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(120),
  duration: z.string().min(1).max(20),
  caption: z.string().min(1).max(320),
  src: relativeAssetPath,
  poster: relativeAssetPath,
});

export const PublicVideoSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(120),
  duration: z.string().min(1).max(20),
  caption: z.string().min(1).max(320),
  src: publicMediaUrl,
  poster: publicMediaUrl,
});

export const ScreenshotSourceSchema = z.strictObject({
  src: relativeAssetPath,
  alt: z.string().min(1).max(180),
  caption: z.string().min(1).max(240),
});

export const PublicScreenshotSchema = z.strictObject({
  src: publicMediaUrl,
  alt: z.string().min(1).max(180),
  caption: z.string().min(1).max(240),
});

/** Per-game showcase manifest stored at `games/<slug>/d20-game.json`. */
export const GameManifestSchema = z.strictObject({
  slug: z.string().regex(SLUG_RE),
  title: z.string().min(1).max(80),
  tagline: z.string().min(1).max(220),
  summary: z.string().min(1).max(800),
  genre: z.string().min(1).max(60),
  status: z.enum(["flagship", "playable", "prototype"]).default("playable"),
  /** When false, the game stays in the workspace but is omitted from the public catalog and production host. */
  listed: z.boolean().default(true),
  released: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  order: z.number().int().min(0).max(999).default(100),
  accent: munsellString,
  accentSecondary: munsellString,
  multiplayer: z.boolean().default(false),
  wsPath: z.string().regex(/^\/[a-zA-Z0-9/_-]+$/).optional(),
  studioVersion: z.string().min(1).max(40).default("D20 v1.1.0"),
  highlights: z.array(z.string().min(1).max(80)).min(1).max(12),
  controls: z.array(ControlEntrySchema).max(24).default([]),
  prompts: z.array(PromptEntrySchema).max(8).default([]),
  starterPrompts: z.array(StarterPromptEntrySchema).max(4).default([]),
  videos: z.array(VideoSourceSchema).max(6).default([]),
  screenshots: z.array(ScreenshotSourceSchema).max(12).default([]),
  photosensitivityNote: z.string().max(400).optional(),
  showcaseToolIds: z.array(z.string().min(1).max(80)).min(1).max(24).optional(),
  showcaseStory: z.string().min(1).max(1200).optional(),
});

export const PublicGameEntrySchema = z.strictObject({
  slug: z.string().regex(SLUG_RE),
  title: z.string().min(1).max(80),
  tagline: z.string().min(1).max(220),
  summary: z.string().min(1).max(800),
  genre: z.string().min(1).max(60),
  status: z.enum(["flagship", "playable", "prototype"]),
  released: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  order: z.number().int().min(0).max(999),
  accent: munsellString,
  accentSecondary: munsellString,
  multiplayer: z.boolean(),
  studioVersion: z.string().min(1).max(40),
  subdomain: z.string().min(1).max(180),
  landingUrl: z.string().url(),
  playUrl: z.string().url(),
  showcaseToolIds: z.array(z.string().min(1).max(80)).optional(),
  showcaseStory: z.string().max(1200).optional(),
  highlights: z.array(z.string().min(1).max(80)),
  controls: z.array(ControlEntrySchema),
  prompts: z.array(PromptEntrySchema),
  starterPrompts: z.array(StarterPromptEntrySchema).default([]),
  videos: z.array(PublicVideoSchema),
  screenshots: z.array(PublicScreenshotSchema),
  photosensitivityNote: z.string().max(400).optional(),
});

export const SiteCatalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  baseDomain: z.string().min(1).max(120),
  studioName: z.string().min(1).max(80),
  pluginVersion: z.string().min(1).max(32),
  games: z.array(PublicGameEntrySchema),
});

/** One staged game row in `runtime-manifest.json`, produced by `scripts/stage-runtime.mjs`. */
export const RuntimeGameSchema = z.strictObject({
  slug: z.string().regex(SLUG_RE),
  title: z.string().min(1).max(80),
  wsPath: z
    .string()
    .regex(/^\/[a-zA-Z0-9/_-]+$/)
    .nullable()
    .optional(),
});

/** Staged production runtime manifest read when `D20_RUNTIME_DIR` is set. */
export const RuntimeManifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  baseDomain: z.string().min(1).max(120),
  games: z.array(RuntimeGameSchema).min(1),
  catalog: SiteCatalogSchema,
});

export type PromptEntry = z.infer<typeof PromptEntrySchema>;
export type StarterPromptEntry = z.infer<typeof StarterPromptEntrySchema>;
export type ControlEntry = z.infer<typeof ControlEntrySchema>;
export type VideoSource = z.infer<typeof VideoSourceSchema>;
export type PublicVideo = z.infer<typeof PublicVideoSchema>;
export type ScreenshotSource = z.infer<typeof ScreenshotSourceSchema>;
export type PublicScreenshot = z.infer<typeof PublicScreenshotSchema>;
export type GameManifest = z.infer<typeof GameManifestSchema>;
export type PublicGameEntry = z.infer<typeof PublicGameEntrySchema>;
export type SiteCatalog = z.infer<typeof SiteCatalogSchema>;
export type RuntimeGame = z.infer<typeof RuntimeGameSchema>;
export type RuntimeManifest = z.infer<typeof RuntimeManifestSchema>;

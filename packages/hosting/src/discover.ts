import { access, copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import {
  type GameManifest,
  GameManifestSchema,
  type PublicGameEntry,
  SLUG_RE,
  type SiteCatalog,
  SiteCatalogSchema,
} from "./manifest.ts";
import { GAME_PLAY_PATH, normalizeBaseDomain } from "./routing.ts";

export interface DiscoveredGame {
  slug: string;
  gameDir: string;
  distDir: string;
  hubModulePath: string | null;
  wsPath: string | null;
  manifest: GameManifest;
}

export interface BuiltCatalogResult {
  catalog: SiteCatalog;
  /** Maps public URL path (e.g. `/media/aegis-island/gameplay-trailer.mp4`) to absolute file path on disk. */
  mediaFiles: Map<string, string>;
}

const exists = (file: string): Promise<boolean> => access(file).then(() => true, () => false);

function titleCaseSlug(slug: string): string {
  return slug
    .split("-")
    .map((part) => (part ? part[0]!.toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function assertInside(rootDir: string, relativePath: string, label: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const full = path.resolve(resolvedRoot, relativePath);
  if (full !== resolvedRoot && !full.startsWith(resolvedRoot + path.sep)) {
    throw new Error(`${label} escapes game folder: ${relativePath}`);
  }
  return full;
}

async function synthesizeManifest(slug: string, gameDir: string): Promise<GameManifest> {
  let title = titleCaseSlug(slug);
  let description = `Browser game built in the D20-games workspace (${slug}).`;

  try {
    const html = await readFile(path.join(gameDir, "index.html"), "utf8");
    const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
    if (titleMatch?.[1]?.trim()) title = titleMatch[1].trim();
    const descMatch = /<meta\s+name="description"\s+content="([^"]+)"/i.exec(html);
    if (descMatch?.[1]?.trim()) description = descMatch[1].trim();
  } catch {
    // Use defaults if index.html is not readable.
  }

  return GameManifestSchema.parse({
    slug,
    title,
    tagline: description,
    summary: description,
    genre: "Browser Game",
    status: "playable",
    listed: true,
    released: "2026-12-26",
    order: 100,
    accent: "2.5BG 7.0/7",
    accentSecondary: "10YR 7.4/10",
    multiplayer: false,
    studioVersion: "D20 v1.1.0",
    highlights: ["Three.js", "Procedural World", "60 Hz Fixed Timestep"],
    controls: [],
    prompts: [],
    starterPrompts: [],
    videos: [],
    screenshots: [],
  });
}

/**
 * Discovers all playable games under `<repoRoot>/games/*`.
 * Games with `d20-game.json` are strictly validated with Zod; games without one still work with synthesized defaults.
 */
export async function discoverGames(repoRoot: string): Promise<DiscoveredGame[]> {
  const gamesRoot = path.join(repoRoot, "games");
  if (!(await exists(gamesRoot))) return [];

  const entries = await readdir(gamesRoot, { withFileTypes: true });
  const discovered: DiscoveredGame[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const slug = entry.name;
    if (!SLUG_RE.test(slug)) continue;

    const gameDir = path.join(gamesRoot, slug);
    if (!(await exists(path.join(gameDir, "package.json")))) continue;

    const manifestPath = path.join(gameDir, "d20-game.json");
    let manifest: GameManifest;
    if (await exists(manifestPath)) {
      const raw = JSON.parse(await readFile(manifestPath, "utf8")) as unknown;
      manifest = GameManifestSchema.parse(raw);
      if (manifest.slug !== slug) {
        throw new Error(`games/${slug}/d20-game.json slug "${manifest.slug}" does not match folder "${slug}"`);
      }
    } else {
      manifest = await synthesizeManifest(slug, gameDir);
    }

    const hubCandidate = path.join(gameDir, "server", "hub.mjs");
    const hasHub = await exists(hubCandidate);

    discovered.push({
      slug,
      gameDir,
      distDir: path.join(gameDir, "dist"),
      hubModulePath: hasHub ? hubCandidate : null,
      wsPath: hasHub ? (manifest.wsPath ?? "/api/ws") : null,
      manifest,
    });
  }

  discovered.sort((a, b) => a.manifest.order - b.manifest.order || a.slug.localeCompare(b.slug));
  return discovered;
}

/** Games with `listed: false` stay buildable locally and are omitted from the public catalog and production host. */
export function listedGames(games: readonly DiscoveredGame[]): DiscoveredGame[] {
  return games.filter((game) => game.manifest.listed);
}

/**
 * Builds the public landing catalog and curated media allowlist map.
 * Every declared media file is verified to exist strictly inside its game folder.
 */
export async function buildPublicCatalog(
  games: readonly DiscoveredGame[],
  baseDomain = "d20.zoto.io",
): Promise<BuiltCatalogResult> {
  const domain = normalizeBaseDomain(baseDomain);
  const mediaFiles = new Map<string, string>();
  const publicGames: PublicGameEntry[] = [];

  const registerMedia = async (slug: string, gameDir: string, relativePath: string, prefix: string): Promise<string> => {
    const absPath = assertInside(gameDir, relativePath, `${slug} media`);
    if (!(await exists(absPath))) {
      throw new Error(`Declared media file missing for ${slug}: ${relativePath}`);
    }
    const baseName = path.basename(absPath).replace(/[^a-zA-Z0-9._-]/g, "-");
    const urlPath = `/media/${slug}/${prefix}-${baseName}`;
    mediaFiles.set(urlPath, absPath);
    return urlPath;
  };

  for (const game of listedGames(games)) {
    const m = game.manifest;
    const videos = [];
    for (const v of m.videos) {
      videos.push({
        id: v.id,
        title: v.title,
        duration: v.duration,
        caption: v.caption,
        src: await registerMedia(game.slug, game.gameDir, v.src, `video-${v.id}`),
        poster: await registerMedia(game.slug, game.gameDir, v.poster, `poster-${v.id}`),
      });
    }

    const screenshots = [];
    for (let i = 0; i < m.screenshots.length; i++) {
      const s = m.screenshots[i]!;
      screenshots.push({
        src: await registerMedia(game.slug, game.gameDir, s.src, `shot-${i + 1}`),
        alt: s.alt,
        caption: s.caption,
      });
    }

    const subdomain = `${game.slug}.${domain}`;
    publicGames.push({
      slug: game.slug,
      title: m.title,
      tagline: m.tagline,
      summary: m.summary,
      genre: m.genre,
      status: m.status,
      released: m.released,
      order: m.order,
      accent: m.accent,
      accentSecondary: m.accentSecondary,
      multiplayer: m.multiplayer || game.hubModulePath !== null,
      studioVersion: m.studioVersion,
      subdomain,
      landingUrl: `https://${subdomain}/`,
      playUrl: `https://${subdomain}${GAME_PLAY_PATH}`,
      highlights: [...m.highlights],
      controls: m.controls.map((c) => ({ ...c })),
      prompts: m.prompts.map((p) => ({ ...p })),
      starterPrompts: (m.starterPrompts ?? []).map((p) => ({ ...p })),
      videos,
      screenshots,
      ...(m.photosensitivityNote ? { photosensitivityNote: m.photosensitivityNote } : {}),
      ...(m.showcaseToolIds?.length ? { showcaseToolIds: [...m.showcaseToolIds] } : {}),
      ...(m.showcaseStory ? { showcaseStory: m.showcaseStory } : {}),
    });
  }

  const catalog = SiteCatalogSchema.parse({
    schemaVersion: 1,
    baseDomain: domain,
    studioName: "Open Game Studio (D20)",
    pluginVersion: "1.1.0",
    games: publicGames,
  });

  return { catalog, mediaFiles };
}

/** Copies every curated media asset in `mediaFiles` into `<targetRoot>/media/<slug>/<file>` for production runtime images. */
export async function stagePublicMedia(mediaFiles: ReadonlyMap<string, string>, targetRoot: string): Promise<number> {
  let count = 0;
  for (const [urlPath, sourceAbs] of mediaFiles.entries()) {
    const rel = urlPath.replace(/^\/+/, "");
    const dest = path.resolve(targetRoot, rel);
    if (!dest.startsWith(path.resolve(targetRoot) + path.sep)) {
      throw new Error(`Unsafe media destination: ${urlPath}`);
    }
    await mkdir(path.dirname(dest), { recursive: true });
    await copyFile(sourceAbs, dest);
    count++;
  }
  return count;
}

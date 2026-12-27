import { access, copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { GameManifest } from "./manifest.ts";

const exists = (file: string): Promise<boolean> => access(file).then(() => true, () => false);

function assertInside(rootDir: string, relativePath: string, label: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const full = path.resolve(resolvedRoot, relativePath);
  if (full !== resolvedRoot && !full.startsWith(resolvedRoot + path.sep)) {
    throw new Error(`${label} escapes game folder: ${relativePath}`);
  }
  return full;
}

/** Copies every d20-game.json media asset into `distDir` at the same relative paths for subdomain showcase pages. */
export async function stageGameShowcaseMedia(
  gameDir: string,
  distDir: string,
  manifest: GameManifest,
): Promise<number> {
  let count = 0;
  const copyOne = async (relativePath: string): Promise<void> => {
    const src = assertInside(gameDir, relativePath, `${manifest.slug} showcase media`);
    if (!(await exists(src))) {
      throw new Error(`Missing showcase media for ${manifest.slug}: ${relativePath}`);
    }
    const dest = path.join(distDir, relativePath);
    await mkdir(path.dirname(dest), { recursive: true });
    await copyFile(src, dest);
    count += 1;
  };

  for (const v of manifest.videos) {
    await copyOne(v.src);
    await copyOne(v.poster);
  }
  for (const s of manifest.screenshots) {
    await copyOne(s.src);
  }
  return count;
}

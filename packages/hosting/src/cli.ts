import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { buildPublicCatalog, discoverGames } from "./discover.ts";
import { SiteCatalogSchema } from "./manifest.ts";
import { normalizeBaseDomain } from "./routing.ts";
import { type MultiHostServerOptions, createMultiHostServer } from "./server.ts";

const exists = (p: string) => access(p).then(() => true, () => false);

export interface CliRuntimeConfig {
  repoRoot?: string;
}

export async function runHostCli(config: CliRuntimeConfig = {}): Promise<void> {
  const host = process.env.HOST ?? "127.0.0.1";
  const port = Number(process.env.PORT ?? 5190);
  const baseDomain = normalizeBaseDomain(process.env.BASE_DOMAIN ?? "d20.zoto.io");
  const trustProxy = process.env.TRUST_PROXY === "1" || process.env.TRUST_PROXY === "true";
  const allowLocalhost = process.env.ALLOW_LOCALHOST !== "0" && process.env.ALLOW_LOCALHOST !== "false";
  const runtimeDir = process.env.D20_RUNTIME_DIR ? path.resolve(process.env.D20_RUNTIME_DIR) : null;

  let serverOptions: MultiHostServerOptions;

  if (runtimeDir) {
    const manifestPath = path.join(runtimeDir, "runtime-manifest.json");
    const raw = JSON.parse(await readFile(manifestPath, "utf8")) as {
      catalog: Record<string, unknown>;
      games: Array<{ slug: string; title: string; wsPath?: string | null }>;
    };
    const catalog = SiteCatalogSchema.parse({ ...raw.catalog, baseDomain });
    const games = await Promise.all(
      raw.games.map(async (g) => {
        const hubCandidate = path.join(runtimeDir, "games", g.slug, "server", "hub.mjs");
        return {
          slug: g.slug,
          title: g.title,
          distDir: path.join(runtimeDir, "games", g.slug, "dist"),
          hubModulePath: (await exists(hubCandidate)) ? hubCandidate : null,
          wsPath: g.wsPath ?? null,
        };
      }),
    );
    serverOptions = {
      baseDomain,
      landingDistDir: path.join(runtimeDir, "landing"),
      mediaRootDir: path.join(runtimeDir, "media"),
      catalog,
      games,
      trustProxy,
      allowLocalhost,
    };
  } else {
    const root = config.repoRoot ?? path.resolve(import.meta.dirname, "../../..");
    const discovered = await discoverGames(root);
    const { catalog, mediaFiles } = await buildPublicCatalog(discovered, baseDomain);
    const landingDistDir = path.join(root, "apps/landing/dist");
    if (!(await exists(path.join(landingDistDir, "index.html")))) {
      console.error("apps/landing/dist/index.html is missing. Run `pnpm build` first.");
      process.exit(1);
    }
    for (const g of discovered) {
      if (!(await exists(path.join(g.distDir, "index.html")))) {
        console.error(`games/${g.slug}/dist/index.html is missing. Run \`pnpm build\` first.`);
        process.exit(1);
      }
    }
    serverOptions = {
      baseDomain,
      landingDistDir,
      mediaFiles,
      catalog,
      games: discovered.map((g) => ({
        slug: g.slug,
        title: g.manifest.title,
        distDir: g.distDir,
        hubModulePath: g.hubModulePath,
        wsPath: g.wsPath,
      })),
      trustProxy,
      allowLocalhost,
    };
  }

  const { server, slugs, close } = await createMultiHostServer(serverOptions);

  server.listen(port, host, () => {
    console.log(`D20 multi-host server listening on http://${host}:${port} (baseDomain=${baseDomain})`);
    console.log(`  Landing : https://${baseDomain}/  (local: http://localhost:${port}/)`);
    for (const slug of slugs) {
      console.log(`  Game    : https://${slug}.${baseDomain}/  (local: http://${slug}.localhost:${port}/)`);
    }
    console.log(`  Health  : http://${host}:${port}/healthz`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down cleanly...`);
    void close().finally(() => process.exit(0));
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

const isDirect =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isDirect) {
  await runHostCli();
}

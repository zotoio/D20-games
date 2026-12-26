import path from "node:path";
import { buildPublicCatalog, discoverGames, serveStaticFile } from "@demos/hosting";
import { defineConfig, type Plugin } from "vite";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

/** Serves `/catalog.json` and curated `/media/*` assets with HTTP Range support during local dev. */
function d20CatalogDev(): Plugin {
  return {
    name: "d20-catalog-dev",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url ?? "/").split("?")[0] ?? "/";
        if (pathname !== "/catalog.json" && !pathname.startsWith("/media/")) return next();
        try {
          const games = await discoverGames(REPO_ROOT);
          const { catalog, mediaFiles } = await buildPublicCatalog(games, process.env.BASE_DOMAIN ?? "d20.zoto.io");
          if (pathname === "/catalog.json") {
            const body = JSON.stringify(catalog);
            res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-cache" });
            res.end(body);
            return;
          }
          const target = mediaFiles.get(pathname);
          if (target && (await serveStaticFile(req, res, target))) return;
        } catch (err) {
          res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
          res.end(err instanceof Error ? err.message : "Catalog error");
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [d20CatalogDev()],
  server: { host: "127.0.0.1", port: 5180 },
  preview: { host: "127.0.0.1", port: 5181 },
  build: { target: "es2023" },
});

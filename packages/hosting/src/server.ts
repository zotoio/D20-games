import { EventEmitter } from "node:events";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import type { Duplex } from "node:stream";
import { pathToFileURL } from "node:url";
import type { SiteCatalog } from "./manifest.ts";
import { resolveSafeFile, serveStaticFile } from "./range.ts";
import { normalizeBaseDomain, resolveHostTarget, retiredCowRedirectUrl } from "./routing.ts";

export interface HostedGameConfig {
  slug: string;
  title: string;
  distDir: string;
  hubModulePath?: string | null;
  wsPath?: string | null;
}

export interface MultiHostServerOptions {
  baseDomain?: string;
  landingDistDir: string;
  catalog: SiteCatalog;
  games: readonly HostedGameConfig[];
  /** Explicit allowlist mapping `/media/...` URL paths to absolute paths on disk. */
  mediaFiles?: ReadonlyMap<string, string>;
  /** Optional directory containing staged `media/<slug>/<file>` assets. */
  mediaRootDir?: string;
  trustProxy?: boolean;
  allowLocalhost?: boolean;
}

interface AttachedHub {
  wsPath: string;
  target: EventEmitter;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderUnknownSubdomainHtml(slug: string, baseDomain: string, games: readonly HostedGameConfig[]): string {
  const safeSlug = escapeHtml(slug || "unknown");
  const safeDomain = escapeHtml(baseDomain);
  const links = games
    .map(
      (g) =>
        `<li><a href="https://${escapeHtml(g.slug)}.${safeDomain}/">${escapeHtml(g.title)}</a> <code>${escapeHtml(g.slug)}.${safeDomain}</code></li>`,
    )
    .join("\n        ");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Unknown game — ${safeDomain}</title>
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #171923; color: #ecebe4; font: 16px/1.6 system-ui, sans-serif; padding: 24px; }
      main { max-width: 560px; background: #212533; border: 1px solid #484f67; border-radius: 14px; padding: 32px; }
      h1 { margin: 0 0 10px; font-size: 1.5rem; color: #e2a74a; }
      p { margin: 0 0 16px; color: #b9bed0; }
      ul { margin: 0 0 22px; padding-left: 20px; }
      li { margin: 8px 0; }
      a { color: #5ec2ba; text-decoration: none; }
      a:hover { text-decoration: underline; }
      code { color: #9097b0; font-size: 0.9em; }
      .cta { display: inline-block; padding: 10px 18px; border-radius: 8px; background: #e2a74a; color: #191c28; font-weight: 600; }
    </style>
  </head>
  <body>
    <main>
      <h1>Game not found: ${safeSlug}</h1>
      <p>No game is deployed at <code>${safeSlug}.${safeDomain}</code>. Choose one of the playable titles below or return to the D20 studio showcase.</p>
      <ul>
        ${links}
      </ul>
      <a class="cta" href="https://${safeDomain}/">Open ${safeDomain}</a>
    </main>
  </body>
</html>
`;
}

function readEffectiveHost(req: IncomingMessage, trustProxy: boolean): string | undefined {
  if (trustProxy) {
    const fwd = req.headers["x-forwarded-host"];
    if (typeof fwd === "string" && fwd.trim()) return fwd;
  }
  return req.headers.host;
}

/**
 * Creates a host-routed HTTP + WebSocket server hosting the D20 landing page on `baseDomain`
 * and every game on `<slug>.<baseDomain>`, with RFC 9110 Range support and host-isolated WebSocket hubs.
 */
export async function createMultiHostServer(options: MultiHostServerOptions): Promise<{
  server: http.Server;
  slugs: string[];
  close: () => Promise<void>;
}> {
  const baseDomain = normalizeBaseDomain(options.baseDomain ?? options.catalog.baseDomain ?? "d20.zoto.io");
  const trustProxy = options.trustProxy ?? false;
  const allowLocalhost = options.allowLocalhost ?? true;
  const gameBySlug = new Map<string, HostedGameConfig>();
  const hubsBySlug = new Map<string, AttachedHub>();

  for (const game of options.games) {
    gameBySlug.set(game.slug, game);
    if (game.hubModulePath) {
      const mod = (await import(pathToFileURL(game.hubModulePath).href)) as {
        attachHub?: (server: http.Server) => unknown;
      };
      if (typeof mod.attachHub !== "function") {
        throw new Error(`Game ${game.slug} hub ${game.hubModulePath} does not export attachHub()`);
      }
      const target = new EventEmitter();
      mod.attachHub(target as unknown as http.Server);
      hubsBySlug.set(game.slug, { wsPath: game.wsPath ?? "/api/ws", target });
    }
  }

  const slugs = new Set(gameBySlug.keys());
  const catalogJson = JSON.stringify(options.catalog);
  const mediaFiles = options.mediaFiles ?? new Map<string, string>();
  const mediaRootDir = options.mediaRootDir ? path.resolve(options.mediaRootDir) : null;
  const upgradedSockets = new Set<Duplex>();

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    let pathname = "/";
    let search = "";
    try {
      const parsed = new URL(req.url ?? "/", "http://localhost");
      pathname = parsed.pathname;
      search = parsed.search;
    } catch {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return;
    }

    if (pathname === "/healthz" || pathname === "/api/health") {
      const body = JSON.stringify({ ok: true, baseDomain, games: [...slugs] });
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "content-length": Buffer.byteLength(body),
        "x-content-type-options": "nosniff",
      });
      if (method === "HEAD") res.end();
      else res.end(body);
      return;
    }

    const effectiveHost = readEffectiveHost(req, trustProxy);
    const retired = retiredCowRedirectUrl(effectiveHost ?? "", pathname, baseDomain);
    if (retired) {
      res.writeHead(301, {
        location: retired,
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      });
      res.end();
      return;
    }

    const target = resolveHostTarget(effectiveHost, {
      baseDomain,
      slugs,
      allowLocalhost,
    });

    if (target.kind === "not-found") {
      const html = renderUnknownSubdomainHtml(target.slug, baseDomain, options.games);
      res.writeHead(404, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-length": Buffer.byteLength(html),
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      });
      if (method === "HEAD") res.end();
      else res.end(html);
      return;
    }

    if (target.kind === "landing") {
      if (pathname === "/catalog.json") {
        res.writeHead(200, {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-cache",
          "content-length": Buffer.byteLength(catalogJson),
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
        });
        if (method === "HEAD") res.end();
        else res.end(catalogJson);
        return;
      }

      if (pathname.startsWith("/media/")) {
        const directFile = mediaFiles.get(pathname);
        if (directFile && (await serveStaticFile(req, res, directFile))) return;
        if (mediaRootDir) {
          const safeMedia = resolveSafeFile(mediaRootDir, pathname.slice("/media/".length));
          if (safeMedia && (await serveStaticFile(req, res, safeMedia))) return;
        }
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const filePath = resolveSafeFile(options.landingDistDir, pathname);
      if (filePath && (await serveStaticFile(req, res, filePath))) return;
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const game = gameBySlug.get(target.slug)!;
    const hub = hubsBySlug.get(target.slug);
    if (hub && pathname === hub.wsPath) {
      const body = JSON.stringify({ ok: true, game: game.slug, ws: true });
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "content-length": Buffer.byteLength(body),
      });
      if (method === "HEAD") res.end();
      else res.end(body);
      return;
    }

    if (pathname === "/play") {
      res.writeHead(301, {
        location: `/play/${search}`,
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      });
      res.end();
      return;
    }

    const filePath = resolveSafeFile(game.distDir, pathname);
    if (filePath && (await serveStaticFile(req, res, filePath))) return;

    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  };

  const server = http.createServer((req, res) => {
    void handleRequest(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
    });
  });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    upgradedSockets.add(socket);
    socket.on("close", () => upgradedSockets.delete(socket));
    const target = resolveHostTarget(readEffectiveHost(req, trustProxy), {
      baseDomain,
      slugs,
      allowLocalhost,
    });
    const reqPath = (req.url ?? "").split("?")[0];
    if (target.kind === "game") {
      const hub = hubsBySlug.get(target.slug);
      if (hub && reqPath === hub.wsPath) {
        hub.target.emit("upgrade", req, socket, head);
        return;
      }
    }
    socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    socket.destroy();
  });

  server.on("close", () => {
    for (const hub of hubsBySlug.values()) {
      hub.target.emit("close");
    }
  });

  const close = (): Promise<void> =>
    new Promise((resolve, reject) => {
      // Hub timers and WebSocketServers listen for "close" on their EventEmitter shims.
      // Tear those down and drop upgraded sockets first: server.close() otherwise waits
      // until every live multiplayer client disconnects.
      for (const hub of hubsBySlug.values()) {
        hub.target.emit("close");
      }
      for (const socket of upgradedSockets) {
        socket.destroy();
      }
      upgradedSockets.clear();
      server.close((err) => (err ? reject(err) : resolve()));
      server.closeAllConnections();
    });

  return { server, slugs: [...slugs], close };
}

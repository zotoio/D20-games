import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";

export type ByteRangeResult =
  | { kind: "ok"; start: number; end: number }
  | { kind: "unsatisfiable" }
  | { kind: "invalid" };

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".vtt": "text/vtt; charset=utf-8",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".txt": "text/plain; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".task": "application/octet-stream",
};

const RANGE_RE = /^bytes=(\d*)-(\d*)$/;

/** Parses a single RFC 9110 `Range: bytes=start-end` header against a file size in bytes. */
export function parseByteRange(header: string, size: number): ByteRangeResult {
  const trimmed = header.trim();
  if (!trimmed.startsWith("bytes=")) return { kind: "invalid" };
  // Multi-range requests fall back to full 200 per RFC 9110 simplification.
  if (trimmed.includes(",")) return { kind: "invalid" };
  const match = RANGE_RE.exec(trimmed);
  if (!match) return { kind: "invalid" };

  const startStr = match[1] ?? "";
  const endStr = match[2] ?? "";
  if (!startStr && !endStr) return { kind: "invalid" };
  if (size <= 0) return { kind: "unsatisfiable" };

  if (!startStr) {
    const suffix = Number.parseInt(endStr, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return { kind: "unsatisfiable" };
    const start = Math.max(0, size - suffix);
    return { kind: "ok", start, end: size - 1 };
  }

  const start = Number.parseInt(startStr, 10);
  if (!Number.isFinite(start) || start < 0 || start >= size) return { kind: "unsatisfiable" };

  if (!endStr) {
    return { kind: "ok", start, end: size - 1 };
  }

  const rawEnd = Number.parseInt(endStr, 10);
  if (!Number.isFinite(rawEnd) || rawEnd < start) return { kind: "unsatisfiable" };
  return { kind: "ok", start, end: Math.min(rawEnd, size - 1) };
}

/** Resolves a URL pathname safely inside `rootDir`. Returns `null` on traversal or malformed escapes. */
export function resolveSafeFile(rootDir: string, rawPathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const resolvedRoot = path.resolve(rootDir);
  const relative = decoded.replace(/^\/+/, "");
  const target = relative === "" || relative.endsWith("/")
    ? path.resolve(resolvedRoot, relative, "index.html")
    : path.resolve(resolvedRoot, relative);

  if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) return null;
  // Block hidden dotfiles (e.g. .env, .git)
  const relFromRoot = path.relative(resolvedRoot, target);
  if (relFromRoot.split(path.sep).some((part) => part.startsWith("."))) return null;
  return target;
}

export function contentTypeFor(filePath: string): string {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

export function cacheControlFor(filePath: string, override?: string): string {
  if (override) return override;
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html" || ext === ".json") return "no-cache";
  if (filePath.includes(`${path.sep}assets${path.sep}`)) return "public, max-age=31536000, immutable";
  if (ext === ".mp4" || ext === ".webm" || ext === ".jpg" || ext === ".jpeg" || ext === ".png" || ext === ".webp") {
    return "public, max-age=86400";
  }
  return "public, max-age=3600";
}

export interface ServeFileOptions {
  cacheControl?: string;
}

/**
 * Streams a static file with RFC 9110 Byte-Range support (`206 Partial Content`, `416 Range Not Satisfiable`),
 * `Accept-Ranges: bytes`, `ETag` / `304 Not Modified`, `If-Range`, `HEAD`, and hardened response headers.
 */
export async function serveStaticFile(
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string,
  options: ServeFileOptions = {},
): Promise<boolean> {
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    info = await stat(filePath);
    if (!info.isFile()) return false;
  } catch {
    return false;
  }

  const size = info.size;
  const etag = `W/"${size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`;
  const lastModified = info.mtime.toUTCString();
  const baseHeaders: Record<string, string | number> = {
    "content-type": contentTypeFor(filePath),
    "accept-ranges": "bytes",
    etag,
    "last-modified": lastModified,
    "cache-control": cacheControlFor(filePath, options.cacheControl),
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  };

  const ifNoneMatch = req.headers["if-none-match"];
  if (typeof ifNoneMatch === "string" && ifNoneMatch.trim() === etag) {
    res.writeHead(304, baseHeaders);
    res.end();
    return true;
  }

  const rangeHeader = typeof req.headers.range === "string" ? req.headers.range : undefined;
  const ifRange = typeof req.headers["if-range"] === "string" ? req.headers["if-range"].trim() : undefined;
  const rangeAllowed = !ifRange || ifRange === etag || ifRange === lastModified;

  if (rangeHeader && rangeAllowed) {
    const parsed = parseByteRange(rangeHeader, size);
    if (parsed.kind === "unsatisfiable") {
      res.writeHead(416, {
        ...baseHeaders,
        "content-range": `bytes */${size}`,
        "content-length": 0,
      });
      res.end();
      return true;
    }
    if (parsed.kind === "ok") {
      const chunkLength = parsed.end - parsed.start + 1;
      res.writeHead(206, {
        ...baseHeaders,
        "content-range": `bytes ${parsed.start}-${parsed.end}/${size}`,
        "content-length": chunkLength,
      });
      if (req.method === "HEAD") {
        res.end();
        return true;
      }
      streamFile(filePath, res, { start: parsed.start, end: parsed.end });
      return true;
    }
  }

  res.writeHead(200, {
    ...baseHeaders,
    "content-length": size,
  });
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  streamFile(filePath, res);
  return true;
}

function streamFile(filePath: string, res: ServerResponse, opts?: { start: number; end: number }): void {
  const stream = createReadStream(filePath, opts);
  stream.on("error", () => {
    if (!res.headersSent) res.writeHead(500);
    res.destroy();
  });
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

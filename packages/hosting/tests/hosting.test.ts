import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import {
  RuntimeManifestSchema,
  buildPublicCatalog,
  createMultiHostServer,
  discoverGames,
  listedGames,
  gameLandingUrl,
  gamePlayUrl,
  parseByteRange,
  parseHostHeader,
  resolveHostTarget,
  resolveSafeFile,
  scanPublicDirectory,
  studioGuideUrl,
} from "../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

function requestRaw(
  port: number,
  reqPath: string,
  headers: Record<string, string> = {},
  method = "GET",
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: reqPath, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("host-based routing", () => {
  const slugs = new Set(["aegis-island", "helios-drift", "prism-overdrive"]);

  it("parses Host headers cleanly", () => {
    expect(parseHostHeader("D20.ZOTO.IO:443")).toBe("d20.zoto.io");
    expect(parseHostHeader("aegis-island.d20.zoto.io.")).toBe("aegis-island.d20.zoto.io");
    expect(parseHostHeader("aegis-island.d20.zoto.io, proxy.internal")).toBe("aegis-island.d20.zoto.io");
    expect(parseHostHeader("bad host/path")).toBe("");
  });

  it("routes apex, www, game subdomains, localhost subdomains, and unknown hosts", () => {
    expect(resolveHostTarget("d20.zoto.io", { baseDomain: "d20.zoto.io", slugs }).kind).toBe("landing");
    expect(resolveHostTarget("www.d20.zoto.io", { baseDomain: "d20.zoto.io", slugs }).kind).toBe("landing");
    expect(resolveHostTarget("aegis-island.d20.zoto.io", { baseDomain: "d20.zoto.io", slugs })).toEqual({
      kind: "game",
      slug: "aegis-island",
      host: "aegis-island.d20.zoto.io",
    });
    expect(resolveHostTarget("helios-drift.d20.zoto.io:443", { baseDomain: "d20.zoto.io", slugs })).toEqual({
      kind: "game",
      slug: "helios-drift",
      host: "helios-drift.d20.zoto.io",
    });
    expect(resolveHostTarget("prism-overdrive.localhost:5190", { baseDomain: "d20.zoto.io", slugs })).toEqual({
      kind: "game",
      slug: "prism-overdrive",
      host: "prism-overdrive.localhost",
    });
    expect(resolveHostTarget("missing.d20.zoto.io", { baseDomain: "d20.zoto.io", slugs }).kind).toBe("not-found");
    expect(resolveHostTarget("deep.aegis-island.d20.zoto.io", { baseDomain: "d20.zoto.io", slugs }).kind).toBe("not-found");
    expect(resolveHostTarget("beach-cows.d20.zoto.io", { baseDomain: "d20.zoto.io", slugs }).kind).toBe("not-found");
    expect(resolveHostTarget("fury-fluff.d20.zoto.io", { baseDomain: "d20.zoto.io", slugs }).kind).toBe("not-found");
  });

  it("computes production and local landing, play, and studio guide URLs", () => {
    expect(gamePlayUrl("aegis-island", "d20.zoto.io")).toBe("https://aegis-island.d20.zoto.io/play/");
    expect(gameLandingUrl("aegis-island", "d20.zoto.io")).toBe("https://aegis-island.d20.zoto.io/");
    expect(studioGuideUrl("d20.zoto.io")).toBe("https://d20.zoto.io/");
    expect(
      gamePlayUrl("helios-drift", "d20.zoto.io", { protocol: "https:", hostname: "d20.zoto.io", port: "" }),
    ).toBe("https://helios-drift.d20.zoto.io/play/");
    expect(
      gamePlayUrl("prism-overdrive", "d20.zoto.io", { protocol: "http:", hostname: "localhost", port: "5190" }),
    ).toBe("http://prism-overdrive.localhost:5190/play/");
    expect(
      studioGuideUrl("d20.zoto.io", { protocol: "http:", hostname: "aegis-island.d20.localhost", port: "5190" }),
    ).toBe("http://d20.localhost:5190/");
    expect(
      studioGuideUrl("d20.zoto.io", { protocol: "http:", hostname: "aegis-island.localhost", port: "5190" }),
    ).toBe("http://localhost:5190/");
  });
});

describe("byte-range parsing and path safety", () => {
  it("parses valid, open-ended, suffix, and unsatisfiable byte ranges", () => {
    expect(parseByteRange("bytes=0-9", 100)).toEqual({ kind: "ok", start: 0, end: 9 });
    expect(parseByteRange("bytes=90-", 100)).toEqual({ kind: "ok", start: 90, end: 99 });
    expect(parseByteRange("bytes=-10", 100)).toEqual({ kind: "ok", start: 90, end: 99 });
    expect(parseByteRange("bytes=0-9999", 100)).toEqual({ kind: "ok", start: 0, end: 99 });
    expect(parseByteRange("bytes=100-120", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseByteRange("bytes=50-20", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseByteRange("items=0-5", 100)).toEqual({ kind: "invalid" });
  });

  it("blocks directory traversal and dotfile reads", () => {
    const root = "/tmp/d20-test-root";
    expect(resolveSafeFile(root, "/index.html")).toBe(path.join(root, "index.html"));
    expect(resolveSafeFile(root, "/")).toBe(path.join(root, "index.html"));
    expect(resolveSafeFile(root, "/../etc/passwd")).toBeNull();
    expect(resolveSafeFile(root, "/%2e%2e/secret")).toBeNull();
    expect(resolveSafeFile(root, "/.env")).toBeNull();
    expect(resolveSafeFile(root, "/assets/.hidden")).toBeNull();
  });
});

describe("game discovery and catalog generation", () => {
  it("discovers all monorepo games with valid manifests and media", async () => {
    const games = await discoverGames(REPO_ROOT);
    const slugs = games.map((g) => g.slug);
    expect(slugs).toEqual([
      "aegis-island",
      "helios-drift",
      "prism-overdrive",
      "highland-fury",
      "quiet-hours",
      "facetfall",
    ]);

    expect(listedGames(games).map((g) => g.slug)).toEqual([
      "aegis-island",
      "helios-drift",
      "prism-overdrive",
      "highland-fury",
      "quiet-hours",
      "facetfall",
    ]);
    const { catalog, mediaFiles } = await buildPublicCatalog(games, "d20.zoto.io");
    expect(catalog.games).toHaveLength(6);
    expect(catalog.games.map((g) => g.slug)).toEqual([
      "aegis-island",
      "helios-drift",
      "prism-overdrive",
      "highland-fury",
      "quiet-hours",
      "facetfall",
    ]);
    expect(catalog.games[0]?.landingUrl).toBe("https://aegis-island.d20.zoto.io/");
    expect(catalog.games[0]?.playUrl).toBe("https://aegis-island.d20.zoto.io/play/");
    expect(catalog.games[0]?.multiplayer).toBe(true);
    expect(catalog.games[1]?.videos).toHaveLength(2);
    expect(catalog.games[2]?.prompts[0]?.text).toContain("psychedelic racing game");
    expect(catalog.games[3]?.landingUrl).toBe("https://highland-fury.d20.zoto.io/");
    expect(catalog.games[3]?.playUrl).toBe("https://highland-fury.d20.zoto.io/play/");
    expect(catalog.games[3]?.starterPrompts[0]?.prompt).not.toMatch(/\bThree\.js\b/);
    expect(catalog.games[4]?.landingUrl).toBe("https://quiet-hours.d20.zoto.io/");
    expect(catalog.games[4]?.playUrl).toBe("https://quiet-hours.d20.zoto.io/play/");
    expect(catalog.games[5]?.landingUrl).toBe("https://facetfall.d20.zoto.io/");
    expect(catalog.games[5]?.playUrl).toBe("https://facetfall.d20.zoto.io/play/");
    expect(catalog.games[0]?.starterPrompts[0]?.prompt).toContain("/D20-inception");
    expect(catalog.games[0]?.starterPrompts[0]?.prompt).not.toMatch(/\bThree\.js\b/);
    expect(catalog.games[2]?.starterPrompts[0]?.title).toMatch(/hover racing/i);
    expect(mediaFiles.size).toBeGreaterThan(15);
  });
});

describe("live multi-host HTTP + Range + WebSocket server", () => {
  let tmpDir: string;
  let port: number;
  let closeServer: () => Promise<void>;
  const videoPayload = Buffer.alloc(4096, 0x41);
  for (let i = 0; i < videoPayload.length; i++) videoPayload[i] = i % 251;

  beforeAll(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "d20-host-test-"));
    const landingDir = path.join(tmpDir, "landing");
    const aegisDir = path.join(tmpDir, "aegis");
    const heliosDir = path.join(tmpDir, "helios");
    const videoFile = path.join(tmpDir, "trailer.mp4");

    await mkdir(landingDir, { recursive: true });
    await mkdir(path.join(aegisDir, "play"), { recursive: true });
    await mkdir(heliosDir, { recursive: true });
    await writeFile(path.join(landingDir, "index.html"), "<!doctype html><title>D20 Studio</title>");
    await writeFile(path.join(aegisDir, "index.html"), "<!doctype html><title>Isle of Aegis</title>");
    await writeFile(path.join(aegisDir, "play", "index.html"), "<!doctype html><title>Isle of Aegis Play</title>");
    await writeFile(path.join(heliosDir, "index.html"), "<!doctype html><title>Helios Drift</title>");
    await writeFile(videoFile, videoPayload);

    const mediaFiles = new Map<string, string>([["/media/aegis-island/trailer.mp4", videoFile]]);
    const { server, close } = await createMultiHostServer({
      baseDomain: "d20.zoto.io",
      landingDistDir: landingDir,
      catalog: {
        schemaVersion: 1,
        baseDomain: "d20.zoto.io",
        studioName: "Open Game Studio (D20)",
        pluginVersion: "1.1.0",
        games: [],
      },
      games: [
        {
          slug: "aegis-island",
          title: "Isle of Aegis",
          distDir: aegisDir,
          hubModulePath: path.join(REPO_ROOT, "games/aegis-island/server/hub.mjs"),
          wsPath: "/api/ws",
        },
        {
          slug: "helios-drift",
          title: "Helios Drift",
          distDir: heliosDir,
        },
      ],
      mediaFiles,
      trustProxy: true,
    });
    closeServer = close;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await closeServer();
    await rm(tmpDir, { recursive: true, force: true });
  });

  it("routes landing, each game subdomain, healthz, and 404 unknown subdomain", async () => {
    const landing = await requestRaw(port, "/", { host: "d20.zoto.io" });
    expect(landing.status).toBe(200);
    expect(landing.body.toString()).toContain("D20 Studio");

    const aegis = await requestRaw(port, "/", { host: "aegis-island.d20.zoto.io" });
    expect(aegis.status).toBe(200);
    expect(aegis.body.toString()).toContain("Isle of Aegis");

    const aegisPlay = await requestRaw(port, "/play/", { host: "aegis-island.d20.zoto.io" });
    expect(aegisPlay.status).toBe(200);
    expect(aegisPlay.body.toString()).toContain("Isle of Aegis Play");

    const aegisPlayRedirect = await requestRaw(port, "/play?seed=1977", { host: "aegis-island.d20.zoto.io" });
    expect(aegisPlayRedirect.status).toBe(301);
    expect(aegisPlayRedirect.headers.location).toBe("/play/?seed=1977");

    const helios = await requestRaw(port, "/", { host: "helios-drift.d20.zoto.io" });
    expect(helios.status).toBe(200);
    expect(helios.body.toString()).toContain("Helios Drift");

    const health = await requestRaw(port, "/healthz", { host: "d20.zoto.io" });
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body.toString()).games).toEqual(["aegis-island", "helios-drift"]);

    const unknown = await requestRaw(port, "/", { host: "nonexistent.d20.zoto.io" });
    expect(unknown.status).toBe(404);
    expect(unknown.body.toString()).toContain("Game not found");
    expect(unknown.body.toString()).toContain("https://d20.zoto.io/");

    const beachHost = await requestRaw(port, "/", { host: "beach-cows.d20.zoto.io" });
    expect(beachHost.status).toBe(404);
    expect(beachHost.headers.location).toBeUndefined();
    const fluffHost = await requestRaw(port, "/", { host: "fury-fluff.d20.zoto.io" });
    expect(fluffHost.status).toBe(404);
    expect(fluffHost.headers.location).toBeUndefined();
    const beachPath = await requestRaw(port, "/beach-cows", { host: "d20.zoto.io" });
    expect(beachPath.status).toBe(404);
    expect(beachPath.headers.location).toBeUndefined();
    const fluffPath = await requestRaw(port, "/fury-fluff", { host: "d20.zoto.io" });
    expect(fluffPath.status).toBe(404);
    expect(fluffPath.headers.location).toBeUndefined();
  });

  it("streams video with 206 Partial Content, Content-Range, HEAD, If-Range, and 416", async () => {
    const head = await requestRaw(port, "/media/aegis-island/trailer.mp4", { host: "d20.zoto.io" }, "HEAD");
    expect(head.status).toBe(200);
    expect(head.headers["accept-ranges"]).toBe("bytes");
    expect(head.headers["content-type"]).toBe("video/mp4");
    expect(head.headers["content-length"]).toBe("4096");
    expect(head.body.length).toBe(0);

    const partial = await requestRaw(port, "/media/aegis-island/trailer.mp4", {
      host: "d20.zoto.io",
      range: "bytes=100-599",
    });
    expect(partial.status).toBe(206);
    expect(partial.headers["content-range"]).toBe("bytes 100-599/4096");
    expect(partial.headers["content-length"]).toBe("500");
    expect(partial.body.equals(videoPayload.subarray(100, 600))).toBe(true);

    const suffix = await requestRaw(port, "/media/aegis-island/trailer.mp4", {
      host: "d20.zoto.io",
      range: "bytes=-64",
    });
    expect(suffix.status).toBe(206);
    expect(suffix.headers["content-range"]).toBe("bytes 4032-4095/4096");
    expect(suffix.body.equals(videoPayload.subarray(4032))).toBe(true);

    const badRange = await requestRaw(port, "/media/aegis-island/trailer.mp4", {
      host: "d20.zoto.io",
      range: "bytes=9999-10000",
    });
    expect(badRange.status).toBe(416);
    expect(badRange.headers["content-range"]).toBe("bytes */4096");

    const mismatchIfRange = await requestRaw(port, "/media/aegis-island/trailer.mp4", {
      host: "d20.zoto.io",
      range: "bytes=0-10",
      "if-range": 'W/"stale"',
    });
    expect(mismatchIfRange.status).toBe(200);
    expect(mismatchIfRange.body.length).toBe(4096);
  });

  it("connects Isle of Aegis WebSocket hub on aegis-island host and rejects upgrades on other hosts", async () => {
    const welcome = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/api/ws`, {
        headers: { Host: "aegis-island.d20.zoto.io" },
      });
      ws.on("open", () => {
        ws.send(JSON.stringify({ t: "join", v: 2, room: "TEST1", name: "Scout", seed: 1977, pvp: false }));
      });
      ws.on("message", (data) => {
        const msg = JSON.parse(data.toString()) as Record<string, unknown>;
        ws.close();
        resolve(msg);
      });
      ws.on("error", reject);
    });
    expect(welcome.t).toBe("welcome");
    expect(welcome.room).toBe("TEST1");

    const rejected = await new Promise<boolean>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/api/ws`, {
        headers: { Host: "helios-drift.d20.zoto.io" },
      });
      ws.on("unexpected-response", (_req, res) => resolve(res.statusCode === 404));
      ws.on("error", () => resolve(true));
      ws.on("open", () => {
        ws.close();
        resolve(false);
      });
    });
    expect(rejected).toBe(true);
  });
});

describe("multiplayer shutdown", () => {
  it("closes cleanly while a multiplayer client is still connected", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "d20-host-shutdown-"));
    const landingDir = path.join(dir, "landing");
    const aegisDir = path.join(dir, "aegis");
    await mkdir(landingDir, { recursive: true });
    await mkdir(aegisDir, { recursive: true });
    await writeFile(path.join(landingDir, "index.html"), "<!doctype html><title>D20 Studio</title>");
    await writeFile(path.join(aegisDir, "index.html"), "<!doctype html><title>Isle of Aegis</title>");

    const { server, close } = await createMultiHostServer({
      baseDomain: "d20.zoto.io",
      landingDistDir: landingDir,
      catalog: {
        schemaVersion: 1,
        baseDomain: "d20.zoto.io",
        studioName: "Open Game Studio (D20)",
        pluginVersion: "1.1.0",
        games: [],
      },
      games: [
        {
          slug: "aegis-island",
          title: "Isle of Aegis",
          distDir: aegisDir,
          hubModulePath: path.join(REPO_ROOT, "games/aegis-island/server/hub.mjs"),
          wsPath: "/api/ws",
        },
      ],
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const shutdownPort = (server.address() as AddressInfo).port;

    const ws = new WebSocket(`ws://127.0.0.1:${shutdownPort}/api/ws`, {
      headers: { Host: "aegis-island.d20.zoto.io" },
    });
    await new Promise<void>((resolve, reject) => {
      ws.on("open", () => {
        ws.send(JSON.stringify({ t: "join", v: 2, room: "TEST2", name: "Scout", seed: 1977, pvp: false }));
      });
      ws.on("message", () => resolve());
      ws.on("error", reject);
    });

    const started = Date.now();
    await close();
    expect(Date.now() - started).toBeLessThan(2000);
    ws.terminate();
    await rm(dir, { recursive: true, force: true });
  });
});

describe("runtime manifest validation", () => {
  it("accepts a staged runtime manifest and rejects traversal slugs", () => {
    const catalog = {
      schemaVersion: 1 as const,
      baseDomain: "d20.zoto.io",
      studioName: "Open Game Studio (D20)",
      pluginVersion: "1.1.0",
      games: [],
    };
    expect(
      RuntimeManifestSchema.parse({
        schemaVersion: 1,
        baseDomain: "d20.zoto.io",
        games: [{ slug: "aegis-island", title: "Isle of Aegis", wsPath: "/api/ws" }],
        catalog,
      }).games[0]?.slug,
    ).toBe("aegis-island");

    expect(() =>
      RuntimeManifestSchema.parse({
        schemaVersion: 1,
        baseDomain: "d20.zoto.io",
        games: [{ slug: "../etc", title: "Nope" }],
        catalog,
      }),
    ).toThrow();
  });
});

describe("public artifact scanner", () => {
  it("flags leaked secrets and forbidden files, passes clean output", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "d20-scan-"));
    try {
      await writeFile(path.join(dir, "index.html"), "<!doctype html><h1>Clean</h1>");
      const clean = await scanPublicDirectory(dir);
      expect(clean.findings).toHaveLength(0);

      await writeFile(path.join(dir, ".env"), "SECRET=123");
      await writeFile(path.join(dir, "leak.js"), "const k = 'ghp_123456789012345678901234567890123456';");
      const dirty = await scanPublicDirectory(dir);
      expect(dirty.findings.map((f) => f.rule)).toContain("forbidden-filename");
      expect(dirty.findings.map((f) => f.rule)).toContain("github-pat");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

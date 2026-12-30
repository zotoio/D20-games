import { SLUG_RE } from "./manifest.ts";

export type HostTarget =
  | { kind: "landing"; host: string }
  | { kind: "game"; slug: string; host: string }
  | { kind: "not-found"; slug: string; host: string };

export interface ResolveHostOptions {
  baseDomain: string;
  slugs: ReadonlySet<string>;
  allowLocalhost?: boolean;
}

const HOST_CHAR_RE = /^[a-z0-9.-]+$/;

/** Normalizes a domain like `D20.zoto.io.` to `d20.zoto.io`. */
export function normalizeBaseDomain(domain: string): string {
  const clean = domain.trim().toLowerCase().replace(/\.+$/, "");
  if (!clean || !HOST_CHAR_RE.test(clean) || clean.includes("..")) {
    throw new Error(`Invalid base domain: ${domain}`);
  }
  return clean;
}

/** Extracts the lowercase hostname without port from an HTTP Host / X-Forwarded-Host header. */
export function parseHostHeader(raw: string | undefined): string {
  if (!raw) return "";
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first) return "";
  if (first.startsWith("[")) {
    const end = first.indexOf("]");
    return end === -1 ? "" : first.slice(0, end + 1);
  }
  const colon = first.indexOf(":");
  const host = (colon === -1 ? first : first.slice(0, colon)).replace(/\.+$/, "");
  if (!host || host.length > 253) return "";
  return HOST_CHAR_RE.test(host) ? host : "";
}

/** Retired cow-game slugs that 301 to Highland Fury after consolidation. */
export const RETIRED_COW_SLUGS = new Set(["beach-cows", "fury-fluff"]);

/** Canonical play URL the retired cow games redirect to. */
export const HIGHLAND_FURY_PLAY_URL = "https://highland-fury.d20.zoto.io/play/";

const RETIRED_PATH_RE = /^\/(beach-cows|fury-fluff)(?:\/.*)?$/;

/** Returns the Highland Fury play URL when this host or landing path is a retired cow game. */
export function retiredCowRedirectUrl(rawHost: string, pathname: string, baseDomain: string): string | null {
  const host = parseHostHeader(rawHost);
  const cleanDomain = normalizeBaseDomain(baseDomain);
  const suffix = `.${cleanDomain}`;
  if (host.endsWith(suffix)) {
    const sub = host.slice(0, -suffix.length);
    if (RETIRED_COW_SLUGS.has(sub)) return HIGHLAND_FURY_PLAY_URL;
  }
  for (const localSuffix of [".d20.localhost", ".localhost"]) {
    if (host.endsWith(localSuffix)) {
      const sub = host.slice(0, -localSuffix.length);
      if (RETIRED_COW_SLUGS.has(sub)) return HIGHLAND_FURY_PLAY_URL;
    }
  }
  if (RETIRED_PATH_RE.test(pathname)) return HIGHLAND_FURY_PLAY_URL;
  return null;
}

/** Resolves an incoming Host header to the landing page, a discovered game slug, or 404. */
export function resolveHostTarget(rawHost: string | undefined, options: ResolveHostOptions): HostTarget {
  const baseDomain = normalizeBaseDomain(options.baseDomain);
  const allowLocalhost = options.allowLocalhost ?? true;
  const host = parseHostHeader(rawHost);

  if (!host) {
    return allowLocalhost ? { kind: "landing", host: "localhost" } : { kind: "not-found", slug: "", host: "" };
  }

  if (host === baseDomain || host === `www.${baseDomain}`) {
    return { kind: "landing", host };
  }

  const suffix = `.${baseDomain}`;
  if (host.endsWith(suffix)) {
    const sub = host.slice(0, -suffix.length);
    if (SLUG_RE.test(sub) && options.slugs.has(sub)) {
      return { kind: "game", slug: sub, host };
    }
    return { kind: "not-found", slug: sub, host };
  }

  if (allowLocalhost) {
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "d20.localhost") {
      return { kind: "landing", host };
    }
    for (const localSuffix of [".d20.localhost", ".localhost"]) {
      if (host.endsWith(localSuffix)) {
        const sub = host.slice(0, -localSuffix.length);
        if (SLUG_RE.test(sub) && options.slugs.has(sub)) {
          return { kind: "game", slug: sub, host };
        }
        return { kind: "not-found", slug: sub, host };
      }
    }
  }

  return { kind: "not-found", slug: host, host };
}

/** Browser play build path on each game subdomain (landing page is `/`). */
export const GAME_PLAY_PATH = "/play/";

function gameSubdomainOrigin(
  slug: string,
  baseDomain: string,
  currentLocation?: { protocol: string; hostname: string; port: string },
): string {
  const cleanDomain = normalizeBaseDomain(baseDomain);
  if (!currentLocation) {
    return `https://${slug}.${cleanDomain}`;
  }
  const hostname = currentLocation.hostname.toLowerCase();
  const portPart = currentLocation.port ? `:${currentLocation.port}` : "";
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
    return `${currentLocation.protocol}//${slug}.localhost${portPart}`;
  }
  if (hostname === "d20.localhost") {
    return `${currentLocation.protocol}//${slug}.d20.localhost${portPart}`;
  }
  if (hostname === cleanDomain || hostname === `www.${cleanDomain}`) {
    return `${currentLocation.protocol}//${slug}.${cleanDomain}${portPart}`;
  }
  return `https://${slug}.${cleanDomain}`;
}

/**
 * Computes the showcase landing URL for a game slug.
 * In production (`d20.zoto.io`) this returns `https://<slug>.d20.zoto.io/`.
 */
export function gameLandingUrl(
  slug: string,
  baseDomain: string,
  currentLocation?: { protocol: string; hostname: string; port: string },
): string {
  return `${gameSubdomainOrigin(slug, baseDomain, currentLocation)}/`;
}

/**
 * Computes the playable URL for a game slug given the viewer's current location.
 * In production (`d20.zoto.io`) this returns `https://<slug>.d20.zoto.io/play/`.
 */
export function gamePlayUrl(
  slug: string,
  baseDomain: string,
  currentLocation?: { protocol: string; hostname: string; port: string },
): string {
  const origin = gameSubdomainOrigin(slug, baseDomain, currentLocation);
  return `${origin}${GAME_PLAY_PATH}`;
}

/**
 * Open Game Studio guide home on the base domain from the current viewer location.
 */
export function studioGuideUrl(
  baseDomain: string,
  currentLocation?: { protocol: string; hostname: string; port: string },
): string {
  const cleanDomain = normalizeBaseDomain(baseDomain);
  if (!currentLocation) return `https://${cleanDomain}/`;
  const hostname = currentLocation.hostname.toLowerCase();
  const portPart = currentLocation.port ? `:${currentLocation.port}` : "";
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
    return `${currentLocation.protocol}//localhost${portPart}/`;
  }
  if (hostname === cleanDomain || hostname === `www.${cleanDomain}`) {
    return `${currentLocation.protocol}//${cleanDomain}${portPart}/`;
  }
  if (hostname === "d20.localhost" || hostname.endsWith(".d20.localhost") || hostname.endsWith(".localhost")) {
    const guideHost = hostname.endsWith(".d20.localhost") || hostname === "d20.localhost" ? "d20.localhost" : "localhost";
    return `${currentLocation.protocol}//${guideHost}${portPart}/`;
  }
  return `https://${cleanDomain}/`;
}

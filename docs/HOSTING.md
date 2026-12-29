# Multi-Game Subdomain Hosting (`d20.zoto.io`)

`D20-games` hosts the Open Game Studio showcase landing page and every game in `games/*` from a single hardened Node HTTP/WebSocket container using `Host` header routing.

## URL Layout

| Host | Target | Notes |
| --- | --- | --- |
| `https://d20.zoto.io` (and `www.d20.zoto.io`) | `apps/landing/dist` | Munsell-styled showcase, `/catalog.json`, curated `/media/<slug>/*` |
| `https://aegis-island.d20.zoto.io` | `games/aegis-island/dist` | Per-game D20 showcase landing at `/`; playable build at `/play/` + `/api/ws` multiplayer WebSocket hub |
| `https://helios-drift.d20.zoto.io` | `games/helios-drift/dist` | Showcase landing at `/`; playable build at `/play/` + HTTP Range streaming for `intro-*.webm` |
| `https://prism-overdrive.d20.zoto.io` | `games/prism-overdrive/dist` | Showcase landing at `/`; playable build at `/play/` + MediaPipe `.wasm` / `.task` assets |
| `https://<new-slug>.d20.zoto.io` | `games/<new-slug>/dist` | Auto-discovered on rebuild with zero server or nginx edits. Set `"listed": false` in `d20-game.json` to keep a prototype out of the public catalog and production host |
| Any unknown or multi-level host | `404 Not Found` | Clean HTML 404 linking back to `https://d20.zoto.io` |

Health endpoints `/healthz` and `/api/health` return JSON on any host for Docker and reverse-proxy health checks.

## Adding a Future Game

1. Run `pnpm new-game <slug> "<Title>"` (or create `games/<slug>/` with `package.json` and `d20-game.json`).
2. Populate `games/<slug>/d20-game.json` (validated by `GameManifestSchema` in `packages/hosting/src/manifest.ts`) with:
   - `title`, `tagline`, `summary`, `genre`, `status`, `accentMunsell`
   - `prompts[]` (exact generation prompts + model/date/effort metadata)
   - `videos[]` and `screenshots[]` (paths relative to `games/<slug>/`)
3. Run `pnpm check` (`lint`, `typecheck`, `test`, `build`, `scan:public`).
4. Rebuild the `d20-games` container. No changes to `packages/hosting`, `apps/landing`, or `zoto-sites` nginx config are required.

Only media explicitly declared in `d20-game.json` is staged into `/media/<slug>/*`. Private source code, design docs, QA logs, and secrets are never copied into the runtime stage and are checked by `pnpm scan:public`.

## Local Development & Verification

```bash
# 1. Build landing + all games + catalog.json + public leak scan
pnpm build && pnpm scan:public

# 2. Start the multi-host server (loopback only by default)
pnpm host
```

Test every host locally using `.localhost` subdomains (modern Chromium, Firefox, and curl resolve `*.localhost` to `127.0.0.1` without `/etc/hosts` edits):

- Landing: `http://localhost:5190/` (or `http://d20.localhost:5190/`)
- Isle of Aegis: `http://aegis-island.localhost:5190/` (WebSocket: `ws://aegis-island.localhost:5190/api/ws`)
- Helios Drift: `http://helios-drift.localhost:5190/`
- Prism Overdrive: `http://prism-overdrive.localhost:5190/`

Or simulate production `Host` headers directly:

```bash
curl -sI -H "Host: d20.zoto.io" http://127.0.0.1:5190/
curl -sI -H "Host: aegis-island.d20.zoto.io" http://127.0.0.1:5190/
curl -sI -H "Host: d20.zoto.io" -H "Range: bytes=0-1023" http://127.0.0.1:5190/media/aegis-island/video-gameplay-trailer-gameplay-trailer.mp4
```

## Production Architecture (`zoto-sites` Companion Setup)

`zotoio/D20-games` is a **private** repository while `zotoio/zoto-sites` is **public**. Following the existing `zoto-sites` private-backend convention (`studio`, `botz-mcp`):

1. `zotoio/zoto-sites` stores ONLY the public reverse-proxy configuration (`sites/d20.zoto.io.json`, generated `nginx-conf/d20.zoto.io.conf`, and `compose/projects/d20-games.yml`) with zero private game source or data.
2. On the `zoto-sites` DigitalOcean droplet (`170.64.250.36`, `syd1`), `zotoio/D20-games` is cloned into the gitignored directory `backends/d20-games/`.
3. `compose/projects/d20-games.yml` builds the multi-stage `Dockerfile` in `backends/d20-games/` as a hardened non-root, read-only container (`user: "1000:1000"`, `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges: true`) listening internally on `d20-games:4320`.
4. `hardened-nginx` proxies `d20.zoto.io` and `*.d20.zoto.io` to `http://d20-games:4320` with:
   - `Host` preservation (`$host`) and `X-Forwarded-Host` / `X-Forwarded-Proto`
   - WebSocket upgrade support (`Upgrade` / `Connection` map) for `aegis-island.d20.zoto.io/api/ws`
   - `proxy_buffering off` so HTTP `206 Partial Content` byte-range video seeking streams smoothly
   - Dynamic Docker DNS (`resolver 127.0.0.11`) so nginx starts cleanly even when `d20-games` is stopped

## Cloudflare DNS & Nested-Subdomain TLS Caveat (`*.d20.zoto.io`)

**Important:** Cloudflare's free **Universal SSL** certificate covers ONLY `zoto.io` and first-level `*.zoto.io`. It covers `d20.zoto.io`, **NOT** second-level `*.d20.zoto.io` (`aegis-island.d20.zoto.io`, `helios-drift.d20.zoto.io`, `prism-overdrive.d20.zoto.io`). Proxying `*.d20.zoto.io` through Cloudflare without an edge certificate covering `*.d20.zoto.io` causes `ERR_SSL_VERSION_OR_CIPHER_MISMATCH` in browsers.

Choose one of two clean TLS options:

### Option A (Recommended if keeping Cloudflare proxy/CDN): Cloudflare Advanced Certificate Manager (ACM) or Total TLS
1. In Cloudflare Dashboard for `zoto.io` → **SSL/TLS → Edge Certificates**:
   - Enable **Advanced Certificate Manager** (or **Total TLS**), and order an edge certificate covering `d20.zoto.io` and `*.d20.zoto.io`.
2. Add DNS records in Cloudflare pointing to `170.64.250.36` (Proxied / Orange Cloud):
   - `A` record: `d20` → `170.64.250.36` (Proxied)
   - `A` record: `*.d20` → `170.64.250.36` (Proxied; or explicit `aegis-island.d20`, `helios-drift.d20`, `prism-overdrive.d20`)
3. On the origin droplet (`zoto-sites`), ensure the origin certificate covers `d20.zoto.io` and `*.d20.zoto.io` (e.g. a Cloudflare Origin CA certificate or Let's Encrypt DNS-01 wildcard cert mounted for `d20.zoto.io`), with Cloudflare SSL mode set to **Full (strict)**.

### Option B (Zero Cloudflare paid add-on): DNS-Only (Grey Cloud) + Let's Encrypt DNS-01 Wildcard on Droplet
1. Add DNS records in Cloudflare pointing to `170.64.250.36` with **Proxy status = DNS only (Grey Cloud)**:
   - `A` record: `d20` → `170.64.250.36` (DNS only)
   - `A` record: `*.d20` → `170.64.250.36` (DNS only)
2. Issue a Let's Encrypt wildcard certificate on the droplet using DNS-01 (`certbot-dns-cloudflare`) covering `-d d20.zoto.io -d '*.d20.zoto.io'` (note: HTTP-01 cannot issue wildcard certs, though explicit per-game subdomains like `aegis-island.d20.zoto.io` can use HTTP-01 if preferred over a wildcard).

## Droplet Deployment Steps (after PRs are reviewed & merged)

```bash
# On the zoto-sites droplet (170.64.250.36):
cd /path/to/zoto-sites

# 1. Clone or pull the private D20-games repo into the gitignored backends directory
git clone https://github.com/zotoio/D20-games.git backends/d20-games
# (or: git -C backends/d20-games pull --ff-only origin main)

# 2. Build and start the hardened d20-games backend container
docker compose -f compose/projects/d20-games.yml up -d --build

# 3. Deploy updated zoto-sites nginx config (after merging the zoto-sites PR to main)
./scripts/deploy-sites.sh
```

# Multi-stage hardened production container for d20.zoto.io and *.d20.zoto.io.
# Serves only built public bundles, curated showcase media, and per-game WebSocket hubs.

FROM node:22-alpine AS builder
WORKDIR /build
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY api/ api/
COPY packages/ packages/
COPY apps/ apps/
COPY games/ games/
COPY scripts/ scripts/

RUN pnpm install --frozen-lockfile \
 && pnpm run build \
 && pnpm --filter @demos/hosting --prod --legacy deploy /app \
 && node scripts/stage-runtime.mjs /app/runtime

FROM node:22-alpine AS runtime
WORKDIR /app

# Strip package managers from the runtime image (matches zoto-sites hardened image policy).
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg

COPY --from=builder --chown=1000:1000 /app /app

USER 1000:1000

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4320 \
    BASE_DOMAIN=d20.zoto.io \
    TRUST_PROXY=1 \
    ALLOW_LOCALHOST=1 \
    D20_RUNTIME_DIR=/app/runtime

EXPOSE 4320

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4320)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "/app/src/cli.ts"]

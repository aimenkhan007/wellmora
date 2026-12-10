# Multi-stage image for the Wellmora API (Express + Prisma + WebSocket signalling).
# Build from the repo root:  docker build -f infra/api.Dockerfile -t wellmora-api .

# ---- build: install the workspace, then cut a production-only copy of the API ----
FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile --filter @wellmora/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
# `deploy` copies the API, its prod dependencies and the shared package into /out;
# Prisma's postinstall generates the client there.
RUN pnpm --filter @wellmora/api deploy --prod /out \
 && cd /out && npx prisma generate \
 && rm -rf test vitest.config.ts .env .pgdata .pgdata-test

# ---- runtime ----
FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
# Apply migrations, then start. An empty database is seeded with fictional demo data on boot.
CMD ["sh", "-c", "npx prisma migrate deploy && node --import tsx src/server.ts"]

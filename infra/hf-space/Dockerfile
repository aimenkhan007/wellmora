# Wellmora API as a Hugging Face Space (Docker SDK, free CPU, no card needed).
# Upload this file to the Space as `Dockerfile`, next to the README.md from this folder.
# It builds the API from the public GitHub repo. Unless DATABASE_URL is set in the Space settings, Postgres
# runs inside the container; its data resets when the Space restarts, and the API reseeds the demo on boot.

# ---- build: clone the repo, install the API workspace, cut a production-only copy ----
FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends git openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
ARG REPO=https://github.com/aimenkhan007/wellmora.git
ARG BRANCH=main
# A "Factory rebuild" in the Space settings (or the CI deploy job) re-runs this clone and picks up the latest main.
RUN git clone --depth 1 --branch "$BRANCH" "$REPO" /repo
WORKDIR /repo
RUN pnpm install --frozen-lockfile --filter @wellmora/api...
RUN pnpm --filter @wellmora/api deploy --prod /out \
 && cd /out && npx prisma generate \
 && rm -rf test vitest.config.ts .env .pgdata .pgdata-test \
 && cp /repo/infra/hf-space/start.sh /out/start.sh

# ---- runtime: API + a local Postgres, running as uid 1000 as Spaces require ----
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends postgresql openssl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=7860 \
    COOKIE_SECURE=true \
    DEMO_MODE=true \
    DEMO_NIGHTLY_RESET=true \
    STUN_URLS=stun:stun.l.google.com:19302 \
    CORS_ORIGINS=https://wellmora-staff.vercel.app,https://wellmora.pages.dev,https://wellmora-app.pages.dev
WORKDIR /app
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 7860
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["sh", "/app/start.sh"]

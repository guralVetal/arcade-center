# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME="/pnpm" PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
# Chromium runtime deps for Puppeteer
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 libatk1.0-0 \
    libcups2 libdrm2 libgbm1 libnspr4 libnss3 libpango-1.0-0 libxcomposite1 \
    libxdamage1 libxfixes3 libxrandr2 libxshmfence1 libxkbcommon0 libcairo2 wget xdg-utils \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /repo
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY apps/scraper/package.json ./apps/scraper/
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/
COPY packages/shared/package.json ./packages/shared/
COPY packages/db/package.json ./packages/db/
COPY packages/scraper/package.json ./packages/scraper/
RUN pnpm install --frozen-lockfile

FROM base AS dev
COPY . .
CMD ["pnpm", "--filter", "@app/scraper", "dev"]

FROM base AS build
COPY . .
# Chrome for Puppeteer is downloaded by its postinstall into PUPPETEER_CACHE_DIR during deploy
ENV PUPPETEER_CACHE_DIR=/out/.cache/puppeteer
RUN pnpm --filter "@app/scraper..." build \
 && pnpm --filter @app/scraper deploy --prod /out

FROM node:22-bookworm-slim AS prod
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 libatk1.0-0 \
    libcups2 libdrm2 libgbm1 libnspr4 libnss3 libpango-1.0-0 libxcomposite1 \
    libxdamage1 libxfixes3 libxrandr2 libxshmfence1 libxkbcommon0 libcairo2 wget xdg-utils \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PUPPETEER_CACHE_DIR=/app/.cache/puppeteer
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
CMD ["node", "dist/index.js"]

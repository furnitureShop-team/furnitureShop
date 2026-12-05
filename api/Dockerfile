# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# Backend (NestJS + Prisma). Final targets:
#   runtime  — the API server (production dependencies only)
#   migrate  — one-shot image that runs `prisma migrate deploy`
# ---------------------------------------------------------------------------

ARG NODE_VERSION=24.22.2

FROM node:${NODE_VERSION}-bookworm-slim AS base
# OpenSSL is required by the Prisma query engine.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- all dependencies (build + migrations) ----
FROM base AS deps
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci

# ---- build ----
FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build

# ---- production dependencies only ----
FROM base AS prod-deps
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts \
 && npm rebuild bcrypt
# Generated Prisma client (typed client + query engine) from the build stage.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma

# ---- migrations ----
FROM deps AS migrate
ENV NODE_ENV=production
COPY prisma ./prisma
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- API runtime ----
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3001
COPY --chown=node:node package.json ./
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node public ./public
RUN mkdir -p public/uploads && chown -R node:node public
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/categories').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

# syntax=docker/dockerfile:1.7
# targets: runtime (API), migrate (prisma migrate deploy)

ARG NODE_VERSION=24.22.2

FROM node:${NODE_VERSION}-bookworm-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# deps
FROM base AS deps
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci

# build
FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build

# prod deps
FROM base AS prod-deps
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts \
 && npm rebuild bcrypt
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma

# migrations
FROM deps AS migrate
ENV NODE_ENV=production
COPY prisma ./prisma
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# runtime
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

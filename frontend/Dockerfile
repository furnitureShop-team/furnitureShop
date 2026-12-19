# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# Frontend (Next.js). API_URL_SERVER is baked into rewrites and image
# remotePatterns at build time. PUBLIC_API_URL may select a separate public
# image origin; when omitted it falls back to API_URL_SERVER.
# ---------------------------------------------------------------------------

ARG NODE_VERSION=24.22.2

FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci
ARG API_URL_SERVER
ARG PUBLIC_API_URL
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ENV API_URL_SERVER=${API_URL_SERVER} \
    PUBLIC_API_URL=${PUBLIC_API_URL} \
    NEXT_PUBLIC_GOOGLE_CLIENT_ID=${NEXT_PUBLIC_GOOGLE_CLIENT_ID} \
    NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN test -n "$API_URL_SERVER" || (echo "API_URL_SERVER build arg is required" && exit 1)
RUN npm run build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
WORKDIR /app
ARG API_URL_SERVER
ARG PUBLIC_API_URL
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    API_URL_SERVER=${API_URL_SERVER} \
    PUBLIC_API_URL=${PUBLIC_API_URL}
# next.config.ts imports from src/, so the whole built project is kept.
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/ru',{redirect:'manual'}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["node_modules/.bin/next", "start"]

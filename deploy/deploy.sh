#!/usr/bin/env bash
# Runs on the server. Called by GitHub Actions:
#   IMAGE_TAG=<git sha> IMAGE_PREFIX=ghcr.io/<owner>/furnitureshop ./deploy.sh
# Steps: pull images -> back up DB -> run migrations -> restart app -> health check
# -> roll back app containers to the previous release if the health check fails.
set -Eeuo pipefail

cd "$(dirname "$0")"

: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${IMAGE_PREFIX:?IMAGE_PREFIX is required}"

if [[ ! -f .env ]]; then
  echo "ERROR: $(pwd)/.env is missing. Create it from .env.production.example." >&2
  exit 1
fi

set -a; source .env; set +a

missing=()
for var in SITE_DOMAIN API_DOMAIN ACME_EMAIL POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD \
           JWT_SECRET JWT_REFRESH_SECRET INGRESS_SHARED_SECRET; do
  [[ -n "${!var:-}" ]] || missing+=("$var")
done
if (( ${#missing[@]} )); then
  echo "ERROR: empty in .env: ${missing[*]}" >&2
  exit 1
fi

export IMAGE_API="${IMAGE_PREFIX}-api"
export IMAGE_MIGRATE="${IMAGE_PREFIX}-api-migrate"
export IMAGE_FRONTEND="${IMAGE_PREFIX}-frontend"
export IMAGE_TAG

COMPOSE=(docker compose -f docker-compose.prod.yml)
PREVIOUS_TAG="$(cat .release 2>/dev/null || true)"

log() { printf '\n==> %s\n' "$*"; }

health_check() {
  local i
  for i in $(seq 1 40); do
    local api_state fe_state
    api_state="$(docker inspect -f '{{.State.Health.Status}}' "$("${COMPOSE[@]}" ps -q api)" 2>/dev/null || echo none)"
    fe_state="$(docker inspect -f '{{.State.Health.Status}}' "$("${COMPOSE[@]}" ps -q frontend)" 2>/dev/null || echo none)"
    if [[ "$api_state" == healthy && "$fe_state" == healthy ]]; then
      # End-to-end check through Caddy (HTTPS) as a user would see it.
      local site api
      site="$(curl -sS -L -o /dev/null --max-time 15 -w '%{http_code}' "https://${SITE_DOMAIN}/" 2>/dev/null || true)"
      api="$(curl -sS -o /dev/null --max-time 15 -w '%{http_code}' "https://${API_DOMAIN}/categories" 2>/dev/null || true)"
      [[ "$site" == 200 && "$api" == 200 ]] && return 0
      echo "  site: HTTP ${site:-none}, api: HTTP ${api:-none}, retrying..."
    fi
    sleep 5
  done
  return 1
}

log "Pulling images for ${IMAGE_TAG}"
"${COMPOSE[@]}" --profile tools pull migrate api frontend
"${COMPOSE[@]}" pull db caddy

log "Starting database"
"${COMPOSE[@]}" up -d --wait db

log "Backing up database"
mkdir -p backups
backup_file="backups/${POSTGRES_DB}_$(date +%Y%m%d_%H%M%S)_before_${IMAGE_TAG:0:7}.sql.gz"
"${COMPOSE[@]}" exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip > "$backup_file"
ls -1t backups/*.sql.gz | tail -n +"$(( ${BACKUP_KEEP:-14} + 1 ))" | xargs -r rm -f
echo "Saved $backup_file"

log "Applying migrations (prisma migrate deploy)"
"${COMPOSE[@]}" --profile tools run --rm migrate

log "Starting application"
"${COMPOSE[@]}" up -d --remove-orphans api frontend caddy

log "Health check"
if health_check; then
  echo "$IMAGE_TAG" > .release
  docker image prune -af --filter "until=168h" >/dev/null || true
  log "Release ${IMAGE_TAG} is live at https://${SITE_DOMAIN}"
  exit 0
fi

echo "ERROR: health check failed for ${IMAGE_TAG}" >&2
"${COMPOSE[@]}" logs --tail=80 api frontend >&2 || true

if [[ -n "$PREVIOUS_TAG" && "$PREVIOUS_TAG" != "$IMAGE_TAG" ]]; then
  log "Rolling back application to ${PREVIOUS_TAG}"
  export IMAGE_TAG="$PREVIOUS_TAG"
  "${COMPOSE[@]}" up -d api frontend
  echo "Rolled back app containers. Database migrations are NOT reverted;" >&2
  echo "if needed restore from ${backup_file}." >&2
fi
exit 1

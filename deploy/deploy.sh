#!/usr/bin/env bash
# Called from GitHub Actions:
#   IMAGE_TAG=<sha> IMAGE_PREFIX=ghcr.io/<owner>/<repo> ./deploy.sh
# pull -> tls cert (first run) -> backup db -> migrate -> restart -> health check -> rollback
set -Eeuo pipefail
cd "$(dirname "$0")"

: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${IMAGE_PREFIX:?IMAGE_PREFIX is required}"

if [[ ! -f .env ]]; then
  echo "ERROR: $(pwd)/.env not found (see .env.production.example)" >&2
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

echo "$IMAGE_PREFIX" > .image-prefix
previous_tag="$(cat .release 2>/dev/null || true)"
dc() { IMAGE_TAG="$1" ./dc "${@:2}"; }

log() { printf '\n==> %s\n' "$*"; }

healthy() {
  local service="$1" id
  id="$(dc "$IMAGE_TAG" ps -q "$service")"
  [[ -n "$id" && "$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null)" == healthy ]]
}

health_check() {
  local site api
  for _ in $(seq 1 40); do
    if healthy api && healthy frontend; then
      site="$(curl -sS -L -o /dev/null --max-time 15 -w '%{http_code}' "https://$SITE_DOMAIN/" 2>/dev/null || true)"
      api="$(curl -sS -o /dev/null --max-time 15 -w '%{http_code}' "https://$API_DOMAIN/categories" 2>/dev/null || true)"
      [[ "$site" == 200 && "$api" == 200 ]] && return 0
      echo "  site: ${site:-none}, api: ${api:-none}"
    fi
    sleep 5
  done
  return 1
}

# Issues the certificate once (and again if the domains change).
# Port 80 must be free for certbot --standalone, so the proxy is stopped
# for a few seconds; on failure the old proxy is started again.
ensure_cert() {
  local domains="$SITE_DOMAIN $API_DOMAIN"
  if [[ "$(cat .cert-domains 2>/dev/null)" == "$domains" ]] &&
     dc "$IMAGE_TAG" run --rm --no-deps --entrypoint test certbot \
       -f /etc/letsencrypt/live/furnitureshop/fullchain.pem; then
    return 0
  fi

  log "Issue TLS certificate for $domains"
  local old_proxy
  old_proxy="$(docker ps -q --filter name=furnitureshop-caddy --filter name=furnitureshop-nginx)"
  [[ -n "$old_proxy" ]] && docker stop $old_proxy >/dev/null

  if [[ -f .cert-domains ]]; then   # domains changed: drop the old cert
    dc "$IMAGE_TAG" run --rm --no-deps --entrypoint certbot certbot \
      delete --cert-name furnitureshop --non-interactive >/dev/null 2>&1 || true
  fi

  if dc "$IMAGE_TAG" run --rm --no-deps -p 80:80 --entrypoint certbot certbot \
       certonly --standalone --non-interactive --agree-tos -m "$ACME_EMAIL" \
       --cert-name furnitureshop -d "$SITE_DOMAIN" -d "$API_DOMAIN"; then
    echo "$domains" > .cert-domains
  else
    echo "ERROR: could not get a certificate" >&2
    [[ -n "$old_proxy" ]] && docker start $old_proxy >/dev/null
    exit 1
  fi
}

log "Pull $IMAGE_TAG"
dc "$IMAGE_TAG" --profile tools pull migrate api frontend
dc "$IMAGE_TAG" pull db nginx certbot

ensure_cert

log "Start database"
dc "$IMAGE_TAG" up -d --wait db

log "Backup database"
mkdir -p backups
backup="backups/${POSTGRES_DB}_$(date +%Y%m%d_%H%M%S)_${IMAGE_TAG:0:7}.sql.gz"
dc "$IMAGE_TAG" exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip > "$backup"
ls -1t backups/*.sql.gz | tail -n +"$(( ${BACKUP_KEEP:-14} + 1 ))" | xargs -r rm -f
echo "$backup"

log "Migrate"
dc "$IMAGE_TAG" --profile tools run --rm migrate

log "Start app"
dc "$IMAGE_TAG" up -d --remove-orphans api frontend nginx certbot

log "Health check"
if health_check; then
  echo "$IMAGE_TAG" > .release
  docker image prune -af --filter "until=168h" >/dev/null || true
  log "$IMAGE_TAG is live: https://$SITE_DOMAIN"
  exit 0
fi

echo "ERROR: health check failed" >&2
dc "$IMAGE_TAG" logs --tail=80 api frontend >&2 || true

if [[ -n "$previous_tag" && "$previous_tag" != "$IMAGE_TAG" ]]; then
  log "Rollback to $previous_tag"
  dc "$previous_tag" up -d api frontend
  echo "App rolled back. Migrations are not reverted, backup: $backup" >&2
fi
exit 1

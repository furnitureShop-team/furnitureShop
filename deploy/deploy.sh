#!/usr/bin/env bash
# Called from GitHub Actions:
#   IMAGE_TAG=<sha> IMAGE_PREFIX=ghcr.io/<owner>/<repo> ./deploy.sh
#
# pull -> backup db -> migrate -> tls certificate -> restart -> health check
#
# Failure handling:
# - the previous proxy (Caddy on the first switch to nginx) is started again on
#   any failure after it was stopped, including failed migrations or startup;
# - app containers are rolled back to the previous release if the health check fails;
# - the current certificate is kept until a new one is issued and validated.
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

# ---- previous proxy recovery -------------------------------------------------

legacy_proxy="$(docker ps -aq --filter name=furnitureshop-caddy)"
legacy_stopped=0
nginx_started=0
finished=0

stop_legacy_proxy() {
  if [[ -n "$legacy_proxy" && "$(docker inspect -f '{{.State.Running}}' "$legacy_proxy" 2>/dev/null)" == true ]]; then
    log "Stop previous proxy"
    docker stop "$legacy_proxy" >/dev/null
    legacy_stopped=1
  fi
}

restore_legacy_proxy() {
  (( legacy_stopped )) || return 0
  log "Restore previous proxy"
  if (( nginx_started )); then
    dc "$IMAGE_TAG" stop nginx certbot >/dev/null 2>&1 || true
  fi
  docker start "$legacy_proxy" >/dev/null && echo "Previous proxy is running again" >&2
}

on_exit() {
  local code=$?
  if (( code != 0 && ! finished )); then
    restore_legacy_proxy || echo "ERROR: could not restore the previous proxy" >&2
  fi
  exit "$code"
}
trap on_exit EXIT

reload_nginx() {
  local id
  id="$(dc "$IMAGE_TAG" ps -q nginx 2>/dev/null || true)"
  [[ -n "$id" ]] || return 0
  dc "$IMAGE_TAG" exec -T nginx nginx -s reload >/dev/null 2>&1 || true
}

# ---- tls certificate -----------------------------------------------------------

# Valid certificate that covers both domains.
cert_ready() {
  local info
  info="$(dc "$IMAGE_TAG" run --rm --no-deps --entrypoint certbot certbot \
    certificates --cert-name furnitureshop 2>/dev/null || true)"
  grep -q "(VALID:" <<<"$info" &&
    grep -Eq "Domains:.*(^| )${SITE_DOMAIN//./\\.}( |$)" <<<"$info" &&
    grep -Eq "Domains:.*(^| )${API_DOMAIN//./\\.}( |$)" <<<"$info"
}

nginx_running() {
  local id
  id="$(dc "$IMAGE_TAG" ps -q nginx 2>/dev/null || true)"
  [[ -n "$id" && "$(docker inspect -f '{{.State.Running}}' "$id" 2>/dev/null)" == true ]]
}

# Issues or updates the certificate. certbot replaces the files of the
# "furnitureshop" lineage only after the new certificate is issued, so the
# current one keeps working if issuance fails.
ensure_cert() {
  cert_ready && return 0

  log "Issue TLS certificate for $SITE_DOMAIN and $API_DOMAIN"
  local mode=() run_args=()
  if nginx_running; then
    # nginx answers ACME challenges on port 80: no downtime.
    mode=(--webroot -w /var/www/certbot)
  else
    # First switch: port 80 must be free for the standalone server.
    stop_legacy_proxy
    mode=(--standalone)
    run_args=(-p 80:80)
  fi

  dc "$IMAGE_TAG" run --rm --no-deps "${run_args[@]}" --entrypoint certbot certbot \
    certonly "${mode[@]}" --non-interactive --agree-tos -m "$ACME_EMAIL" \
    --cert-name furnitureshop -d "$SITE_DOMAIN" -d "$API_DOMAIN"

  if ! cert_ready; then
    echo "ERROR: certificate was not issued or does not cover both domains" >&2
    exit 1
  fi
}

# ---- health check ----------------------------------------------------------------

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

# ---- deploy ------------------------------------------------------------------------

log "Pull $IMAGE_TAG"
dc "$IMAGE_TAG" --profile tools pull migrate api frontend
dc "$IMAGE_TAG" pull db nginx certbot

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

ensure_cert

log "Start app"
stop_legacy_proxy
nginx_started=1
dc "$IMAGE_TAG" up -d api frontend nginx certbot
reload_nginx

log "Health check"
if health_check; then
  echo "$IMAGE_TAG" > .release
  finished=1
  if [[ -n "$legacy_proxy" ]]; then
    docker rm -f "$legacy_proxy" >/dev/null || true
  fi
  docker image prune -af --filter "until=168h" >/dev/null || true
  log "$IMAGE_TAG is live: https://$SITE_DOMAIN"
  exit 0
fi

echo "ERROR: health check failed" >&2
dc "$IMAGE_TAG" logs --tail=80 api frontend nginx >&2 || true

if [[ -n "$previous_tag" && "$previous_tag" != "$IMAGE_TAG" ]]; then
  log "Rollback app to $previous_tag"
  dc "$previous_tag" up -d api frontend
  reload_nginx
  echo "App rolled back. Migrations are not reverted, backup: $backup" >&2
fi
exit 1

#!/usr/bin/env bash
# Called from GitHub Actions:
#   IMAGE_TAG=<sha> IMAGE_PREFIX=ghcr.io/<owner>/<repo> ./deploy.sh
#
# pull -> tls certificate -> backup db -> migrate -> switch -> health check
#
# Failure handling:
# - a new certificate is issued into its own lineage and checked (domains,
#   expiry, nginx -t) before anything else; the running proxy keeps its
#   certificate until the switch;
# - if the switch or the health check fails, the previous release is restored:
#   the previous app version (when the schema allows it) and the previous proxy,
#   nginx with its last good config or Caddy on the first switch to nginx.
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
previous_cert="$(cat .cert-name 2>/dev/null || true)"
# One certificate lineage per domain set: a new set never touches the current one.
cert_name="furnitureshop-$(printf '%s %s' "$SITE_DOMAIN" "$API_DOMAIN" | sha256sum | cut -c1-12)"

log() { printf '\n==> %s\n' "$*"; }

# compose for the new release
dc() { IMAGE_TAG="$IMAGE_TAG" CERT_NAME="$cert_name" ./dc "$@"; }

# compose for the previous release: its compose files, nginx config and .env
# (saved in .last-good after each successful deploy), image tag and certificate.
# Runs in a subshell so the previous .env (domains etc.) replaces the new one.
prev_dc() (
  if [[ -f .last-good/docker-compose.prod.yml ]]; then
    set -a; source .last-good/.env; set +a
    local prefix files=(-f .last-good/docker-compose.prod.yml)
    prefix="$(cat .last-good/image-prefix)"
    [[ -f .last-good/docker-compose.override.yml ]] && files+=(-f .last-good/docker-compose.override.yml)
    IMAGE_TAG="$previous_tag" CERT_NAME="$previous_cert" \
      IMAGE_API="$prefix-api" IMAGE_MIGRATE="$prefix-api-migrate" IMAGE_FRONTEND="$prefix-frontend" \
      docker compose "${files[@]}" "$@"
  else
    IMAGE_TAG="$previous_tag" CERT_NAME="$previous_cert" ./dc "$@"
  fi
)

running() { [[ -n "$1" && "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" == true ]]; }

legacy_proxy="$(docker ps -aq --filter name=furnitureshop-caddy)"
nginx_was_running=0
running "$(dc ps -q nginx 2>/dev/null || true)" && nginx_was_running=1

legacy_stopped=0
switched=0
schema_changed=0
backup=""
finished=0

# ---- previous release recovery ---------------------------------------------------

stop_legacy_proxy() {
  if running "$legacy_proxy"; then
    log "Stop previous proxy"
    docker stop "$legacy_proxy" >/dev/null
    legacy_stopped=1
  fi
}

start_legacy_proxy() {
  (( legacy_stopped )) || return 0
  docker start "$legacy_proxy" >/dev/null
  legacy_stopped=0
  echo "Previous proxy is running again"
}

can_rollback_app() {
  [[ -n "$previous_tag" && "$previous_tag" != "$IMAGE_TAG" ]] || return 1
  if (( schema_changed )) && [[ "${ROLLBACK_AFTER_MIGRATIONS:-false}" != true ]]; then
    echo "WARNING: migrations were applied (or their state is unknown), $previous_tag is not started automatically." >&2
    echo "  If they are backward compatible, set ROLLBACK_AFTER_MIGRATIONS=true in .env." >&2
    echo "  Database backup before migrations: $backup" >&2
    return 1
  fi
}

recover() {
  log "Restore previous release"
  dc logs --tail=80 api frontend nginx >&2 || true

  if can_rollback_app; then
    echo "App -> $previous_tag"
    if (( legacy_stopped )); then
      # first switch: the old app runs behind Caddy, no saved nginx release yet
      IMAGE_TAG="$previous_tag" ./dc up -d --no-deps api frontend || echo "ERROR: app rollback failed" >&2
    else
      prev_dc up -d --no-deps api frontend || echo "ERROR: app rollback failed" >&2
    fi
  fi

  if (( legacy_stopped )); then
    echo "Proxy -> previous proxy"
    dc stop nginx certbot >/dev/null 2>&1 || true
    start_legacy_proxy || echo "ERROR: could not start the previous proxy" >&2
  elif (( nginx_was_running )); then
    echo "Proxy -> previous nginx config"
    if prev_dc up -d --no-deps nginx; then
      prev_dc exec -T nginx nginx -s reload >/dev/null 2>&1 || true
    else
      echo "ERROR: could not restore the previous nginx" >&2
    fi
  fi
  echo "Previous release restored where possible. Migrations are not reverted, backup: ${backup:-none}" >&2
}

on_exit() {
  local code=$?
  if (( code != 0 && ! finished )); then
    if (( switched )); then
      recover
    else
      start_legacy_proxy || echo "ERROR: could not start the previous proxy" >&2
    fi
  fi
  exit "$code"
}
trap on_exit EXIT

# ---- tls certificate ---------------------------------------------------------------

# The lineage exists, is valid and covers both domains.
cert_ready() {
  local info
  info="$(dc run --rm --no-deps --entrypoint certbot certbot \
    certificates --cert-name "$cert_name" 2>/dev/null || true)"
  grep -q "(VALID:" <<<"$info" &&
    grep -Eq "Domains:.*(^| )${SITE_DOMAIN//./\\.}( |$)" <<<"$info" &&
    grep -Eq "Domains:.*(^| )${API_DOMAIN//./\\.}( |$)" <<<"$info"
}

# nginx accepts the new config with the new certificate (key matches, files readable).
# Runs in a throwaway container, the running proxy is not touched.
cert_nginx_ok() {
  docker run --rm --network none \
    -e SITE_DOMAIN -e API_DOMAIN -e INGRESS_SHARED_SECRET -e CERT_NAME="$cert_name" \
    -e SITE_UPSTREAM=frontend:3000 -e API_UPSTREAM=api:3001 \
    -e TRUSTED_PROXY_CIDR=172.28.0.0/24 -e NGINX_RESOLVER=127.0.0.11 \
    -v "$PWD/nginx/default.conf.template:/etc/nginx/templates/default.conf.template:ro" \
    -v furnitureshop_letsencrypt:/etc/letsencrypt:ro \
    "$(nginx_image)" /docker-entrypoint.sh nginx -t
}

# Image of the nginx service only (config --images also lists its dependencies).
nginx_image() {
  local image
  image="$(dc config nginx 2>/dev/null |
    awk '/^  nginx:$/ { s = 1; next } /^  [^ ]/ { s = 0 } s && /^    image: / { print $2; exit }')"
  [[ -n "$image" ]] || { echo "ERROR: cannot read the nginx image from compose" >&2; return 1; }
  echo "$image"
}

ensure_cert() {
  if ! cert_ready; then
    log "Issue TLS certificate $cert_name for $SITE_DOMAIN and $API_DOMAIN"
    local mode=() run_args=()
    if (( nginx_was_running )); then
      # the running nginx answers ACME challenges on port 80: no downtime
      mode=(--webroot -w /var/www/certbot)
    else
      # port 80 must be free for the standalone server (Caddy is back right after)
      stop_legacy_proxy
      mode=(--standalone)
      run_args=(-p 80:80)
    fi
    dc run --rm --no-deps "${run_args[@]}" --entrypoint certbot certbot \
      certonly "${mode[@]}" --non-interactive --agree-tos -m "$ACME_EMAIL" \
      ${ACME_SERVER:+--server "$ACME_SERVER"} \
      --cert-name "$cert_name" -d "$SITE_DOMAIN" -d "$API_DOMAIN"
    start_legacy_proxy
  fi

  log "Check TLS certificate $cert_name"
  cert_ready || { echo "ERROR: $cert_name is not valid for $SITE_DOMAIN and $API_DOMAIN" >&2; exit 1; }
  cert_nginx_ok || { echo "ERROR: nginx does not accept the new config with $cert_name" >&2; exit 1; }
}

# ---- database --------------------------------------------------------------------

# Prints the number of applied migrations; fails if it cannot be read.
applied_migrations() {
  local count
  count="$(dc exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc \
    "select count(*) from _prisma_migrations where finished_at is not null and rolled_back_at is null" \
    2>/dev/null | tr -d '[:space:]')" || return 1
  [[ "$count" =~ ^[0-9]+$ ]] || return 1
  echo "$count"
}

# ---- health check ----------------------------------------------------------------

healthy() {
  local id
  id="$(dc ps -q "$1")"
  [[ -n "$id" && "$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null)" == healthy ]]
}

health_check() {
  local site api
  for _ in $(seq 1 "${HEALTH_ATTEMPTS:-40}"); do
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

# Saves the release state. Everything is written to temporary files first and
# then renamed; on any error the previous state is put back, so .release,
# .cert-name and .last-good always describe the same release.
save_release() {
  rm -rf .last-good.new .last-good.old .release.new .cert-name.new
  mkdir -p .last-good.new/nginx &&
    cp docker-compose.prod.yml .last-good.new/ &&
    { [[ ! -f docker-compose.override.yml ]] || cp docker-compose.override.yml .last-good.new/; } &&
    cp nginx/default.conf.template .last-good.new/nginx/ &&
    install -m 600 .env .last-good.new/.env &&
    echo "$IMAGE_PREFIX" > .last-good.new/image-prefix &&
    echo "$IMAGE_TAG" > .release.new &&
    echo "$cert_name" > .cert-name.new || return 1

  cp -p .release .release.old 2>/dev/null || rm -f .release.old
  cp -p .cert-name .cert-name.old 2>/dev/null || rm -f .cert-name.old
  if { [[ ! -d .last-good ]] || mv .last-good .last-good.old; } &&
     mv .last-good.new .last-good &&
     mv .release.new .release &&
     mv .cert-name.new .cert-name; then
    rm -rf .last-good.old .release.old .cert-name.old
    return 0
  fi

  echo "ERROR: could not save the release state, restoring the previous one" >&2
  if [[ -d .last-good.old ]]; then rm -rf .last-good && mv .last-good.old .last-good; fi
  if [[ -f .release.old ]]; then mv .release.old .release; else rm -f .release; fi
  if [[ -f .cert-name.old ]]; then mv .cert-name.old .cert-name; else rm -f .cert-name; fi
  rm -rf .last-good.new .release.new .cert-name.new
  return 1
}

# ---- deploy ------------------------------------------------------------------------

log "Pull $IMAGE_TAG"
dc --profile tools pull migrate api frontend
dc pull db nginx certbot

ensure_cert

log "Start database"
dc up -d --wait db

log "Backup database"
mkdir -p backups
backup="backups/${POSTGRES_DB}_$(date +%Y%m%d_%H%M%S)_${IMAGE_TAG:0:7}.sql.gz"
dc exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip > "$backup"
ls -1t backups/*.sql.gz | tail -n +"$(( ${BACKUP_KEEP:-14} + 1 ))" | xargs -r rm -f
echo "$backup"

log "Migrate"
migrations_before="$(applied_migrations || true)"
dc --profile tools run --rm migrate
migrations_after="$(applied_migrations || true)"
if [[ -z "$migrations_before" || -z "$migrations_after" ]]; then
  echo "WARNING: could not read the migration state, treating the schema as changed" >&2
  schema_changed=1
elif [[ "$migrations_after" != "$migrations_before" ]]; then
  schema_changed=1
fi

log "Start $IMAGE_TAG"
switched=1
stop_legacy_proxy
dc up -d api frontend nginx certbot
dc exec -T nginx nginx -s reload >/dev/null 2>&1 || true

log "Health check"
if ! health_check; then
  echo "ERROR: health check failed" >&2
  exit 1
fi

save_release || { echo "ERROR: release state not saved, rolling back" >&2; exit 1; }
finished=1
if [[ -n "$legacy_proxy" ]]; then
  docker rm -f "$legacy_proxy" >/dev/null || true
fi
if [[ -n "$previous_cert" && "$previous_cert" != "$cert_name" ]]; then
  dc run --rm --no-deps --entrypoint certbot certbot \
    delete --non-interactive --cert-name "$previous_cert" >/dev/null 2>&1 || true
fi
docker image prune -af --filter "until=168h" >/dev/null || true
log "$IMAGE_TAG is live: https://$SITE_DOMAIN"

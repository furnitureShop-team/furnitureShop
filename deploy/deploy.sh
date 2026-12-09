#!/usr/bin/env bash
# Called from GitHub Actions:
#   IMAGE_TAG=<sha> IMAGE_PREFIX=ghcr.io/<owner>/<repo> ./deploy.sh
#
# pull -> tls certificate -> backup db -> migrate -> switch -> health check
#
# Failure handling:
# - a new certificate is issued into its own lineage and checked (domains,
#   expiry, key, nginx -t with the exact nginx service config) before anything
#   else; the running proxy keeps its certificate until the switch;
# - if the switch or the health check fails, the previous release is restored:
#   the previous app version (when the schema allows it) and the previous proxy,
#   nginx with its last good config, .env and certificate, or Caddy on the first
#   switch to nginx. Then the previous HTTPS endpoints are checked; if they do
#   not answer, the script exits with code 2 (manual action required).
#
# Release state: releases/<id>/ holds the compose files, nginx config, .env,
# image prefix, tag and certificate name of a release. .last-good is a symlink
# to the live one and is switched with a single atomic rename after a
# successful deploy. .release and .cert-name are symlinks into .last-good.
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
log() { printf '\n==> %s\n' "$*"; }

# ---- release state -----------------------------------------------------------------

point_last_good() { ln -sfn "$1" .last-good.next && mv -Tf .last-good.next .last-good; }

link_markers() {
  local f
  for f in release cert-name; do
    [[ -L ".$f" || ! -e .last-good ]] && continue
    ln -sfn ".last-good/$f" ".$f.next" && mv -Tf ".$f.next" ".$f"
  done
}

# Converts the state of older deploys (.release file, .last-good directory)
# into a release directory without changing what it describes.
init_state() {
  mkdir -p releases
  local legacy=""
  if [[ -d .last-good && ! -L .last-good ]]; then
    legacy="releases/legacy-$(date +%Y%m%d%H%M%S)"
    mv .last-good "$legacy"
  elif [[ ! -e .last-good && -s .release && ! -L .release ]]; then
    legacy="releases/legacy-$(date +%Y%m%d%H%M%S)"
    mkdir -p "$legacy"
  fi
  if [[ -n "$legacy" ]]; then
    if [[ ! -f "$legacy/release" && -s .release && ! -L .release ]]; then cp .release "$legacy/release"; fi
    if [[ ! -f "$legacy/cert-name" && -s .cert-name && ! -L .cert-name ]]; then cp .cert-name "$legacy/cert-name"; fi
    point_last_good "$legacy"
  fi
  link_markers
}

init_state
previous_tag="$(cat .last-good/release 2>/dev/null || true)"
previous_cert="$(cat .last-good/cert-name 2>/dev/null || true)"
# One certificate lineage per domain set: a new set never touches the current one.
cert_name="furnitureshop-$(printf '%s %s' "$SITE_DOMAIN" "$API_DOMAIN" | sha256sum | cut -c1-12)"

# Saves the new release and makes it live with one atomic rename of .last-good.
# On any error the previous release stays live and nothing else is changed.
publish_release() {
  local dir
  dir="releases/$(date +%Y%m%d%H%M%S)-${IMAGE_TAG:0:12}"
  rm -rf "$dir" "$dir.tmp"
  if ! { mkdir -p "$dir.tmp/nginx" &&
         cp docker-compose.prod.yml "$dir.tmp/" &&
         { [[ ! -f docker-compose.override.yml ]] || cp docker-compose.override.yml "$dir.tmp/"; } &&
         cp nginx/default.conf.template "$dir.tmp/nginx/" &&
         install -m 600 .env "$dir.tmp/.env" &&
         echo "$IMAGE_PREFIX" > "$dir.tmp/image-prefix" &&
         echo "$IMAGE_TAG" > "$dir.tmp/release" &&
         echo "$cert_name" > "$dir.tmp/cert-name" &&
         sync && mv "$dir.tmp" "$dir"; }; then
    rm -rf "$dir.tmp"
    return 1
  fi
  if ! point_last_good "$dir"; then
    rm -f .last-good.next
    rm -rf "$dir"
    return 1
  fi
  link_markers || echo "WARNING: could not link .release and .cert-name" >&2
  ls -1dt releases/*/ | tail -n +6 | xargs -r rm -rf || true
}

# ---- compose -----------------------------------------------------------------------

# compose for the new release
dc() { IMAGE_TAG="$IMAGE_TAG" CERT_NAME="$cert_name" ./dc "$@"; }

# compose for the previous release: its compose files, nginx config and .env,
# image tag and certificate. A subshell, so the previous .env (domains etc.)
# replaces the new one.
prev_dc() (
  if [[ -f .last-good/docker-compose.prod.yml ]]; then
    set -a; source .last-good/.env; set +a
    local prefix files=(-f .last-good/docker-compose.prod.yml)
    prefix="$(cat .last-good/image-prefix)"
    if [[ -f .last-good/docker-compose.override.yml ]]; then
      files+=(-f .last-good/docker-compose.override.yml)
    fi
    IMAGE_TAG="$previous_tag" CERT_NAME="$previous_cert" \
      IMAGE_API="$prefix-api" IMAGE_MIGRATE="$prefix-api-migrate" IMAGE_FRONTEND="$prefix-frontend" \
      docker compose "${files[@]}" "$@"
  else
    IMAGE_TAG="$previous_tag" CERT_NAME="$previous_cert" ./dc "$@"
  fi
)

# Domains the previous release serves.
previous_domains() {
  if [[ -f .last-good/.env ]]; then
    (set -a; source .last-good/.env; echo "$SITE_DOMAIN $API_DOMAIN")
  else
    echo "$SITE_DOMAIN $API_DOMAIN"
  fi
}

# Python helpers run in the certbot container: no extra packages on the server.
certbot_py() { dc run --rm --no-deps -T --entrypoint python3 certbot -c "$@"; }

read -r -d '' CERT_CHECK_PY <<'PY' || true
import datetime, sys
from cryptography import x509
from cryptography.hazmat.primitives import serialization

name, domains = sys.argv[1], sys.argv[2:]
base = f"/etc/letsencrypt/live/{name}"
try:
    with open(f"{base}/fullchain.pem", "rb") as f:
        cert = x509.load_pem_x509_certificate(f.read())
    with open(f"{base}/privkey.pem", "rb") as f:
        key = serialization.load_pem_private_key(f.read(), None)
except Exception as e:
    sys.exit(f"{name}: cannot read the certificate: {e}")

san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
names = set(san.get_values_for_type(x509.DNSName))
missing = [d for d in domains if d not in names]
if missing:
    sys.exit(f"{name}: does not cover {', '.join(missing)}")

expires = getattr(cert, "not_valid_after_utc", None) or cert.not_valid_after.replace(tzinfo=datetime.timezone.utc)
if expires - datetime.datetime.now(datetime.timezone.utc) < datetime.timedelta(days=1):
    sys.exit(f"{name}: expires {expires:%Y-%m-%d %H:%M} UTC")

def spki(k):
    return k.public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)

if spki(cert.public_key()) != spki(key.public_key()):
    sys.exit(f"{name}: private key does not match the certificate")
print(f"{name}: {' '.join(sorted(names))}, valid until {expires:%Y-%m-%d}")
PY

# Prints the nginx service as docker run arguments: image, then -e/-v pairs,
# taken from the resolved compose config (same env, mounts and image).
read -r -d '' NGINX_SPEC_PY <<'PY' || true
import json, sys

config = json.load(sys.stdin)
service = config["services"]["nginx"]
volumes = config.get("volumes") or {}
print(service["image"])
for key, value in sorted((service.get("environment") or {}).items()):
    if value is not None:
        print("-e")
        print(f"{key}={value}")
for mount in service.get("volumes") or []:
    source = mount["source"]
    if mount["type"] == "volume":
        source = (volumes.get(source) or {}).get("name", source)
    print("-v")
    print(f"{source}:{mount['target']}" + (":ro" if mount.get("read_only") else ""))
PY

running() { [[ -n "$1" && "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" == true ]]; }

legacy_proxy="$(docker ps -aq --filter name=furnitureshop-caddy)"
nginx_was_running=0
running "$(dc ps -q nginx 2>/dev/null || true)" && nginx_was_running=1

legacy_stopped=0
switched=0
schema_changed=0
backup=""
finished=0

# ---- checks ------------------------------------------------------------------------

# Both public endpoints answer 200 over HTTPS.
endpoints_ok() { # site api
  local site api
  for _ in $(seq 1 "${HEALTH_ATTEMPTS:-40}"); do
    site="$(curl -sS -L -o /dev/null --max-time 15 -w '%{http_code}' "https://$1/" 2>/dev/null || true)"
    api="$(curl -sS -o /dev/null --max-time 15 -w '%{http_code}' "https://$2/categories" 2>/dev/null || true)"
    [[ "$site" == 200 && "$api" == 200 ]] && return 0
    echo "  https://$1: ${site:-none}, https://$2: ${api:-none}"
    sleep 5
  done
  return 1
}

healthy() {
  local id
  id="$(dc ps -q "$1")"
  [[ -n "$id" && "$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null)" == healthy ]]
}

health_check() {
  for _ in $(seq 1 "${HEALTH_ATTEMPTS:-40}"); do
    if healthy api && healthy frontend; then
      endpoints_ok "$SITE_DOMAIN" "$API_DOMAIN"
      return
    fi
    sleep 5
  done
  return 1
}

# nginx -s reload through the given compose wrapper; retried while nginx starts.
reload_nginx() {
  for _ in $(seq 1 10); do
    "$@" exec -T nginx nginx -s reload >/dev/null 2>&1 && return 0
    sleep 1
  done
  echo "ERROR: nginx reload failed" >&2
  "$@" logs --tail=20 nginx >&2 || true
  return 1
}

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
  docker start "$legacy_proxy" >/dev/null || return 1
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

# Brings the previous release back and checks that it answers over HTTPS.
# Returns non-zero if anything could not be restored or does not answer.
recover() {
  local ok=1 had_proxy=0 site api
  log "Restore previous release"
  dc logs --tail=80 api frontend nginx >&2 || true

  if can_rollback_app; then
    echo "App -> $previous_tag"
    if (( legacy_stopped )); then
      # first switch: the old app runs behind Caddy, no saved nginx release yet
      IMAGE_TAG="$previous_tag" ./dc up -d --no-deps api frontend || ok=0
    else
      prev_dc up -d --no-deps api frontend || ok=0
    fi
    (( ok )) || echo "ERROR: app rollback failed" >&2
  fi

  if (( legacy_stopped )); then
    had_proxy=1
    echo "Proxy -> previous proxy"
    dc stop nginx certbot >/dev/null 2>&1 || true
    start_legacy_proxy || { echo "ERROR: could not start the previous proxy" >&2; ok=0; }
  elif (( nginx_was_running )); then
    had_proxy=1
    echo "Proxy -> previous nginx config"
    if prev_dc up -d --no-deps nginx; then
      reload_nginx prev_dc || ok=0
    else
      echo "ERROR: could not restore the previous nginx" >&2
      ok=0
    fi
  fi

  if (( had_proxy )); then
    read -r site api <<<"$(previous_domains)"
    log "Check previous release at https://$site and https://$api"
    if endpoints_ok "$site" "$api"; then
      echo "Previous release is reachable"
    else
      echo "ERROR: previous release does not answer at https://$site and https://$api" >&2
      ok=0
    fi
  fi

  echo "Migrations are not reverted, backup: ${backup:-none}" >&2
  (( ok ))
}

on_exit() {
  local code=$?
  if (( code != 0 && ! finished )); then
    if (( switched )); then
      if ! recover; then
        echo "ERROR: RECOVERY INCOMPLETE, manual action required" >&2
        code=2
      fi
    elif ! start_legacy_proxy; then
      echo "ERROR: could not start the previous proxy, manual action required" >&2
      code=2
    fi
  fi
  exit "$code"
}
trap on_exit EXIT

# ---- tls certificate ---------------------------------------------------------------

# The lineage exists, covers both domains, is not about to expire and its key matches.
cert_valid() {
  certbot_py "$CERT_CHECK_PY" "$cert_name" "$SITE_DOMAIN" "$API_DOMAIN"
}

# nginx accepts the new config with the new certificate. Runs the exact nginx
# service (image, environment, mounts) in a throwaway container without network;
# the running proxy is not touched.
nginx_config_ok() {
  local spec=()
  mapfile -t spec < <(dc config --format json nginx | certbot_py "$NGINX_SPEC_PY")
  if (( ${#spec[@]} < 2 )); then
    echo "ERROR: cannot read the nginx service from compose" >&2
    return 1
  fi
  docker run --rm --network none "${spec[@]:1}" "${spec[0]}" /docker-entrypoint.sh nginx -t
}

ensure_cert() {
  if ! cert_valid >/dev/null 2>&1; then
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
  cert_valid || { echo "ERROR: certificate $cert_name is not usable" >&2; exit 1; }
  nginx_config_ok || { echo "ERROR: nginx does not accept the new config with $cert_name" >&2; exit 1; }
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
reload_nginx dc

log "Health check"
if ! health_check; then
  echo "ERROR: health check failed" >&2
  exit 1
fi

publish_release || { echo "ERROR: release state not saved, rolling back" >&2; exit 1; }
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

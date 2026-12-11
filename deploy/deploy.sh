#!/usr/bin/env bash
# Called from GitHub Actions:
#   IMAGE_TAG=<sha> IMAGE_PREFIX=ghcr.io/<owner>/<repo> ./deploy.sh
#
# pull -> tls certificate -> backup db -> migrate -> switch -> health check
#
# Exit codes:
#   0  the new release is live
#   1  the deploy failed and the previous release was fully restored and checked
#      (or the first deploy failed: there was nothing to restore, data is kept)
#   2  the deploy failed and the previous release could not be fully restored
#      (manual action required), even if HTTPS answers
#   3  the new release is live, but .release or .cert-name could not be updated
#
# Failure handling:
# - a new certificate is issued into its own lineage and checked (domains,
#   expiry, key, nginx -t with the exact nginx service config) before anything
#   else; the running proxy keeps its certificate until the switch;
# - if the switch or the health check fails, the previous release is restored
#   in three separate steps, each of them checked:
#     app    the previous images are started and the running image ids are
#            compared with the ones that ran before the deploy; skipped when
#            migrations were applied or their state is unknown (exit 2);
#     proxy  previous nginx config: nginx -t in a throwaway container, then
#            the container, nginx -t inside it and reload; or Caddy on the
#            first switch to nginx;
#     https  both previous domains answer 200.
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

log() { printf '\n==> %s\n' "$*"; }

# ---- release state -----------------------------------------------------------------

# Files a saved release must have to be restored with its own compose and config.
RELEASE_FILES=(docker-compose.prod.yml nginx/default.conf.template .env image-prefix release)

point_last_good() {
  if [[ -e .last-good.next && ! -L .last-good.next ]]; then
    echo "ERROR: .last-good.next exists and is not a symlink" >&2
    return 1
  fi
  if ln -sfn "$1" .last-good.next && mv -Tf .last-good.next .last-good &&
     [[ "$(readlink .last-good)" == "$1" ]]; then
    return 0
  fi
  if [[ -L .last-good.next ]]; then rm -f .last-good.next; fi
  return 1
}

# .release and .cert-name: symlinks into .last-good. Each one is updated and
# checked on its own; the names of the ones that are wrong go to marker_failed.
marker_failed=()
update_markers() {
  local f want
  marker_failed=()
  for f in release cert-name; do
    want="$(cat ".last-good/$f" 2>/dev/null || true)"
    if [[ "$(readlink ".$f" 2>/dev/null)" != ".last-good/$f" ]]; then
      if ! { ln -sfn ".last-good/$f" ".$f.next" && mv -Tf ".$f.next" ".$f"; } 2>/dev/null; then
        if [[ -L ".$f.next" ]]; then rm -f ".$f.next"; fi
      fi
    fi
    if [[ "$(cat ".$f" 2>/dev/null || true)" != "$want" ]]; then
      echo "WARNING: .$f could not be updated (expected '$want')" >&2
      marker_failed+=(".$f")
    fi
  done
  (( ${#marker_failed[@]} == 0 ))
}

# Copies a legacy release into releases/legacy-<time>: the copy is built in a
# .tmp directory, checked to have every file a restore needs, and only then
# renamed into place. Prints the snapshot directory.
snapshot_legacy() { # source-dir-or-empty
  local snap tmp f missing=()
  snap="releases/legacy-$(date +%Y%m%d%H%M%S)"
  tmp="$snap.tmp"
  rm -rf "$tmp" || return 1
  mkdir -p "$tmp" || return 1
  if [[ -n "$1" ]]; then
    cp -a "$1/." "$tmp/" || { rm -rf "$tmp"; return 1; }
  fi
  # older deploys kept these next to .last-good
  if [[ ! -s "$tmp/release" && -s .release && ! -L .release ]]; then cp .release "$tmp/release"; fi
  if [[ ! -s "$tmp/cert-name" && -s .cert-name && ! -L .cert-name ]]; then cp .cert-name "$tmp/cert-name"; fi
  if [[ -n "$1" ]]; then
    if [[ ! -s "$tmp/image-prefix" && -s .image-prefix ]]; then cp .image-prefix "$tmp/image-prefix"; fi
    if [[ ! -f "$tmp/.env" ]]; then
      echo "WARNING: $1 has no .env, the current .env is saved with it" >&2
      install -m 600 .env "$tmp/.env"
    fi
    for f in "${RELEASE_FILES[@]}"; do
      [[ -s "$tmp/$f" ]] || missing+=("$f")
    done
  else
    # deploys before nginx (Caddy) kept only the image tag
    [[ -s "$tmp/release" ]] || missing+=(release)
  fi
  if (( ${#missing[@]} )); then
    echo "ERROR: cannot save the previous release, missing: ${missing[*]}" >&2
    rm -rf "$tmp"
    return 1
  fi
  sync && mv -T "$tmp" "$snap" || { rm -rf "$tmp"; return 1; }
  echo "$snap"
}

# Converts the state of older deploys (.last-good directory, or only a .release
# file) into a release directory without changing what it describes.
#
# The original .last-good directory is kept as .last-good.legacy. If .last-good
# cannot be switched to the snapshot, the original directory is put back. If an
# earlier run was interrupted after the original was moved away, it is put back
# here and the snapshot is made again from it.
init_state() {
  mkdir -p releases || return 1
  find releases -mindepth 1 -maxdepth 1 -name '*.tmp' -exec rm -rf {} + || return 1

  if [[ -L .last-good && ! -e .last-good && -d .last-good.legacy ]]; then
    rm -f .last-good || return 1
  fi
  if [[ ! -e .last-good && ! -L .last-good && -d .last-good.legacy ]]; then
    log "Resume an interrupted migration of .last-good"
    mv -T .last-good.legacy .last-good || return 1
  fi

  local snap
  if [[ -d .last-good && ! -L .last-good ]]; then
    log "Migrate .last-good to a release directory"
    snap="$(snapshot_legacy .last-good)" || return 1
    if [[ -e .last-good.legacy ]]; then
      echo "ERROR: .last-good.legacy already exists, .last-good was not changed" >&2
      rm -rf "$snap"
      return 1
    fi
    mv -T .last-good .last-good.legacy || { rm -rf "$snap"; return 1; }
    if ! point_last_good "$snap"; then
      echo "ERROR: could not switch .last-good to $snap, the original directory is put back" >&2
      if [[ -L .last-good ]]; then rm -f .last-good; fi
      if ! mv -T .last-good.legacy .last-good; then
        echo "ERROR: could not put .last-good back, it is in .last-good.legacy" >&2
        return 1
      fi
      rm -rf "$snap"
      return 1
    fi
    echo ".last-good -> $snap (original directory kept as .last-good.legacy)"
  elif [[ ! -e .last-good && -s .release && ! -L .release ]]; then
    log "Save the running release ($(cat .release)) as a release directory"
    snap="$(snapshot_legacy "")" || return 1
    if ! point_last_good "$snap"; then
      echo "ERROR: could not switch .last-good to $snap" >&2
      rm -rf "$snap"
      return 1
    fi
  fi

  if [[ -e .last-good ]]; then update_markers || true; fi
}

if ! init_state; then
  echo "ERROR: release state could not be prepared, nothing was changed" >&2
  exit 1
fi
echo "$IMAGE_PREFIX" > .image-prefix

previous_tag="$(cat .last-good/release 2>/dev/null || true)"
previous_cert="$(cat .last-good/cert-name 2>/dev/null || true)"
previous_prefix="$(cat .last-good/image-prefix 2>/dev/null || echo "$IMAGE_PREFIX")"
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
    rm -rf "$dir"
    return 1
  fi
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
    local files=(-f .last-good/docker-compose.prod.yml)
    if [[ -f .last-good/docker-compose.override.yml ]]; then
      files+=(-f .last-good/docker-compose.override.yml)
    fi
    IMAGE_TAG="$previous_tag" CERT_NAME="$previous_cert" \
      IMAGE_API="$previous_prefix-api" IMAGE_MIGRATE="$previous_prefix-api-migrate" \
      IMAGE_FRONTEND="$previous_prefix-frontend" \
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

# Image id of the running container of a service, empty if it is not running.
running_image() {
  local id
  id="$(dc ps -q "$1" 2>/dev/null || true)"
  if running "$id"; then docker inspect -f '{{.Image}}' "$id"; fi
}

legacy_proxy="$(docker ps -aq --filter name=furnitureshop-caddy)"
nginx_was_running=0
running "$(dc ps -q nginx 2>/dev/null || true)" && nginx_was_running=1
# what runs now, to check that a rollback really brings it back
declare -A previous_images=(
  [api]="$(running_image api)"
  [frontend]="$(running_image frontend)"
)
first_deploy=0
[[ -z "$previous_tag" && -z "$legacy_proxy" ]] && (( ! nginx_was_running )) && first_deploy=1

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

previous_endpoints_ok() {
  local site api
  read -r site api <<<"$(previous_domains)"
  log "Check previous release at https://$site and https://$api"
  if endpoints_ok "$site" "$api"; then
    echo "Previous release is reachable"
  else
    echo "ERROR: previous release does not answer at https://$site and https://$api" >&2
    return 1
  fi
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

# nginx -t in a throwaway container with the exact nginx service of the given
# compose wrapper (image, environment, mounts), without network. The running
# proxy is not touched.
nginx_config_ok() { # compose-wrapper
  local spec=()
  mapfile -t spec < <("$1" config --format json nginx | certbot_py "$NGINX_SPEC_PY")
  if (( ${#spec[@]} < 2 )); then
    echo "ERROR: cannot read the nginx service from compose" >&2
    return 1
  fi
  docker run --rm --network none "${spec[@]:1}" "${spec[0]}" /docker-entrypoint.sh nginx -t
}

# nginx -t, then nginx -s reload in the running container; retried while nginx starts.
reload_nginx() { # compose-wrapper
  local tested=0
  for _ in $(seq 1 10); do
    if (( ! tested )) && "$@" exec -T nginx nginx -t >/dev/null 2>&1; then tested=1; fi
    if (( tested )) && "$@" exec -T nginx nginx -s reload >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  if (( tested )); then
    echo "ERROR: nginx reload failed" >&2
  else
    echo "ERROR: nginx -t failed in the running nginx" >&2
    "$@" exec -T nginx nginx -t >&2 || true
  fi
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
  echo "Previous proxy container is running again"
}

# Caddy is started and answers over HTTPS for the previous domains.
restore_legacy_proxy() {
  (( legacy_stopped )) || return 0
  start_legacy_proxy || { echo "ERROR: could not start the previous proxy" >&2; return 1; }
  previous_endpoints_ok
}

# The api and frontend containers run the images of the previous release:
# the ones that ran before this deploy, or the previous tag if none ran.
app_images_restored() {
  local svc id actual expected ok=0
  for svc in api frontend; do
    expected="${previous_images[$svc]}"
    if [[ -z "$expected" ]]; then
      expected="$(docker image inspect -f '{{.Id}}' "$previous_prefix-$svc:$previous_tag" 2>/dev/null || true)"
    fi
    actual=""
    for _ in $(seq 1 10); do
      id="$(dc ps -q "$svc" 2>/dev/null || true)"
      if running "$id"; then actual="$(docker inspect -f '{{.Image}}' "$id")"; break; fi
      sleep 2
    done
    if [[ -z "$actual" ]]; then
      echo "ERROR: $svc is not running" >&2
      ok=1
    elif [[ -z "$expected" || "$actual" != "$expected" ]]; then
      echo "ERROR: $svc runs image ${actual#sha256:}, the previous release is ${expected#sha256:}" >&2
      ok=1
    else
      echo "$svc runs the previous image ${actual#sha256:}"
    fi
  done
  return "$ok"
}

# Brings the previous release back in three checked steps (app, proxy, HTTPS)
# and prints what each of them ended with. Fails unless all three succeeded.
recover() {
  local app proxy https=not-checked
  log "Restore previous release"
  dc logs --tail=80 api frontend nginx >&2 || true

  # 1. app
  if [[ -z "$previous_tag" ]]; then
    echo "ERROR: the previous app version is unknown, $IMAGE_TAG keeps running" >&2
    app=unknown-previous
  elif [[ "$previous_tag" == "$IMAGE_TAG" ]]; then
    app=unchanged
  elif (( schema_changed )) && [[ "${ROLLBACK_AFTER_MIGRATIONS:-false}" != true ]]; then
    echo "ERROR: migrations were applied (or their state is unknown), $previous_tag is not started automatically." >&2
    echo "  $IMAGE_TAG keeps running. If the migrations are backward compatible, set" >&2
    echo "  ROLLBACK_AFTER_MIGRATIONS=true in .env. Database backup before migrations: $backup" >&2
    app=skipped-migrations
  else
    log "App -> $previous_tag"
    local started=1
    if (( legacy_stopped )); then
      # first switch: the old app runs behind Caddy, no saved nginx release yet
      IMAGE_TAG="$previous_tag" ./dc up -d --no-deps api frontend || started=0
    else
      prev_dc up -d --no-deps api frontend || started=0
    fi
    if (( started )) && app_images_restored; then
      app=restored
    else
      echo "ERROR: app rollback failed" >&2
      app=failed
    fi
  fi

  # 2. proxy
  if (( legacy_stopped )); then
    log "Proxy -> previous proxy"
    dc stop nginx certbot >/dev/null 2>&1 || true
    if start_legacy_proxy; then proxy=restored; else
      echo "ERROR: could not start the previous proxy" >&2
      proxy=failed
    fi
  elif (( nginx_was_running )); then
    log "Proxy -> previous nginx config"
    if ! nginx_config_ok prev_dc; then
      echo "ERROR: the previous nginx config fails nginx -t, the running nginx is kept" >&2
      proxy=failed
    elif ! prev_dc up -d --no-deps nginx; then
      echo "ERROR: could not start the previous nginx" >&2
      proxy=failed
    elif ! reload_nginx prev_dc; then
      proxy=failed
    else
      proxy=restored
    fi
  else
    proxy=none
  fi

  # 3. https: checked whenever a proxy runs, to report the real state
  if [[ "$proxy" != none ]]; then
    if previous_endpoints_ok; then https=ok; else https=failed; fi
  fi

  echo "Migrations are not reverted, backup: ${backup:-none}" >&2
  echo "Rollback result: app=$app, proxy=$proxy, https=$https" >&2
  [[ "$app" == restored || "$app" == unchanged ]] && [[ "$proxy" == restored && "$https" == ok ]] && return 0
  echo "ERROR: PARTIAL RECOVERY, the previous release is not fully restored" >&2
  return 1
}

# First deploy: there is no previous release to go back to. The new containers
# are stopped; the database, volumes, uploads and certificates are kept.
first_deploy_failed() {
  log "First deploy failed"
  dc logs --tail=80 api frontend nginx >&2 || true
  echo "There is no previous release to restore. Stopping api, frontend, nginx and certbot;" >&2
  echo "the database, volumes and certificates are kept. Backup: ${backup:-none}" >&2
  if ! dc stop api frontend nginx certbot >/dev/null; then
    echo "ERROR: could not stop the new containers" >&2
    return 1
  fi
}

on_exit() {
  local code=$?
  if (( code != 0 && ! finished )); then
    if (( switched && first_deploy )); then
      first_deploy_failed || code=2
    elif (( switched )); then
      if ! recover; then
        echo "ERROR: RECOVERY INCOMPLETE, manual action required" >&2
        code=2
      fi
    elif ! restore_legacy_proxy; then
      echo "ERROR: the previous proxy is not serving, manual action required" >&2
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
    if ! restore_legacy_proxy; then
      echo "ERROR: the previous proxy is not serving after the certificate was issued" >&2
      exit 2
    fi
  fi

  log "Check TLS certificate $cert_name"
  cert_valid || { echo "ERROR: certificate $cert_name is not usable" >&2; exit 1; }
  nginx_config_ok dc || { echo "ERROR: nginx does not accept the new config with $cert_name" >&2; exit 1; }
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

if (( first_deploy )); then echo "First deploy: there is no previous release."; fi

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
markers_ok=1
update_markers || markers_ok=0
if [[ -n "$legacy_proxy" ]]; then
  docker rm -f "$legacy_proxy" >/dev/null || true
fi
if [[ -n "$previous_cert" && "$previous_cert" != "$cert_name" ]]; then
  dc run --rm --no-deps --entrypoint certbot certbot \
    delete --non-interactive --cert-name "$previous_cert" >/dev/null 2>&1 || true
fi
docker image prune -af --filter "until=168h" >/dev/null || true
log "$IMAGE_TAG is live: https://$SITE_DOMAIN"
if (( ! markers_ok )); then
  echo "ERROR: .last-good -> $(readlink .last-good), but not updated: ${marker_failed[*]}" >&2
  echo "  Remove them; the next deploy links them again (./dc reads .last-good directly)." >&2
  exit 3
fi

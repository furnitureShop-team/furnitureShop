#!/usr/bin/env bash
# Runs deploy/deploy.sh on a real Docker + Compose stack, like on the server:
# images come from a local registry, certificates from a local Pebble ACME server.
#
# Each scenario checks the exit code and then the real state after it: which
# images run, which proxy and nginx config serve HTTPS, and the release
# metadata (.last-good, .release, .cert-name). Exit codes of deploy.sh:
# 0 live, 1 failed and previous release restored, 2 recovery incomplete,
# 3 live but release markers not updated.
#
#    0. first deploy fails, no previous release      -> 1, containers stopped, data kept
#    1. Caddy restarted but HTTPS does not answer     -> 2
#    2. first switch from Caddy fails                 -> 1, old app and Caddy back
#    3. first switch succeeds                         -> nginx, Caddy removed
#    4. migration fails                               -> previous release keeps running
#    5. health check fails                            -> app and nginx rolled back
#    6. previous nginx config fails nginx -t          -> 2, running nginx kept
#    7. domains changed, certificate cannot be issued -> old nginx and certificate untouched
#    8. domains changed, health check fails           -> old domains, certificate and app back
#    9. next release succeeds
#   10. old nginx serves the new app, HTTPS 200       -> 2 (app images not restored)
#   11. migrations forbid the app rollback            -> 2 even though HTTPS answers
#   12. .last-good cannot be switched, then redeploy  -> 1, then 0
#   13. legacy .last-good migration fails, then an interrupted migration is resumed
#   14. only .release cannot be written               -> 3, release live, .cert-name updated
#   15. next release succeeds, markers linked again
#
# CI only: uses sudo for /etc/hosts and the system CA store.
# Images furnitureshop-{api,api-migrate,frontend}:ci must exist locally,
# the frontend built with API_URL_SERVER=https://api.example.com.
set -Eeuo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
src="${SRC_PREFIX:-furnitureshop}"
registry=localhost:5000
prefix="$registry/furnitureshop"
work="$(mktemp -d)"
export DEPLOY_TEST_CERTS="$work/test-certs"
mkdir -p "$DEPLOY_TEST_CERTS"

step() { printf '\n=== %s\n' "$*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "ok - $*"; }

cleanup() {
  local code=$?
  if (( code != 0 )); then
    (cd "$work" && ./dc ps -a) || true
    docker ps -a || true
    docker logs --tail 30 pebble 2>&1 || true
  fi
  chmod -R u+w "$work" 2>/dev/null || true
  (cd "$work" && ./dc down -v --remove-orphans) >/dev/null 2>&1 || true
  docker rm -f furnitureshop-caddy-1 pebble registry >/dev/null 2>&1 || true
  exit "$code"
}
trap cleanup EXIT

# ---- infrastructure ----
step "Registry, Pebble, images"
docker run -d --name registry -p 5000:5000 registry:2 >/dev/null
docker run -d --name pebble -p 14000:14000 -p 15000:15000 \
  -e PEBBLE_VA_ALWAYS_VALID=1 -e PEBBLE_VA_NOSLEEP=1 -e PEBBLE_WFE_NONCEREJECT=0 \
  ghcr.io/letsencrypt/pebble:latest >/dev/null
for _ in $(seq 1 30); do
  curl -ksf https://localhost:15000/roots/0 -o "$DEPLOY_TEST_CERTS/acme-root.pem" && break
  sleep 1
done
[[ -s "$DEPLOY_TEST_CERTS/acme-root.pem" ]] || fail "Pebble did not start"
docker cp pebble:/test/certs/pebble.minica.pem "$DEPLOY_TEST_CERTS/pebble-minica.pem"
chmod a+r "$DEPLOY_TEST_CERTS"/*.pem
sudo cp "$DEPLOY_TEST_CERTS/acme-root.pem" /usr/local/share/ca-certificates/pebble-test-root.crt
sudo update-ca-certificates >/dev/null
echo "127.0.0.1 shop.example.com api.example.com shop2.example.com api2.example.com" | sudo tee -a /etc/hosts >/dev/null

# Every tag gets its own image id (a label on top of the CI image), so the
# tests can tell releases apart by the image a container runs.
push() { # source target
  docker build -q -t "$2" --label "furnitureshop.test.release=${2##*:}" - >/dev/null <<<"FROM $1"
  docker push -q "$2" >/dev/null
}
for tag in v0 v1 v2 v3 broken badmigrate schema; do
  push "$src-api:ci" "$prefix-api:$tag"
done
for tag in v0 v1 v2 v3 broken; do
  push "$src-api-migrate:ci" "$prefix-api-migrate:$tag"
done
for tag in v0 v1 v2 v3 badmigrate schema; do
  push "$src-frontend:ci" "$prefix-frontend:$tag"
done
docker build -q -t "$prefix-frontend:broken" - >/dev/null <<'DOCKERFILE'
FROM busybox:stable
HEALTHCHECK --interval=2s --retries=1 CMD false
CMD ["sleep", "86400"]
DOCKERFILE
docker push -q "$prefix-frontend:broken" >/dev/null
docker build -q -t "$prefix-api-migrate:badmigrate" - >/dev/null <<'DOCKERFILE'
FROM busybox:stable
CMD ["sh", "-c", "echo migration failed; exit 1"]
DOCKERFILE
docker push -q "$prefix-api-migrate:badmigrate" >/dev/null
# records one more applied migration, like a real schema change
mkdir -p "$work/img-schema"
cat > "$work/img-schema/migrate.sh" <<'SH'
#!/bin/sh
set -e
psql "${DATABASE_URL%%\?*}" -v ON_ERROR_STOP=1 -c "insert into _prisma_migrations
  (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
  values (md5(random()::text), md5(random()::text), '99999999999999_deploy_test', now(), now(), 1)"
SH
cat > "$work/img-schema/Dockerfile" <<'DOCKERFILE'
FROM postgres:18-alpine
COPY --chmod=755 migrate.sh /migrate.sh
ENTRYPOINT ["/migrate.sh"]
DOCKERFILE
docker build -q -t "$prefix-api-migrate:schema" "$work/img-schema" >/dev/null
docker push -q "$prefix-api-migrate:schema" >/dev/null

# ---- server directory, as uploaded by deploy.yml ----
cp -r "$repo/deploy/docker-compose.prod.yml" "$repo/deploy/deploy.sh" "$repo/deploy/dc" "$repo/deploy/nginx" "$work/"
cp "$repo/deploy/ci/docker-compose.deploy-test.yml" "$work/docker-compose.override.yml"

set_env() { # site api acme-server
  cat > "$work/.env" <<ENV
SITE_DOMAIN=$1
API_DOMAIN=$2
ACME_EMAIL=deploy-test@example.com
ACME_SERVER=$3
POSTGRES_DB=shop
POSTGRES_USER=shop
POSTGRES_PASSWORD=deploy-test-db
JWT_SECRET=deploy-test-jwt-secret-0123456789abcdef
JWT_REFRESH_SECRET=deploy-test-refresh-secret-0123456789abcdef
INGRESS_SHARED_SECRET=deploy-test-ingress-secret
ENV
}
acme_ok=https://pebble:14000/dir
acme_down=https://pebble:14999/dir

# ---- helpers ----
deploy() { # tag expected-exit-code
  local tag="$1" want="$2" code=0
  (cd "$work" && IMAGE_TAG="$tag" IMAGE_PREFIX="$prefix" HEALTH_ATTEMPTS=24 ./deploy.sh) \
    > "$work/deploy.log" 2>&1 || code=$?
  if [[ $code -ne $want ]]; then
    tail -n 150 "$work/deploy.log"
    fail "deploy $tag: exit $code, expected $want"
  fi
  pass "deploy $tag: exit $code"
}

log_has() { # text
  grep -qF -- "$1" "$work/deploy.log" || { tail -n 80 "$work/deploy.log"; fail "deploy log has no '$1'"; }
  pass "deploy log: $1"
}

log_lacks() { # text
  ! grep -qF -- "$1" "$work/deploy.log" || fail "deploy log has '$1'"
  pass "deploy log has no: $1"
}

status() { curl -sS -L -o /dev/null --max-time 15 -w '%{http_code}' "$1" 2>/dev/null || true; }

serves() { # site api
  local s a
  for _ in $(seq 1 12); do
    s="$(status "https://$1/")"; a="$(status "https://$2/categories")"
    [[ "$s" == 200 && "$a" == 200 ]] && { pass "https://$1 and https://$2 respond 200"; return; }
    sleep 5
  done
  fail "site $1: $s, api $2: $a"
}

container() { (cd "$work" && ./dc ps -aq "$1"); }

is_running() { # service
  local id
  id="$(container "$1")"
  [[ -n "$id" && "$(docker inspect -f '{{.State.Running}}' "$id" 2>/dev/null)" == true ]]
}

image_id() { docker image inspect -f '{{.Id}}' "$1"; }

# The service runs the image of the tag: same name and same image id.
image_is() { # service tag
  local id name want
  id="$(container "$1")"
  name="$(docker inspect -f '{{.Config.Image}}' "$id")"
  [[ "$name" == "$prefix-$1:$2" ]] || fail "$1 runs $name, expected tag $2"
  want="$(image_id "$prefix-$1:$2")"
  [[ "$(docker inspect -f '{{.Image}}' "$id")" == "$want" ]] || fail "$1 does not run the image of $2"
  is_running "$1" || fail "$1 is not running"
  pass "$1 runs $2"
}

# The service runs the image id of the tag, whatever name the container shows.
runs_image_of() { # service tag
  [[ "$(docker inspect -f '{{.Image}}' "$(container "$1")")" == "$(image_id "$prefix-$1:$2")" ]] ||
    fail "$1 does not run the image of $2"
  pass "$1 runs the image of $2"
}

nginx_domain_is() {
  is_running nginx || fail "nginx is not running"
  docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$(container nginx)" |
    grep -qx "SITE_DOMAIN=$1" || fail "nginx is not configured for $1"
  pass "nginx is configured for $1"
}

cert_for() { # domain served by nginx has a certificate for it
  echo | openssl s_client -connect 127.0.0.1:443 -servername "$1" 2>/dev/null |
    openssl x509 -noout -ext subjectAltName 2>/dev/null | grep -q "DNS:$1" ||
    fail "nginx does not serve a certificate for $1"
  pass "nginx serves a certificate for $1"
}

state_is() { # release
  [[ "$(cat "$work/.release" 2>/dev/null)" == "$1" ]] || fail ".release is '$(cat "$work/.release" 2>/dev/null)', expected '$1'"
  pass ".release is ${1:-empty}"
}

last_good_is() { # release
  [[ -L "$work/.last-good" ]] || fail ".last-good is not a symlink"
  [[ "$(cat "$work/.last-good/release" 2>/dev/null)" == "$1" ]] ||
    fail ".last-good is '$(cat "$work/.last-good/release" 2>/dev/null)', expected '$1'"
  pass ".last-good -> $(readlink "$work/.last-good") ($1)"
}

no_release_of() { # tag: no saved release directory for it
  ! grep -qx "$1" "$work"/releases/*/release 2>/dev/null || fail "a release directory was saved for $1"
  pass "no release directory for $1"
}

has_release_files() { # dir
  local f
  for f in docker-compose.prod.yml nginx/default.conf.template .env image-prefix release cert-name; do
    [[ -s "$1/$f" ]] || fail "$1 has no $f"
  done
  pass "$1 has every release file"
}

# brings the live release (.last-good) back after a scenario that left another app running
restart_live_app() {
  (cd "$work" && ./dc up -d --force-recreate --no-deps api frontend) >/dev/null
}

# ---- scenarios ----
step "0. First deploy fails, no previous release"
set_env shop.example.com api.example.com "$acme_ok"
deploy broken 1
log_has "First deploy: there is no previous release."
log_has "First deploy failed"
[[ ! -e "$work/.last-good" && ! -e "$work/.release" ]] || fail "release state was written"
pass "no release state"
for svc in api frontend nginx; do
  ! is_running "$svc" || fail "$svc is still running"
done
pass "api, frontend and nginx are stopped"
is_running db || fail "db is not running"
docker volume inspect furnitureshop_db-data >/dev/null || fail "db volume was removed"
docker run --rm -v furnitureshop_letsencrypt:/le:ro busybox ls /le/live | grep -q furnitureshop- ||
  fail "certificate was removed"
pass "database, volumes and certificate kept"

# server deployed before nginx: the app behind Caddy, only .release saved
(cd "$work" && IMAGE_TAG=v0 ./dc up -d --no-deps api frontend) >/dev/null
echo v0 > "$work/.release"
# stands in for the old Caddy: HTTPS for both domains with a Pebble certificate
caddy_https() {
  cat > "$work/Caddyfile" <<'CADDY'
{
	acme_ca https://pebble:14000/dir
	acme_ca_root /certs/pebble-minica.pem
	email deploy-test@example.com
}
shop.example.com, api.example.com {
	respond "legacy-proxy" 200
}
CADDY
}
caddy_https
docker run -d --name furnitureshop-caddy-1 -p 80:80 -p 443:443 --add-host pebble:host-gateway \
  -v "$work/Caddyfile:/etc/caddy/Caddyfile:ro" \
  -v "$DEPLOY_TEST_CERTS/pebble-minica.pem:/certs/pebble-minica.pem:ro" \
  caddy:2-alpine >/dev/null
legacy_serves() {
  for _ in $(seq 1 30); do
    [[ "$(curl -s --max-time 5 https://shop.example.com/)" == legacy-proxy &&
       "$(curl -s --max-time 5 https://api.example.com/categories)" == legacy-proxy ]] && return 0
    sleep 2
  done
  return 1
}
legacy_serves || { docker logs --tail 40 furnitureshop-caddy-1; fail "Caddy did not start"; }
pass "Caddy serves both domains over HTTPS"

step "1. Caddy is restarted but does not answer over HTTPS"
# same container, but after a restart it only listens on plain HTTP
cat > "$work/Caddyfile" <<'CADDY'
{
	auto_https off
}
:80 {
	respond "legacy-proxy-http-only" 200
}
CADDY
deploy broken 2
log_has "Rollback result: app=restored, proxy=restored, https=failed"
log_has "RECOVERY INCOMPLETE"
docker inspect -f '{{.State.Running}}' furnitureshop-caddy-1 | grep -q true || fail "Caddy is not running"
pass "Caddy container is running"
! is_running nginx || fail "nginx is still running"
pass "nginx is stopped"
image_is api v0
image_is frontend v0
state_is v0
last_good_is v0
caddy_https
docker restart furnitureshop-caddy-1 >/dev/null
legacy_serves || fail "Caddy did not come back"
pass "Caddy serves both domains again"

step "2. First switch from Caddy fails"
deploy broken 1
log_has "Rollback result: app=restored, proxy=restored, https=ok"
legacy_serves || fail "Caddy is not serving again"
pass "Caddy is serving again"
! is_running nginx || fail "nginx is still running"
pass "nginx is stopped"
image_is api v0
image_is frontend v0
state_is v0

step "3. First switch succeeds"
deploy v1 0
serves shop.example.com api.example.com
[[ -z "$(docker ps -aq --filter name=furnitureshop-caddy)" ]] || fail "Caddy container was not removed"
pass "Caddy container removed"
image_is api v1
image_is frontend v1
state_is v1
last_good_is v1
has_release_files "$work/.last-good"
cert_name="$(cat "$work/.cert-name")"

step "4. Migration fails"
deploy badmigrate 1
serves shop.example.com api.example.com
image_is api v1
state_is v1

step "5. Health check fails"
deploy broken 1
log_has "api runs the previous image"
log_has "Rollback result: app=restored, proxy=restored, https=ok"
serves shop.example.com api.example.com
image_is api v1
image_is frontend v1
nginx_domain_is shop.example.com
state_is v1

step "6. Previous nginx config fails nginx -t during rollback"
saved_template="$work/.last-good/nginx/default.conf.template"
echo 'deploy_test_invalid_directive on;' >> "$saved_template"
deploy broken 2
log_has "the previous nginx config fails nginx -t, the running nginx is kept"
log_has "Rollback result: app=restored, proxy=failed"
log_has "PARTIAL RECOVERY"
is_running nginx || fail "nginx was stopped"
pass "the running nginx is kept"
image_is api v1
image_is frontend v1
serves shop.example.com api.example.com
last_good_is v1
cp "$work/nginx/default.conf.template" "$saved_template"

step "7. New domains, certificate cannot be issued"
set_env shop2.example.com api2.example.com "$acme_down"
deploy v2 1
serves shop.example.com api.example.com
nginx_domain_is shop.example.com
cert_for shop.example.com
image_is api v1
[[ "$(cat "$work/.cert-name")" == "$cert_name" ]] || fail ".cert-name changed"
pass ".cert-name unchanged"

step "8. New domains, health check fails"
set_env shop2.example.com api2.example.com "$acme_ok"
deploy broken 1
log_has "Check TLS certificate"
log_has "Check previous release at https://shop.example.com"
log_has "Rollback result: app=restored, proxy=restored, https=ok"
serves shop.example.com api.example.com
nginx_domain_is shop.example.com
cert_for shop.example.com
image_is api v1
image_is frontend v1
[[ "$(cat "$work/.cert-name")" == "$cert_name" ]] || fail ".cert-name changed"
pass ".cert-name unchanged"
state_is v1

step "9. Next release succeeds"
set_env shop.example.com api.example.com "$acme_ok"
deploy v2 0
serves shop.example.com api.example.com
image_is api v2
image_is frontend v2
state_is v2

step "10. Old nginx serves the new app, HTTPS answers 200"
# the local v2 tags now point at the v3 images: starting "v2" brings v3 back
for svc in api frontend; do docker tag "$prefix-$svc:v3" "$prefix-$svc:v2"; done
chmod a-w "$work/releases"   # the release cannot be saved -> rollback
deploy v3 2
chmod u+w "$work/releases"
log_has "release state not saved"
log_has "Rollback result: app=failed, proxy=restored, https=ok"
log_has "PARTIAL RECOVERY"
serves shop.example.com api.example.com
nginx_domain_is shop.example.com
runs_image_of api v3
runs_image_of frontend v3
last_good_is v2
no_release_of v3
for svc in api frontend; do docker pull -q "$prefix-$svc:v2" >/dev/null; done
restart_live_app
serves shop.example.com api.example.com
image_is api v2

step "11. Migrations forbid the app rollback, HTTPS answers 200"
chmod a-w "$work/releases"
deploy schema 2
chmod u+w "$work/releases"
log_has "migrations were applied"
log_has "Rollback result: app=skipped-migrations, proxy=restored, https=ok"
log_has "PARTIAL RECOVERY"
serves shop.example.com api.example.com
nginx_domain_is shop.example.com
image_is api schema
image_is frontend schema
last_good_is v2
state_is v2
(cd "$work" && ./dc exec -T db psql -U shop -d shop -qc \
  "delete from _prisma_migrations where migration_name = '99999999999999_deploy_test'")
restart_live_app
serves shop.example.com api.example.com
image_is api v2

step "12. .last-good cannot be switched, then the deploy is repeated"
before="$(readlink "$work/.last-good")"
mkdir -p "$work/.last-good.next/keep"
deploy v3 1
log_has ".last-good.next exists and is not a symlink"
log_has "release state not saved"
log_has "Rollback result: app=restored, proxy=restored, https=ok"
[[ "$(readlink "$work/.last-good")" == "$before" ]] || fail ".last-good was changed"
pass ".last-good unchanged"
no_release_of v3
image_is api v2
serves shop.example.com api.example.com
rm -rf "$work/.last-good.next"
deploy v3 0
image_is api v3
last_good_is v3
state_is v3

step "13. Migration of an older .last-good directory"
# the layout of earlier versions: .last-good is a directory, tag and
# certificate name in plain .release and .cert-name files
(
  cd "$work"
  cp -a "$(readlink .last-good)" .legacy.tmp
  rm .last-good .release .cert-name
  cp .legacy.tmp/release .release
  cp .legacy.tmp/cert-name .cert-name
  rm .legacy.tmp/release .legacy.tmp/cert-name
  mv .legacy.tmp .last-good
  rm -rf releases
  mkdir -p .last-good.next/keep
)
deploy v2 1
log_has "Migrate .last-good to a release directory"
log_has "the original directory is put back"
log_has "nothing was changed"
[[ -d "$work/.last-good" && ! -L "$work/.last-good" && -s "$work/.last-good/.env" &&
   -s "$work/.last-good/docker-compose.prod.yml" ]] || fail "original .last-good was not put back"
[[ ! -e "$work/.last-good.legacy" ]] || fail ".last-good.legacy was left"
[[ -z "$(ls "$work/releases")" ]] || fail "snapshot left: $(ls "$work/releases")"
[[ ! -L "$work/.release" && "$(cat "$work/.release")" == v3 ]] || fail ".release changed"
pass "original .last-good, .release and .cert-name untouched"
image_is api v3

# an interrupted run: the original was moved away, a partial snapshot is left
rm -rf "$work/.last-good.next"
mv "$work/.last-good" "$work/.last-good.legacy"
mkdir -p "$work/releases/legacy-19990101000000.tmp"
echo v3 > "$work/releases/legacy-19990101000000.tmp/release"
deploy broken 1
log_has "Resume an interrupted migration of .last-good"
log_has "original directory kept as .last-good.legacy"
log_has "Rollback result: app=restored, proxy=restored, https=ok"
[[ "$(readlink "$work/.last-good")" == releases/legacy-* ]] || fail ".last-good is not the snapshot"
has_release_files "$work/.last-good"
last_good_is v3
[[ -d "$work/.last-good.legacy" ]] || fail "original directory was not kept"
[[ -z "$(find "$work/releases" -name '*.tmp')" ]] || fail "partial snapshot left"
pass "original kept, no partial snapshot"
image_is api v3
image_is frontend v3
state_is v3
serves shop.example.com api.example.com

step "14. Only .release cannot be written"
rm "$work/.release"
mkdir -p "$work/.release/keep"
deploy v1 3
log_has "not updated: .release"
log_lacks ".cert-name could not be updated"
last_good_is v1
[[ "$(cat "$work/.cert-name")" == "$(cat "$work/.last-good/cert-name")" ]] || fail ".cert-name not updated"
pass ".cert-name updated"
[[ -d "$work/.release" ]] || fail ".release was replaced"
image_is api v1
image_is frontend v1
serves shop.example.com api.example.com
rm -rf "$work/.release"

step "15. Next release succeeds"
deploy v2 0
serves shop.example.com api.example.com
image_is api v2
image_is frontend v2
[[ -L "$work/.release" ]] || fail ".release is not linked again"
state_is v2
last_good_is v2

echo
echo "All deploy scenarios passed"

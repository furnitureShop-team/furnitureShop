#!/usr/bin/env bash
# Runs deploy/deploy.sh on a real Docker + Compose stack, like on the server:
# images come from a local registry, certificates from a local Pebble ACME server.
#
# Every failed deploy must exit with 1 and report the previous release as
# reachable over HTTPS (exit 2 means the recovery itself failed).
#
#   1. first switch from Caddy fails (broken frontend) -> Caddy is back
#   2. first switch succeeds                          -> nginx, Caddy removed
#   3. migration fails                                -> previous release keeps running
#   4. health check fails                             -> app and nginx rolled back
#   5. domains changed, certificate cannot be issued  -> old nginx and certificate untouched
#   6. domains changed, health check fails            -> old domains, certificate and app back
#   7. next release succeeds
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

push() { docker tag "$1" "$2" && docker push -q "$2" >/dev/null; }
for tag in v1 v2 broken badmigrate; do
  push "$src-api:ci" "$prefix-api:$tag"
done
for tag in v1 v2 broken; do
  push "$src-api-migrate:ci" "$prefix-api-migrate:$tag"
done
for tag in v1 v2 badmigrate; do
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
  grep -qF "$1" "$work/deploy.log" || { tail -n 80 "$work/deploy.log"; fail "deploy log has no '$1'"; }
  pass "deploy log: $1"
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

container() { (cd "$work" && ./dc ps -q "$1"); }

image_is() { # service tag
  local image
  image="$(docker inspect -f '{{.Config.Image}}' "$(container "$1")")"
  [[ "$image" == "$prefix-$1:$2" ]] || fail "$1 runs $image, expected tag $2"
  pass "$1 runs $2"
}

nginx_domain_is() {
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

# ---- scenarios ----
step "1. First switch from Caddy fails"
# stands in for the old Caddy: HTTPS for both domains with a Pebble certificate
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
set_env shop.example.com api.example.com "$acme_ok"
deploy broken 1
log_has "Previous release is reachable"
legacy_serves || fail "Caddy is not serving again"
pass "Caddy is serving again"
[[ -z "$(container nginx)" ]] || ! docker inspect -f '{{.State.Running}}' "$(container nginx)" | grep -q true ||
  fail "nginx is still running"
pass "nginx is stopped"
state_is ""

step "2. First switch succeeds"
deploy v1 0
serves shop.example.com api.example.com
[[ -z "$(docker ps -aq --filter name=furnitureshop-caddy)" ]] || fail "Caddy container was not removed"
pass "Caddy container removed"
state_is v1
cert_name="$(cat "$work/.cert-name")"
[[ -L "$work/.last-good" && -f "$work/.last-good/.env" ]] || fail ".last-good was not saved"
[[ "$(cat "$work/.last-good/release")" == v1 ]] || fail ".last-good is not v1"
pass ".last-good -> $(readlink "$work/.last-good")"

step "3. Migration fails"
deploy badmigrate 1
serves shop.example.com api.example.com
image_is api v1
state_is v1

step "4. Health check fails"
deploy broken 1
log_has "Previous release is reachable"
serves shop.example.com api.example.com
image_is api v1
image_is frontend v1
nginx_domain_is shop.example.com
state_is v1

step "5. New domains, certificate cannot be issued"
set_env shop2.example.com api2.example.com "$acme_down"
deploy v2 1
serves shop.example.com api.example.com
nginx_domain_is shop.example.com
cert_for shop.example.com
image_is api v1
[[ "$(cat "$work/.cert-name")" == "$cert_name" ]] || fail ".cert-name changed"
pass ".cert-name unchanged"

step "6. New domains, health check fails"
set_env shop2.example.com api2.example.com "$acme_ok"
deploy broken 1
log_has "Check TLS certificate"
log_has "Check previous release at https://shop.example.com"
log_has "Previous release is reachable"
serves shop.example.com api.example.com
nginx_domain_is shop.example.com
cert_for shop.example.com
image_is api v1
image_is frontend v1
[[ "$(cat "$work/.cert-name")" == "$cert_name" ]] || fail ".cert-name changed"
pass ".cert-name unchanged"
state_is v1

step "7. Next release succeeds"
set_env shop.example.com api.example.com "$acme_ok"
deploy v2 0
serves shop.example.com api.example.com
image_is api v2
image_is frontend v2
state_is v2

echo
echo "All deploy scenarios passed"

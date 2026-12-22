#!/usr/bin/env bash
# Checks the production ingress end to end: client -> nginx -> Next.js -> nginx -> NestJS.
#
# - each client IP gets its own login quota on the site and on the API domain;
# - client X-Forwarded-For, X-Real-IP, Forwarded and X-Ingress-Proxy-Secret
#   do not change the IP the API sees;
# - frontend and api are not reachable from outside the compose network;
# - nginx picks up a recreated api container with a new IP without a reload.
#
# Images must exist locally:
#   IMAGE_PREFIX=furnitureshop IMAGE_TAG=ci deploy/ci/ingress-rate-limit.sh
set -Eeuo pipefail
cd "$(dirname "$0")/.."

prefix="${IMAGE_PREFIX:-furnitureshop}"
export IMAGE_TAG="${IMAGE_TAG:-ci}"
export IMAGE_API="$prefix-api" IMAGE_MIGRATE="$prefix-api-migrate" IMAGE_FRONTEND="$prefix-frontend"
# Same API origin the frontend image is built with in docker-ci.yml.
export SITE_DOMAIN=shop.example.com API_DOMAIN=api.example.com
export POSTGRES_DB=shop POSTGRES_USER=shop
POSTGRES_PASSWORD="$(openssl rand -hex 16)"
JWT_SECRET="$(openssl rand -hex 32)"
JWT_REFRESH_SECRET="$(openssl rand -hex 32)"
INGRESS_SHARED_SECRET="$(openssl rand -hex 32)"
SSR_CATALOG_SECRET="$(openssl rand -hex 32)"
export POSTGRES_PASSWORD JWT_SECRET JWT_REFRESH_SECRET INGRESS_SHARED_SECRET SSR_CATALOG_SECRET
export AUTH_LOGIN_LIMIT=2 AUTH_LOGIN_TTL_MS=600000

project=furnitureshop-ingress-test
compose() {
  docker compose -p "$project" -f docker-compose.prod.yml -f ci/docker-compose.ingress-test.yml \
    --profile ingress-test "$@"
}

INGRESS_TEST_CERTS="$(mktemp -d)"
export INGRESS_TEST_CERTS
placeholder=""

cleanup() {
  local code=$?
  if (( code != 0 )); then
    compose ps -a || true
    compose logs --tail=100 api frontend nginx || true
  fi
  [[ -n "$placeholder" ]] && docker rm -f "$placeholder" >/dev/null 2>&1
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$INGRESS_TEST_CERTS"
  exit "$code"
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "ok - $*"; }

# ---- test CA and certificate in the certbot layout ----
(
  cd "$INGRESS_TEST_CERTS"
  mkdir -p letsencrypt/live/furnitureshop
  openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=ingress-test-ca \
    -keyout ca.key -out ca.pem 2>/dev/null
  openssl req -nodes -newkey rsa:2048 -subj "/CN=$SITE_DOMAIN" \
    -keyout letsencrypt/live/furnitureshop/privkey.pem -out leaf.csr 2>/dev/null
  printf 'subjectAltName=DNS:%s,DNS:%s\n' "$SITE_DOMAIN" "$API_DOMAIN" > leaf.ext
  openssl x509 -req -in leaf.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 1 \
    -extfile leaf.ext -out leaf.pem 2>/dev/null
  cat leaf.pem ca.pem > letsencrypt/live/furnitureshop/fullchain.pem
  chmod -R a+rX .
)

# ---- stack ----
compose up -d --wait db
compose run --rm migrate
compose up -d --wait api frontend nginx client-a client-b client-c client-d

request() { # client host path [curl args...] -> http status
  local client="$1" host="$2" path="$3"
  shift 3
  compose exec -T "$client" curl -sS -o /dev/null -w '%{http_code}' --max-time 20 \
    --cacert /certs/ca.pem --resolve "$host:443:172.29.0.10" "$@" "https://$host$path" || true
}

login() { # client host path [curl args...]
  local client="$1" host="$2" path="$3"
  shift 3
  request "$client" "$host" "$path" -X POST -H 'Content-Type: application/json' \
    -d "{\"email\":\"ingress-$RANDOM$RANDOM@example.test\",\"password\":\"wrong-password\"}" "$@"
}

spoofed() { # attempt number -> headers a client could send to fake its IP
  printf -- '-H\nX-Forwarded-For: 203.0.113.%s\n-H\nX-Real-IP: 198.51.100.%s\n-H\nForwarded: for=192.0.2.%s\n-H\nX-Ingress-Proxy-Secret: guess-%s\n' "$1" "$1" "$1" "$1"
}

expect() { # name got want
  [[ "$2" == "$3" ]] || fail "$1: HTTP $2, expected $3"
  pass "$1 ($2)"
}

check_quota() { # route-name host path client second-client
  local name="$1" host="$2" path="$3" client="$4" other="$5" i
  local -a headers
  for (( i = 1; i <= AUTH_LOGIN_LIMIT; i++ )); do
    mapfile -t headers < <(spoofed "$i")
    expect "$name: $client attempt $i" "$(login "$client" "$host" "$path" "${headers[@]}")" 401
  done
  mapfile -t headers < <(spoofed 99)
  expect "$name: $client over the limit, spoofed headers ignored" \
    "$(login "$client" "$host" "$path" "${headers[@]}")" 429
  expect "$name: $other has its own quota" "$(login "$other" "$host" "$path")" 401
}

expect "site through nginx" "$(request client-a "$SITE_DOMAIN" /ru -L)" 200
expect "api through nginx" "$(request client-a "$API_DOMAIN" /categories)" 200

check_quota "site /api/auth/login" "$SITE_DOMAIN" /api/auth/login client-a client-b
check_quota "api /auth/login" "$API_DOMAIN" /auth/login client-c client-d

# SSR traffic must survive an exhausted ordinary budget at the Next.js peer IP.
# Exhausting one verified visitor's SSR budget must still leave another visitor
# working. Run enough requests in one Node process to keep this check fast.
exhaust_catalog() { # optional SSR visitor IP; empty means ordinary peer quota
  compose exec -T frontend node --input-type=module - "$1" <<'NODE'
const ip = process.argv[2];
const headers = ip ? {
  'x-ssr-client-ip': ip,
  'x-ssr-catalog-secret': process.env.SSR_CATALOG_SECRET,
} : {};
let lastStatus;
for (let i = 0; i < 61; i++) {
  const response = await fetch(`${process.env.SSR_API_URL}/products?limit=1`, { headers });
  lastStatus = response.status;
  await response.text();
  if (![200, 429].includes(lastStatus)) throw new Error(`Unexpected HTTP ${lastStatus}`);
}
if (lastStatus !== 429) throw new Error('Catalog quota was not enforced');
NODE
}

catalog_body() {
  compose exec -T "$1" curl -fsS --max-time 20 --cacert /certs/ca.pem \
    --resolve "$SITE_DOMAIN:443:172.29.0.10" "https://$SITE_DOMAIN/en/catalog"
}

exhaust_catalog ""
catalog_error='<p class="font-medium">Could not load catalog products.</p>'
body="$(catalog_body client-c)"
[[ "$body" != *"$catalog_error"* ]] || fail "SSR shares the Next.js peer quota"
pass "SSR works after exhausting the ordinary Next.js peer budget"
exhaust_catalog 172.29.0.23
body="$(catalog_body client-c)"
[[ "$body" == *"$catalog_error"* ]] || fail "SSR visitor quota is not enforced"
body="$(catalog_body client-d)"
[[ "$body" != *"$catalog_error"* ]] || fail "SSR visitors share a budget"
pass "one SSR visitor is limited while another still loads the catalog"

# Even a known test secret cannot activate the internal policy on the API domain.
# If nginx lets these through, the exhausted SSR quota above returns 429.
expect "public API strips SSR credentials and client identity" \
  "$(request client-c "$API_DOMAIN" /products -H "X-SSR-Catalog-Secret: $SSR_CATALOG_SECRET" \
    -H 'X-SSR-Client-IP: 172.29.0.23')" 200

for target in frontend:3000 api:3001; do
  if compose exec -T client-a curl -sS -o /dev/null --max-time 5 "http://$target/" 2>/dev/null; then
    fail "$target is reachable from the edge network"
  fi
  pass "$target is not reachable from the edge network"
done

# ---- recreated upstream gets a new IP, nginx keeps working without reload ----
network="${project}_internal"
api_ip="$(docker inspect -f "{{(index .NetworkSettings.Networks \"$network\").IPAddress}}" "$(compose ps -q api)")"
compose rm -sf api >/dev/null
placeholder="$(docker run -d --network "$network" --ip "$api_ip" nginx:stable-alpine sleep 600)"
compose up -d --wait --no-deps api
new_ip="$(docker inspect -f "{{(index .NetworkSettings.Networks \"$network\").IPAddress}}" "$(compose ps -q api)")"
[[ "$new_ip" != "$api_ip" ]] || fail "api kept its IP, the check is not meaningful"
sleep 11 # nginx caches DNS answers for 10s (resolver valid=10s)
expect "api through nginx after recreate ($api_ip -> $new_ip)" "$(request client-a "$API_DOMAIN" /categories)" 200
expect "site through nginx after api recreate" "$(request client-a "$SITE_DOMAIN" /ru -L)" 200

echo "All ingress checks passed"

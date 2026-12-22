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
#    1. first deploy succeeds
#    2. migration fails                               -> previous release keeps running
#    3. health check fails                            -> app and nginx rolled back
#    4. previous nginx config fails nginx -t          -> 2, running nginx kept
#    5. domains changed, certificate cannot be issued -> old nginx and certificate untouched
#    6. domains changed, health check fails           -> old domains, certificate and app back
#    7. next release succeeds
#    8. old nginx serves the new app, HTTPS 200       -> 2 (app images not restored)
#    9. migrations forbid the app rollback            -> 2 even though HTTPS answers
#   10. .last-good cannot be switched, then redeploy  -> 1, then 0
#   11. only .release cannot be written               -> 3, release live, .cert-name updated
#   12. next release succeeds, markers linked again
#   13. two backups to a local S3 server (rclone serve s3), more changes, then
#       restore.sh brings back the database and files of each backup; a damaged
#       backup is refused; a missing uploads volume or a wrong key fail the backup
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
  docker rm -f pebble registry s3-test >/dev/null 2>&1 || true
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
for tag in v1 v2 v3 broken badmigrate schema; do
  push "$src-api:ci" "$prefix-api:$tag"
done
for tag in v1 v2 v3 broken; do
  push "$src-api-migrate:ci" "$prefix-api-migrate:$tag"
done
for tag in v1 v2 v3 badmigrate schema; do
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
cp -r "$repo/deploy/docker-compose.prod.yml" "$repo/deploy/deploy.sh" "$repo/deploy/dc" "$repo/deploy/nginx" \
  "$repo/deploy/backup.sh" "$repo/deploy/restore.sh" "$work/"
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
SSR_CATALOG_SECRET=deploy-test-ssr-secret-0123456789abcdef
ENV
}
acme_ok=https://pebble:14000/dir
acme_down=https://pebble:14999/dir

# ---- helpers ----
# A release that is meant to fail its health check ("broken") gets fewer
# attempts: 12 x 5 s is still enough for the restored release to answer.
deploy() { # tag expected-exit-code
  local tag="$1" want="$2" code=0 attempts=24
  [[ "$tag" == broken ]] && attempts=12
  (cd "$work" && IMAGE_TAG="$tag" IMAGE_PREFIX="$prefix" HEALTH_ATTEMPTS="$attempts" ./deploy.sh) \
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

step "1. First deploy succeeds"
deploy v1 0
serves shop.example.com api.example.com
image_is api v1
image_is frontend v1
state_is v1
last_good_is v1
has_release_files "$work/.last-good"
cert_name="$(cat "$work/.cert-name")"

step "2. Migration fails"
deploy badmigrate 1
serves shop.example.com api.example.com
image_is api v1
state_is v1

step "3. Health check fails"
deploy broken 1
log_has "api runs the previous image"
log_has "Rollback result: app=restored, proxy=restored, https=ok"
serves shop.example.com api.example.com
image_is api v1
image_is frontend v1
nginx_domain_is shop.example.com
state_is v1

step "4. Previous nginx config fails nginx -t during rollback"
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
log_has "Rollback result: app=restored, proxy=restored, https=ok"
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

step "8. Old nginx serves the new app, HTTPS answers 200"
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

step "9. Migrations forbid the app rollback, HTTPS answers 200"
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

step "10. .last-good cannot be switched, then the deploy is repeated"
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

step "11. Only .release cannot be written"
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

step "12. Next release succeeds"
deploy v2 0
serves shop.example.com api.example.com
image_is api v2
image_is frontend v2
[[ -L "$work/.release" ]] || fail ".release is not linked again"
state_is v2
last_good_is v2

step "13. Backup to S3 and restore"
# an S3-compatible server from the same rclone image backup.sh uses
docker run -d --name s3-test -p 9000:9000 --entrypoint sh rclone/rclone:latest -c \
  'mkdir -p /data/furnitureshop-test-backups && exec rclone serve s3 --addr :9000 --auth-key backup-test,backup-test-secret /data' >/dev/null
for _ in $(seq 1 30); do
  curl -s -o /dev/null http://127.0.0.1:9000/ && break
  sleep 1
done
curl -s -o /dev/null http://127.0.0.1:9000/ || { docker logs s3-test; fail "S3 test server did not start"; }
cat >> "$work/.env" <<'ENV'
BACKUP_S3_PROVIDER=Rclone
BACKUP_S3_ENDPOINT=http://127.0.0.1:9000
BACKUP_S3_REGION=us-east-1
BACKUP_S3_BUCKET=furnitureshop-test-backups
BACKUP_S3_KEY_ID=backup-test
BACKUP_S3_SECRET=backup-test-secret
ENV
s3() { # rclone against the test S3 server
  docker run --rm --network host -e RCLONE_CONFIG_T_TYPE=s3 -e RCLONE_CONFIG_T_PROVIDER=Rclone \
    -e RCLONE_CONFIG_T_ENDPOINT=http://127.0.0.1:9000 -e RCLONE_CONFIG_T_ACCESS_KEY_ID=backup-test \
    -e RCLONE_CONFIG_T_SECRET_ACCESS_KEY=backup-test-secret rclone/rclone:latest "$@"
}
s3 mkdir t:furnitureshop-test-backups
psql_shop() { (cd "$work" && ./dc exec -T db psql -X -qtA -v ON_ERROR_STOP=1 -U shop -d shop -c "$1"); }
on_uploads() { docker run --rm -v furnitureshop_uploads:/u busybox sh -c "$1"; }

uploads_state() { # name=content of every uploaded file, sorted
  on_uploads 'cd /u && find . -type f | sort | while read -r f; do printf "%s=%s " "${f#./}" "$(cat "$f")"; done'
}
probe() { psql_shop "select string_agg(v, ',' order by v) from backup_probe"; }
run_backup() {
  (cd "$work" && ./backup.sh) > "$work/backup.log" 2>&1 || { cat "$work/backup.log" >&2; fail "backup.sh failed"; }
  sed -n 's/.*Backup \([0-9_]*\) finished.*/\1/p' "$work/backup.log"
  sleep 1 # the next backup gets its own time
}
restore() { # args...
  (cd "$work" && ./restore.sh "$@" --yes) > "$work/restore.log" 2>&1 < /dev/null ||
    { cat "$work/restore.log"; fail "restore.sh $* failed"; }
}

# backup 1: database row "one", files a=v1, b=b1
psql_shop "create table backup_probe (v text); insert into backup_probe values ('one')"
on_uploads 'rm -f /u/a.txt /u/b.txt /u/d.txt /u/e.txt; echo v1 > /u/a.txt; echo b1 > /u/b.txt'
categories_before="$(psql_shop 'select count(*) from "Category"')"
base="$(on_uploads 'cd /u && find . -type f ! -name a.txt ! -name b.txt ! -name d.txt ! -name e.txt | wc -l')"
first="$(run_backup)"
[[ -n "$first" ]] || fail "backup 1 has no time"
pass "backup 1: $first"
s3 lsf "t:furnitureshop-test-backups/db/shop_$first.sql.gz" | grep -q . || fail "no dump of backup 1 in the bucket"
s3 lsf "t:furnitureshop-test-backups/uploads/manifests/$first.tsv" | grep -q . || fail "no uploads manifest of backup 1"
pass "bucket has the dump and the uploads manifest of backup 1"

# backup 2: row "two", a changed to v2, b deleted, d added
psql_shop "insert into backup_probe values ('two')"
on_uploads 'echo v2 > /u/a.txt; rm /u/b.txt; echo d > /u/d.txt'
second="$(run_backup)"
[[ -n "$second" && "$second" != "$first" ]] || fail "backup 2 has no time of its own"
pass "backup 2: $second"

# after the last backup: row "three", a=v3, e added (not backed up)
psql_shop "insert into backup_probe values ('three')"
on_uploads 'echo v3 > /u/a.txt; echo e > /u/e.txt'

# the oldest backup: database and files as they were then
restore all "$first"
[[ "$(probe)" == one ]] || fail "backup 1: database is '$(probe)', expected one"
pass "backup 1: database restored (one)"
state="$(uploads_state)"
[[ "$state" == *"a.txt=v1 "* && "$state" == *"b.txt=b1 "* && "$state" != *"d.txt"* && "$state" != *"e.txt"* ]] ||
  fail "backup 1: uploads are $state"
pass "backup 1: files restored (a=v1, b=b1, no d, no e)"
[[ "$(on_uploads 'cd /u && find . -type f ! -name a.txt ! -name b.txt ! -name d.txt ! -name e.txt | wc -l')" == "$base" ]] ||
  fail "backup 1: other uploaded files changed"
[[ "$(psql_shop 'select count(*) from "Category"')" == "$categories_before" ]] || fail "categories differ after restore"
pass "categories and other files unchanged ($categories_before categories, $base files)"
ls "$work"/backups/before-restore-*.sql.gz "$work"/backups/before-restore-uploads-*.tar.gz >/dev/null 2>&1 ||
  fail "the database or files were not saved before the restore"
pass "current database and files saved before the restore"

# the newer backup, files only
restore uploads "$second"
state="$(uploads_state)"
[[ "$state" == *"a.txt=v2 "* && "$state" == *"d.txt=d "* && "$state" != *"b.txt"* && "$state" != *"e.txt"* ]] ||
  fail "backup 2: uploads are $state"
pass "backup 2: files restored (a=v2, d, no b, no e)"

restore db latest
[[ "$(probe)" == "one,two" ]] || fail "latest database is '$(probe)', expected one,two"
pass "latest database restored (one,two)"
serves shop.example.com api.example.com
image_is api v2

# a damaged older version in the bucket: the restore refuses and changes nothing
s3 deletefile "t:furnitureshop-test-backups/uploads/history/$second/a.txt"
before="$(uploads_state)"
code=0
(cd "$work" && ./restore.sh uploads "$first" --yes) > "$work/restore.log" 2>&1 < /dev/null || code=$?
[[ $code -ne 0 ]] && grep -q "do not match its manifest" "$work/restore.log" ||
  { cat "$work/restore.log"; fail "a damaged backup was restored"; }
[[ "$(uploads_state)" == "$before" ]] || fail "files changed although the restore was refused"
pass "damaged backup refused, files unchanged"

# no uploads volume: the backup fails
code=0
(cd "$work" && BACKUP_UPLOADS_VOLUME=furnitureshop_no_such_volume ./backup.sh) > "$work/backup.log" 2>&1 || code=$?
[[ $code -eq 1 ]] && grep -q "uploads volume furnitureshop_no_such_volume not found" "$work/backup.log" ||
  { cat "$work/backup.log"; fail "backup.sh without the uploads volume: exit $code, expected 1"; }
pass "backup.sh without the uploads volume: exit 1"

# a wrong key: the backup fails and says where
sed -i 's/^BACKUP_S3_SECRET=.*/BACKUP_S3_SECRET=wrong-secret/' "$work/.env"
code=0
(cd "$work" && ./backup.sh) > "$work/backup.log" 2>&1 || code=$?
[[ $code -eq 1 ]] || { cat "$work/backup.log"; fail "backup.sh with a wrong key: exit $code, expected 1"; }
grep -q "backup failed at: upload of" "$work/backup.log" || { cat "$work/backup.log"; fail "no error about the upload"; }
pass "backup.sh with a wrong key: exit 1, upload error reported"

echo
echo "All deploy scenarios passed"

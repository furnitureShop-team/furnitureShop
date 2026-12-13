#!/usr/bin/env bash
# Nightly backup (cron, see README): database dump and uploaded files to an
# S3-compatible bucket (Backblaze B2, Cloudflare R2, MinIO).
#
#   ./backup.sh
#
# 1. pg_dump -> backups/daily/<db>_<time>.sql.gz, checked to be complete;
#    the last BACKUP_DAILY_KEEP (7) dumps stay on the server;
# 2. the dump is uploaded to <bucket>/db/ and its size checked in the bucket;
# 3. the uploads volume is synced to <bucket>/uploads/ (only changed files).
# How long copies are kept in the bucket is set by its lifecycle rules.
#
# rclone runs in Docker, nothing is installed on the server. On failure the
# script exits 1 and, if TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set in
# .env, sends a message to the team chat.
set -Eeuo pipefail
cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  echo "ERROR: $(pwd)/.env not found" >&2
  exit 1
fi
set -a; source .env; set +a

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }

notify_failure() {
  [[ -n "${TELEGRAM_BOT_TOKEN:-}" && -n "${TELEGRAM_CHAT_ID:-}" ]] || return 0
  local args=(--data-urlencode "chat_id=$TELEGRAM_CHAT_ID"
              --data-urlencode "text=❌ Бэкап ${SITE_DOMAIN:-сервера} не прошёл: $1. Лог: $(pwd)/backups/backup.log")
  [[ -n "${TELEGRAM_THREAD_ID:-}" ]] && args+=(--data-urlencode "message_thread_id=$TELEGRAM_THREAD_ID")
  curl -sS --max-time 15 -o /dev/null "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage" "${args[@]}" ||
    log "WARNING: Telegram message not sent"
}

step="start"
on_exit() {
  local code=$?
  if (( code != 0 )); then
    log "ERROR: backup failed at: $step"
    notify_failure "$step"
  fi
  exit "$code"
}
trap on_exit EXIT

missing=()
for var in POSTGRES_DB POSTGRES_USER BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_KEY_ID BACKUP_S3_SECRET; do
  [[ -n "${!var:-}" ]] || missing+=("$var")
done
if (( ${#missing[@]} )); then
  step="configuration (empty in .env: ${missing[*]})"
  exit 1
fi

# rclone in Docker. The remote "backup" is configured from the environment;
# the key is passed by variable name, so it never appears in the process list.
export RCLONE_CONFIG_BACKUP_TYPE=s3
export RCLONE_CONFIG_BACKUP_PROVIDER="${BACKUP_S3_PROVIDER:-Other}"
export RCLONE_CONFIG_BACKUP_ENDPOINT="$BACKUP_S3_ENDPOINT"
export RCLONE_CONFIG_BACKUP_REGION="${BACKUP_S3_REGION:-}"
export RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID="$BACKUP_S3_KEY_ID"
export RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET"
export RCLONE_CONFIG_BACKUP_NO_CHECK_BUCKET=true
rclone() { # [docker args...] -- rclone args...
  local docker_args=()
  while [[ "$1" != -- ]]; do docker_args+=("$1"); shift; done
  shift
  docker run --rm --network host \
    -e RCLONE_CONFIG_BACKUP_TYPE -e RCLONE_CONFIG_BACKUP_PROVIDER -e RCLONE_CONFIG_BACKUP_ENDPOINT \
    -e RCLONE_CONFIG_BACKUP_REGION -e RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID \
    -e RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY -e RCLONE_CONFIG_BACKUP_NO_CHECK_BUCKET \
    "${docker_args[@]}" "${RCLONE_IMAGE:-rclone/rclone:latest}" "$@"
}
remote="backup:$BACKUP_S3_BUCKET"
uploads_volume="${COMPOSE_PROJECT_NAME:-furnitureshop}_uploads"

mkdir -p backups/daily
exec 9>backups/.backup.lock
if ! flock -n 9; then
  step="lock (another backup is running)"
  exit 1
fi

# ---- 1. database dump ----------------------------------------------------------
step="database dump"
name="${POSTGRES_DB}_$(date -u +%Y%m%d_%H%M%S).sql.gz"
log "Dump $POSTGRES_DB -> backups/daily/$name"
./dc exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip > "backups/daily/$name.tmp"
gzip -t "backups/daily/$name.tmp"
# pg_dump writes this line last: its absence means the dump was cut off
gunzip -c "backups/daily/$name.tmp" | tail -n 5 | grep -q 'PostgreSQL database dump complete'
mv "backups/daily/$name.tmp" "backups/daily/$name"
ls -1t backups/daily/*.sql.gz | tail -n +"$(( ${BACKUP_DAILY_KEEP:-7} + 1 ))" | xargs -r rm -f
size="$(wc -c < "backups/daily/$name" | tr -d ' ')"
log "Dump is complete, $size bytes"

# ---- 2. upload the dump ---------------------------------------------------------
step="upload of $name"
log "Upload -> $BACKUP_S3_BUCKET/db/$name"
rclone -v "$(pwd)/backups/daily:/dump:ro" -- copyto "/dump/$name" "$remote/db/$name"
remote_size="$(rclone -- lsf --format s "$remote/db/$name" | tr -d '[:space:]')"
if [[ "$remote_size" != "$size" ]]; then
  step="upload check of $name (bucket has '${remote_size:-nothing}', expected $size bytes)"
  exit 1
fi

# ---- 3. uploaded files ----------------------------------------------------------
step="sync of uploaded files"
if docker volume inspect "$uploads_volume" >/dev/null 2>&1; then
  log "Sync volume $uploads_volume -> $BACKUP_S3_BUCKET/uploads/"
  rclone -v "$uploads_volume:/uploads:ro" -- sync /uploads "$remote/uploads" --stats-one-line --stats-log-level NOTICE
else
  log "WARNING: volume $uploads_volume not found, uploaded files are not backed up"
fi

step="done"
log "Backup finished: db/$name and uploads/"

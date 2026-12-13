#!/usr/bin/env bash
# Restores the database or uploaded files from the backup bucket (backup.sh).
#
#   ./restore.sh list                        dumps in the bucket, newest last
#   ./restore.sh db latest|<dump name|file>  replace the database with a dump
#   ./restore.sh uploads                     copy files from the bucket back
#   add --yes to skip the confirmation (scripts, CI)
#
# db: the dump is downloaded and checked, the current database is saved to
# backups/before-restore-<time>.sql.gz, api and frontend are stopped, the
# public schema is recreated from the dump, api and frontend are started again.
# If anything fails, the message says how to go back to the saved database.
#
# uploads: files from the bucket are copied into the uploads volume; files that
# exist only on the server are kept.
set -Eeuo pipefail
cd "$(dirname "$0")"

usage() {
  sed -n '3,7p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

yes=0
args=()
for arg in "$@"; do
  if [[ "$arg" == --yes ]]; then yes=1; else args+=("$arg"); fi
done
set -- "${args[@]+"${args[@]}"}"
command="${1:-}"
[[ -n "$command" ]] || usage

if [[ ! -f .env ]]; then
  echo "ERROR: $(pwd)/.env not found" >&2
  exit 1
fi
set -a; source .env; set +a

for var in POSTGRES_DB POSTGRES_USER BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_KEY_ID BACKUP_S3_SECRET; do
  [[ -n "${!var:-}" ]] || { echo "ERROR: $var is empty in .env" >&2; exit 1; }
done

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
    "${docker_args[@]+"${docker_args[@]}"}" "${RCLONE_IMAGE:-rclone/rclone:latest}" "$@"
}
remote="backup:$BACKUP_S3_BUCKET"
uploads_volume="${COMPOSE_PROJECT_NAME:-furnitureshop}_uploads"

confirm() { # question expected-answer
  (( yes )) && return 0
  local answer
  read -r -p "$1 " answer
  [[ "$answer" == "$2" ]] || { echo "Cancelled." >&2; exit 1; }
}

complete_dump() { # file
  gzip -t "$1" && gunzip -c "$1" | tail -n 5 | grep -q 'PostgreSQL database dump complete'
}

psql_db() { ./dc exec -T db psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"; }

restore_db() { # latest | dump name | local file
  local source="${1:-}" file
  [[ -n "$source" ]] || usage
  mkdir -p backups/restore
  if [[ -f "$source" ]]; then
    file="$source"
  else
    if [[ "$source" == latest ]]; then
      source="$(rclone -- lsf "$remote/db/" --include '*.sql.gz' | sort | tail -n 1)"
      [[ -n "$source" ]] || { echo "ERROR: no dumps in $BACKUP_S3_BUCKET/db/" >&2; exit 1; }
    fi
    echo "Download $BACKUP_S3_BUCKET/db/$source"
    rclone --user "$(id -u):$(id -g)" -v "$(pwd)/backups/restore:/restore" -- \
      copyto "$remote/db/$source" "/restore/$source"
    file="backups/restore/$source"
  fi
  complete_dump "$file" || { echo "ERROR: $file is damaged or incomplete" >&2; exit 1; }
  echo "Dump $file is complete."

  confirm "This replaces the database $POSTGRES_DB with $file. Type the database name to continue:" "$POSTGRES_DB"

  local safety
  safety="backups/before-restore-$(date -u +%Y%m%d_%H%M%S).sql.gz"
  echo "Save the current database -> $safety"
  ./dc exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip > "$safety"
  complete_dump "$safety" || { echo "ERROR: could not save the current database, nothing was changed" >&2; exit 1; }

  trap 'echo "ERROR: restore failed. The previous database is in $safety:" >&2
        echo "  ./restore.sh db $safety --yes" >&2' ERR
  echo "Stop api and frontend"
  ./dc stop api frontend
  echo "Restore $file"
  psql_db -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
  gunzip -c "$file" | psql_db
  trap - ERR
  echo "Start api and frontend"
  ./dc up -d --no-deps api frontend
  echo "Database $POSTGRES_DB restored from $file. Previous database: $safety"
}

restore_uploads() {
  docker volume inspect "$uploads_volume" >/dev/null 2>&1 ||
    { echo "ERROR: volume $uploads_volume not found" >&2; exit 1; }
  confirm "Copy files from $BACKUP_S3_BUCKET/uploads/ into $uploads_volume (existing files with the same name are replaced)? Type yes:" yes
  rclone -v "$uploads_volume:/uploads" -- copy "$remote/uploads" /uploads --stats-one-line --stats-log-level NOTICE
  # files written by rclone belong to root; give them to the owner of the volume
  docker run --rm -v "$uploads_volume:/uploads" --entrypoint sh "${RCLONE_IMAGE:-rclone/rclone:latest}" \
    -c 'chown -R "$(stat -c %u:%g /uploads)" /uploads'
  echo "Uploaded files restored into $uploads_volume"
}

case "$command" in
  list) rclone -- lsf "$remote/db/" --include '*.sql.gz' --format "tsp" --separator "  " | sort -k3 ;;
  db) restore_db "${2:-}" ;;
  uploads) restore_uploads ;;
  *) usage ;;
esac

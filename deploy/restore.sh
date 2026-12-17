#!/usr/bin/env bash
# Restores the database and uploaded files from the backup bucket (backup.sh).
#
#   ./restore.sh list                    backups in the bucket, newest last
#   ./restore.sh all     latest|<backup> database and uploads of one backup
#   ./restore.sh db      latest|<backup> database only (<backup> may be a local dump file)
#   ./restore.sh uploads latest|<backup> uploaded files only
#   <backup>: its time (20261217_211500) or dump name; add --yes to skip the question
#
# Nothing is changed until everything needed is downloaded and checked:
# db:      the dump is complete; the current database is saved to
#          backups/before-restore-<time>.sql.gz, api and frontend are stopped,
#          the public schema is recreated from the dump, api and frontend start.
# uploads: the files of that backup are rebuilt from uploads/current/ and the
#          older versions in uploads/history/, and must match the backup's
#          manifest exactly (MD5 of every file); the current files are saved to
#          backups/before-restore-uploads-<time>.tar.gz, then the volume gets
#          exactly the files of that backup (files added later are removed).
set -Eeuo pipefail
cd "$(dirname "$0")"

usage() {
  sed -n '3,9p' "$0" | sed 's/^# \{0,1\}//' >&2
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
rclone_image="${RCLONE_IMAGE:-rclone/rclone:latest}"
rclone() { # [docker args...] -- rclone args...
  local docker_args=()
  while [[ "$1" != -- ]]; do docker_args+=("$1"); shift; done
  shift
  docker run --rm --network host \
    -e RCLONE_CONFIG_BACKUP_TYPE -e RCLONE_CONFIG_BACKUP_PROVIDER -e RCLONE_CONFIG_BACKUP_ENDPOINT \
    -e RCLONE_CONFIG_BACKUP_REGION -e RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID \
    -e RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY -e RCLONE_CONFIG_BACKUP_NO_CHECK_BUCKET \
    "${docker_args[@]+"${docker_args[@]}"}" "$rclone_image" "$@"
}
remote="backup:$BACKUP_S3_BUCKET"
uploads_volume="${BACKUP_UPLOADS_VOLUME:-${COMPOSE_PROJECT_NAME:-furnitureshop}_uploads}"
work="backups/restore"
mkdir -p "$work"
# rclone writes into $work as the current user, so the files stay ours
work_rclone() { rclone --user "$(id -u):$(id -g)" -v "$(pwd)/$work:/work" -- "$@"; }

now() { date -u +%Y%m%d_%H%M%S; }

complete_dump() { # file
  gzip -t "$1" && gunzip -c "$1" | tail -n 5 | grep -q 'PostgreSQL database dump complete'
}

psql_db() { ./dc exec -T db psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"; }

dump_stamps()     { rclone -- lsf "$remote/db/" --include "${POSTGRES_DB}_*.sql.gz" | sed -e "s/^${POSTGRES_DB}_//" -e 's/\.sql\.gz$//' | LC_ALL=C sort; }
manifest_stamps() { rclone -- lsf "$remote/uploads/manifests/" --include '*.tsv' | sed 's/\.tsv$//' | LC_ALL=C sort; }

# <backup> -> its time stamp. kind: db, uploads or all (latest = newest backup that has it).
resolve_stamp() { # kind backup
  local kind="$1" backup="$2" stamp
  if [[ "$backup" == latest ]]; then
    case "$kind" in
      db) stamp="$(dump_stamps | tail -n 1)" ;;
      uploads) stamp="$(manifest_stamps | tail -n 1)" ;;
      all) stamp="$(LC_ALL=C comm -12 <(dump_stamps) <(manifest_stamps) | tail -n 1)" ;;
    esac
    [[ -n "$stamp" ]] || { echo "ERROR: no backup with $kind in $BACKUP_S3_BUCKET" >&2; exit 1; }
  else
    stamp="$(basename "$backup")"
    stamp="${stamp#"${POSTGRES_DB}_"}"
    stamp="${stamp%.sql.gz}"
  fi
  [[ "$stamp" =~ ^[0-9]{8}_[0-9]{6}$ ]] || { echo "ERROR: '$backup' is not a backup time or dump name" >&2; exit 1; }
  echo "$stamp"
}

confirm() { # question expected-answer
  (( yes )) && return 0
  local answer
  read -r -p "$1 " answer
  [[ "$answer" == "$2" ]] || { echo "Cancelled." >&2; exit 1; }
}

# ---- database --------------------------------------------------------------------

db_file=""
prepare_db() { # backup | local dump file
  if [[ -f "$1" ]]; then
    db_file="$1"
  else
    local stamp source
    stamp="$(resolve_stamp db "$1")"
    source="${POSTGRES_DB}_$stamp.sql.gz"
    echo "Download $BACKUP_S3_BUCKET/db/$source"
    work_rclone copyto "$remote/db/$source" "/work/$source"
    db_file="$work/$source"
  fi
  complete_dump "$db_file" || { echo "ERROR: $db_file is damaged or incomplete" >&2; exit 1; }
  echo "Dump $db_file is complete."
}

apply_db() {
  local safety
  safety="backups/before-restore-$(now).sql.gz"
  echo "Save the current database -> $safety"
  ./dc exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner | gzip > "$safety"
  complete_dump "$safety" || { echo "ERROR: could not save the current database, nothing was changed" >&2; exit 1; }

  trap 'echo "ERROR: database restore failed. The previous database is in $safety:" >&2
        echo "  ./restore.sh db $safety --yes" >&2' ERR
  echo "Stop api and frontend"
  ./dc stop api frontend
  echo "Restore $db_file"
  psql_db -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
  gunzip -c "$db_file" | psql_db
  trap - ERR
  echo "Start api and frontend"
  ./dc up -d --no-deps api frontend
  echo "Database $POSTGRES_DB restored from $db_file. Previous database: $safety"
}

# ---- uploads ---------------------------------------------------------------------

uploads_stamp=""
uploads_dir=""
# Rebuilds the files of a backup in $work/uploads-<stamp>: the version a file
# had at that backup is the one moved to history/ by the first later backup
# that replaced or deleted it, or else the one still in current/.
prepare_uploads() { # backup
  local stamp manifest want later dir
  stamp="$(resolve_stamp uploads "$1")"
  manifest="$work/uploads_$stamp.tsv"
  echo "Download $BACKUP_S3_BUCKET/uploads/manifests/$stamp.tsv"
  work_rclone copyto "$remote/uploads/manifests/$stamp.tsv" "/work/uploads_$stamp.tsv" ||
    { echo "ERROR: backup $stamp has no uploads manifest" >&2; exit 1; }
  want="$work/uploads_$stamp.paths"
  cut -f3- "$manifest" | LC_ALL=C sort > "$want"

  uploads_dir="$work/uploads-$stamp"
  rm -rf "$uploads_dir" "$work"/uploads_"$stamp".from-*
  mkdir -p "$uploads_dir"

  copy_from() { # remote-dir list-name
    local list="$work/uploads_$stamp.from-$2"
    LC_ALL=C comm -12 "$want" <({ rclone -- lsf -R --files-only "$remote/uploads/$1" 2>/dev/null || true; } | LC_ALL=C sort) > "$list"
    [[ -s "$list" ]] || return 0
    echo "  $(wc -l < "$list" | tr -d ' ') files from uploads/$1"
    work_rclone copy "$remote/uploads/$1" "/work/uploads-$stamp" \
      --files-from-raw "/work/$(basename "$list")" --ignore-times --stats-log-level NOTICE
  }
  echo "Rebuild the uploads of backup $stamp"
  copy_from current current
  # later backups, newest first, so the earliest one's version is written last
  # (no history/ yet after the first backups: nothing to add)
  later="$({ rclone -- lsf --dirs-only "$remote/uploads/history/" 2>/dev/null || true; } | tr -d '/' |
    awk -v s="$stamp" '$0 > s' | LC_ALL=C sort -r)"
  for dir in $later; do
    copy_from "history/$dir" "$dir"
  done

  # exactly the files of the manifest, with the same content (MD5) and size
  local rebuilt="$work/uploads_$stamp.rebuilt"
  work_rclone lsf -R --files-only --hash MD5 --format hsp --separator $'\t' "/work/uploads-$stamp" |
    LC_ALL=C sort > "$rebuilt"
  if ! diff -q <(LC_ALL=C sort "$manifest") "$rebuilt" >/dev/null; then
    echo "ERROR: the rebuilt uploads of $stamp do not match its manifest, nothing was changed:" >&2
    diff <(LC_ALL=C sort "$manifest") "$rebuilt" | head -n 20 >&2 || true
    exit 1
  fi
  uploads_stamp="$stamp"
  echo "Uploads of $stamp: $(wc -l < "$want" | tr -d ' ') files, match the manifest."
}

apply_uploads() {
  docker volume inspect "$uploads_volume" >/dev/null 2>&1 ||
    { echo "ERROR: volume $uploads_volume not found" >&2; exit 1; }
  local safety
  safety="before-restore-uploads-$(now).tar.gz"
  echo "Save the current files -> backups/$safety"
  docker run --rm -v "$uploads_volume:/uploads:ro" -v "$(pwd)/backups:/backups" --entrypoint sh "$rclone_image" \
    -c "tar -czf '/backups/$safety' -C /uploads . && chown $(id -u):$(id -g) '/backups/$safety'"
  echo "Replace the files in $uploads_volume with backup $uploads_stamp"
  rclone -v "$uploads_volume:/uploads" -v "$(pwd)/$uploads_dir:/restore:ro" -- \
    sync /restore /uploads --ignore-times --stats-one-line --stats-log-level NOTICE
  # files written by rclone belong to root; give them to the owner of the volume
  docker run --rm -v "$uploads_volume:/uploads" --entrypoint sh "$rclone_image" \
    -c 'chown -R "$(stat -c %u:%g /uploads)" /uploads'
  rm -rf "$uploads_dir"
  echo "Uploaded files restored from backup $uploads_stamp. Previous files: backups/$safety"
}

# ---- commands ----------------------------------------------------------------------

case "$command" in
  list)
    echo "time              database  uploads"
    LC_ALL=C join -a1 -a2 -e - -o 0,1.2,2.2 \
      <(dump_stamps | sed 's/$/ yes/') <(manifest_stamps | sed 's/$/ yes/') |
      awk '{ printf "%-17s %-9s %s\n", $1, $2, $3 }'
    ;;
  db)
    [[ -n "${2:-}" ]] || usage
    prepare_db "$2"
    confirm "This replaces the database $POSTGRES_DB with $db_file. Type the database name to continue:" "$POSTGRES_DB"
    apply_db
    ;;
  uploads)
    [[ -n "${2:-}" ]] || usage
    prepare_uploads "$2"
    confirm "This replaces all uploaded files with those of backup $uploads_stamp (files added later are removed). Type yes:" yes
    apply_uploads
    ;;
  all)
    [[ -n "${2:-}" ]] || usage
    stamp="$(resolve_stamp all "$2")"
    prepare_db "$stamp"
    prepare_uploads "$stamp"
    confirm "This replaces the database $POSTGRES_DB and all uploaded files with backup $stamp. Type the database name to continue:" "$POSTGRES_DB"
    apply_db
    apply_uploads
    ;;
  *) usage ;;
esac

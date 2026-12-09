#!/usr/bin/env bash
# SmartMaintenance restore (C-21): puts back a backup made by deploy/backup.sh.
#
#   deploy/restore.sh 20261209-030000
#
# It REPLACES the current database and files with the ones of that backup. It asks you
# to type RESTORE first (or set CONFIRM=RESTORE for an unattended rehearsal). Take a
# snapshot of the VPS before restoring in production.
#
# Variables (optional): BACKUP_DIR, COMPOSE_PROJECT (same defaults as backup.sh),
# START_APP=0 to leave the app stopped afterwards.
set -euo pipefail

cd "$(dirname "$0")/.."

STAMP="${1:?Usage: deploy/restore.sh <stamp>, e.g. 20261209-030000 (see BACKUP_DIR)}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/smartmaintenance}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-smartmaintenance}"
COMPOSE=(docker compose -p "$COMPOSE_PROJECT")

log() { echo "$(date -u +%FT%TZ) $*"; }

db_file="$BACKUP_DIR/db-$STAMP.dump"
[ -f "$db_file" ] || { echo "No database dump $db_file" >&2; exit 1; }

# Corrupt or incomplete copies are refused before anything is changed.
if [ -f "$BACKUP_DIR/SHA256SUMS-$STAMP" ]; then
  (cd "$BACKUP_DIR" && sha256sum --check "SHA256SUMS-$STAMP")
else
  log "warning: no SHA256SUMS-$STAMP, the files cannot be verified"
fi

if [ "${CONFIRM:-}" != "RESTORE" ]; then
  read -r -p "This replaces the database and files of '$COMPOSE_PROJECT' with backup $STAMP. Type RESTORE: " answer
  [ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }
fi

# The app stays down while its data changes underneath it.
if "${COMPOSE[@]}" ps --services --status running | grep -qx backend; then
  log "stopping the app"
  "${COMPOSE[@]}" stop frontend backend
fi

log "restoring the database from $db_file"
"${COMPOSE[@]}" exec -T db sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --exit-on-error' \
  < "$db_file"

for volume in evidence_data exports_data; do
  archive="$BACKUP_DIR/${volume}-$STAMP.tar.gz"
  [ -f "$archive" ] || { log "no $archive, $volume left as it is"; continue; }
  name="${COMPOSE_PROJECT}_${volume}"
  docker volume create "$name" > /dev/null
  log "restoring $name from $archive"
  docker run --rm -v "$name:/data" -v "$BACKUP_DIR:/backup:ro" alpine:3 \
    sh -c "find /data -mindepth 1 -delete && tar xzf /backup/$(basename "$archive") -C /data"
done

# On start the image runs `alembic upgrade head`: an older backup is brought up to date.
# START_APP=0 leaves it stopped (rehearsals on a database-only stack).
if [ "${START_APP:-1}" = "1" ]; then
  log "starting the app"
  "${COMPOSE[@]}" up -d backend frontend
fi
log "restore of $STAMP done; check /health/ready and sign in"

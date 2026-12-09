#!/usr/bin/env bash
# SmartMaintenance backup (C-21): PostgreSQL dump plus the evidence photos/selfies and
# the generated reports, with rotation. Run on the VPS from cron, e.g. every Sunday 03:00:
#
#   0 3 * * 0 /opt/smartmaintenance/deploy/backup.sh >> /var/log/smartmaintenance-backup.log 2>&1
#
# Variables (optional):
#   BACKUP_DIR       where the files go           (default /var/backups/smartmaintenance)
#   RETENTION_DAYS   delete backups older than it (default 56 = 8 weekly copies)
#   COMPOSE_PROJECT  docker compose project name  (default smartmaintenance)
#
# Copy BACKUP_DIR off the VPS too (and keep the Hostinger weekly snapshot): a backup on
# the same disk does not survive the loss of the server.
set -euo pipefail

cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/var/backups/smartmaintenance}"
RETENTION_DAYS="${RETENTION_DAYS:-56}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-smartmaintenance}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
COMPOSE=(docker compose -p "$COMPOSE_PROJECT")

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
umask 077

log() { echo "$(date -u +%FT%TZ) $*"; }

# 1. Database: custom format (compressed, restorable table by table). The credentials
#    stay inside the container; nothing is passed on the command line.
db_file="$BACKUP_DIR/db-$STAMP.dump"
log "dumping the database to $db_file"
"${COMPOSE[@]}" exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner' \
  > "$db_file.partial"
mv "$db_file.partial" "$db_file"

# 2. Files: evidence photos and selfies (C-15, C-27) and generated reports.
for volume in evidence_data exports_data; do
  name="${COMPOSE_PROJECT}_${volume}"
  if ! docker volume inspect "$name" > /dev/null 2>&1; then
    log "volume $name not found, skipped"
    continue
  fi
  archive="$BACKUP_DIR/${volume}-$STAMP.tar.gz"
  log "archiving $name to $archive"
  docker run --rm -v "$name:/data:ro" -v "$BACKUP_DIR:/backup" alpine:3 \
    tar czf "/backup/$(basename "$archive").partial" -C /data .
  mv "$archive.partial" "$archive"
done

# 3. Checksums, checked by restore.sh before it touches anything.
(cd "$BACKUP_DIR" && sha256sum ./*-"$STAMP".* > "SHA256SUMS-$STAMP")

# 4. Rotation.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name '*_data-*.tar.gz' -o -name 'SHA256SUMS-*' \) \
  -mtime +"$RETENTION_DAYS" -print -delete

log "backup $STAMP done"

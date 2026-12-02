#!/usr/bin/env bash
set -euo pipefail
umask 077

# Zero-cost atomic SQLite WAL backup + asymmetric age encryption.
# Usage: AGE_PUBLIC_KEY="age1..." ./infra/scripts/backup.sh
# Requires: sqlite3, tar, age (private decryption key stays strictly offline).

DB_PATH="${DATABASE_PATH:-/var/lib/reme-wheel/wheel.db}"
UPLOADS_DIR="${UPLOADS_DIR:-/var/lib/reme-wheel/uploads}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/reme-wheel}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

if [[ -z "${AGE_PUBLIC_KEY:-}" ]]; then
  echo "ERROR: AGE_PUBLIC_KEY must be set" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
TMP_DIR="$(mktemp -d "$BACKUP_DIR/.backup.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT

# Atomic WAL-safe snapshot via VACUUM INTO (never cp a live WAL file)
sqlite3 -bail -cmd '.timeout 5000' "$DB_PATH" "VACUUM INTO '${TMP_DIR//\'/\'\'}/wheel.db';"
sqlite3 "${TMP_DIR}/wheel.db" "PRAGMA integrity_check;" | grep -qx "ok"

ARCHIVE_PATH="${BACKUP_DIR}/reme-wheel-${STAMP}.tar.gz.age"
PENDING_ARCHIVE="$TMP_DIR/backup.age"
if [[ -d "$UPLOADS_DIR" ]]; then
  UPLOADS_PARENT="$(cd "$(dirname "$UPLOADS_DIR")" && pwd -P)"
  tar -czf - -C "$TMP_DIR" wheel.db -C "$UPLOADS_PARENT" "$(basename "$UPLOADS_DIR")" \
    | age -r "$AGE_PUBLIC_KEY" -o "$PENDING_ARCHIVE"
else
  tar -czf - -C "$TMP_DIR" wheel.db | age -r "$AGE_PUBLIC_KEY" -o "$PENDING_ARCHIVE"
fi

mv -- "$PENDING_ARCHIVE" "$ARCHIVE_PATH"
find "$BACKUP_DIR" -name 'reme-wheel-*.tar.gz.age' -mtime "+${RETENTION_DAYS}" -delete

if [[ -n "${BACKUP_HEARTBEAT_URL:-}" ]]; then
  curl -fsS -m 10 "$BACKUP_HEARTBEAT_URL" >/dev/null || true
fi

echo "Encrypted backup created: ${ARCHIVE_PATH}"

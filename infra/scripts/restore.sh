#!/usr/bin/env bash
set -euo pipefail
umask 077

# Verified restoration & non-destructive integrity drill script for Re'Me Wheel archives.
#
# Non-destructive verification drill (does NOT touch live DB):
#   AGE_IDENTITY_FILE=/path/to/key.txt ./infra/scripts/restore.sh --verify-only /var/backups/reme-wheel/reme-wheel-....tar.gz.age
#
# Full restoration (service MUST be stopped first):
#   sudo systemctl stop reme-wheel
#   AGE_IDENTITY_FILE=/path/to/key.txt ./infra/scripts/restore.sh /var/backups/reme-wheel/reme-wheel-....tar.gz.age
#   sudo systemctl start reme-wheel

VERIFY_ONLY=0
if [[ "${1:-}" == "--verify-only" ]]; then
  VERIFY_ONLY=1
  shift
fi

ARCHIVE_PATH="${1:-}"
if [[ -z "$ARCHIVE_PATH" || ! -f "$ARCHIVE_PATH" ]]; then
  echo "Usage: AGE_IDENTITY_FILE=/path/to/key.txt $0 [--verify-only] <archive.tar.gz.age>" >&2
  exit 1
fi

if [[ -z "${AGE_IDENTITY_FILE:-}" || ! -f "${AGE_IDENTITY_FILE}" ]]; then
  echo "ERROR: AGE_IDENTITY_FILE must point to a readable age private key file." >&2
  exit 1
fi

DB_PATH="${DATABASE_PATH:-/var/lib/reme-wheel/wheel.db}"
UPLOADS_DIR="${UPLOADS_DIR:-/var/lib/reme-wheel/uploads}"
SERVICE_USER="${SERVICE_USER:-remewheel}"
SERVICE_GROUP="${SERVICE_GROUP:-remewheel}"

TMP_DIR="$(mktemp -d)"
DB_STAGE=''
UPLOAD_STAGE=''
cleanup() {
  rm -rf -- "$TMP_DIR"
  if [[ -n "$DB_STAGE" ]]; then rm -f -- "$DB_STAGE"; fi
  if [[ -n "$UPLOAD_STAGE" ]]; then
    rm -rf -- "$UPLOAD_STAGE/new"
    rmdir -- "$UPLOAD_STAGE" 2>/dev/null || true
  fi
}
trap cleanup EXIT

age -d -i "$AGE_IDENTITY_FILE" "$ARCHIVE_PATH" | tar -xzf - -C "$TMP_DIR"

if [[ ! -f "${TMP_DIR}/wheel.db" ]]; then
  echo "ERROR: Decrypted archive does not contain wheel.db" >&2
  exit 1
fi

INTEGRITY="$(sqlite3 "${TMP_DIR}/wheel.db" "PRAGMA integrity_check;")"
if [[ "$INTEGRITY" != "ok" ]]; then
  echo "ERROR: SQLite integrity_check failed: ${INTEGRITY}" >&2
  exit 1
fi
if [[ -n "$(sqlite3 "$TMP_DIR/wheel.db" 'PRAGMA foreign_key_check;')" ]]; then
  echo 'ERROR: SQLite foreign_key_check failed.' >&2
  exit 1
fi

CAMPAIGN_COUNT="$(sqlite3 "${TMP_DIR}/wheel.db" "SELECT COUNT(*) FROM campaigns;")"
ENTITLEMENT_COUNT="$(sqlite3 "${TMP_DIR}/wheel.db" "SELECT COUNT(*) FROM entitlements;")"
echo "Archive verified OK (campaigns=${CAMPAIGN_COUNT}, entitlements=${ENTITLEMENT_COUNT})."

if [[ "$VERIFY_ONLY" -eq 1 ]]; then
  echo "Verify-only drill succeeded; live database was not modified."
  exit 0
fi

if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet reme-wheel; then
  echo "ERROR: reme-wheel.service is currently active. Stop it first: sudo systemctl stop reme-wheel" >&2
  exit 1
fi

# Reapply deletions performed since the backup while the service is stopped.
# In disaster recovery a separately preserved, up-to-date database may be supplied.
ERASURE_SOURCE_DB="${ERASURE_SOURCE_DB:-$DB_PATH}"
if [[ ! -s "$ERASURE_SOURCE_DB" ]]; then
  echo "ERROR: Provide the latest erasure source database via ERASURE_SOURCE_DB before restoring." >&2
  exit 1
fi
RELEASE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
node "$RELEASE_ROOT/scripts/restore-erasures.mjs" "$TMP_DIR/wheel.db" "$ERASURE_SOURCE_DB"

mkdir -p "$(dirname "$DB_PATH")"
DB_STAGE="$(mktemp "$(dirname "$DB_PATH")/.restore-wheel.XXXXXX")"
install -m 600 -o "$SERVICE_USER" -g "$SERVICE_GROUP" "$TMP_DIR/wheel.db" "$DB_STAGE"

mkdir -p "$(dirname "$UPLOADS_DIR")"
UPLOAD_STAGE="$(mktemp -d "$(dirname "$UPLOADS_DIR")/.restore-uploads.XXXXXX")"
UPLOAD_SNAPSHOT="$TMP_DIR/$(basename "$UPLOADS_DIR")"
install -d -m 750 -o "$SERVICE_USER" -g "$SERVICE_GROUP" "$UPLOAD_STAGE/new"
if [[ -d "$UPLOAD_SNAPSHOT" ]]; then
  cp -a -- "$UPLOAD_SNAPSHOT/." "$UPLOAD_STAGE/new/"
  chown -R "$SERVICE_USER:$SERVICE_GROUP" "$UPLOAD_STAGE/new"
fi

if [[ -e "$UPLOADS_DIR" ]]; then
  mv -T -- "$UPLOADS_DIR" "$UPLOAD_STAGE/old"
fi
if ! mv -T -- "$UPLOAD_STAGE/new" "$UPLOADS_DIR"; then
  if [[ -d "$UPLOAD_STAGE/old" ]]; then
    mv -T -- "$UPLOAD_STAGE/old" "$UPLOADS_DIR"
  fi
  exit 1
fi
mv -fT -- "$DB_STAGE" "$DB_PATH"
rm -f -- "${DB_PATH}-wal" "${DB_PATH}-shm"
rm -rf -- "$UPLOAD_STAGE/old"

echo "Restore complete: ${DB_PATH}"

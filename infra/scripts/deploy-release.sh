#!/usr/bin/env bash
set -euo pipefail

# Switch a prepared release and verify its health after restart.
#
# Deploy a newly built release directory (containing .output, drizzle, scripts, server, shared, infra, package.json, node_modules):
#   sudo ./infra/scripts/deploy-release.sh /opt/reme-wheel/releases/20261202T150000Z
#
# Roll back to a previous release directory:
#   sudo ./infra/scripts/deploy-release.sh --rollback /opt/reme-wheel/releases/20261120T120000Z

APP_ROOT="${APP_ROOT:-/opt/reme-wheel}"
CURRENT_LINK="${APP_ROOT}/current"
ENV_FILE="${ENV_FILE:-/etc/reme-wheel/reme-wheel.env}"
SERVICE_NAME="${SERVICE_NAME:-reme-wheel}"
SERVICE_USER="${SERVICE_USER:-remewheel}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/healthz}"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

DB_PATH="${DATABASE_PATH:-/var/lib/reme-wheel/wheel.db}"
export DATABASE_PATH="$DB_PATH"

rollback=false
if [[ "${1:-}" == "--rollback" ]]; then
  rollback=true
  shift
fi

if [[ $# -ne 1 || ! -f "$1/.output/server/index.mjs" ]]; then
  echo "Usage: $0 [--rollback] /opt/reme-wheel/releases/<timestamp>" >&2
  exit 1
fi
TARGET_RELEASE="$(realpath "$1")"
RELEASE_ROOT="$(realpath "$APP_ROOT/releases")"
if [[ "$TARGET_RELEASE" != "$RELEASE_ROOT/"* ]]; then
  echo "ERROR: Release must be inside $RELEASE_ROOT." >&2
  exit 1
fi

if [[ ! -s "$DB_PATH" ]]; then
  echo "ERROR: Existing database required. Use the provisioning procedure for first install." >&2
  exit 1
fi

# No old writer may commit after the pre-deploy snapshot or during migration.
systemctl stop "$SERVICE_NAME"
if [[ "$rollback" == false ]]; then
  BACKUP_DIR="${BACKUP_DIR:-/var/backups/reme-wheel}/pre-deploy" \
    runuser -u "$SERVICE_USER" -- bash "$TARGET_RELEASE/infra/scripts/backup.sh"
  (
    cd "$TARGET_RELEASE"
    runuser -u "$SERVICE_USER" -- node scripts/db-migrate.mjs
  )
fi

LINK_STAGE="$(mktemp -d "$APP_ROOT/.release-link.XXXXXX")"
trap 'rm -f -- "$LINK_STAGE/current"; rmdir -- "$LINK_STAGE"' EXIT
ln -s -- "$TARGET_RELEASE" "$LINK_STAGE/current"
mv -Tf -- "$LINK_STAGE/current" "$CURRENT_LINK"
systemctl restart "$SERVICE_NAME"

for _ in {1..15}; do
  if curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1; then
    echo "Release active & healthy: ${TARGET_RELEASE}"
    exit 0
  fi
  sleep 1
done

echo "ERROR: Health check failed at ${HEALTH_URL}. Check: journalctl -u ${SERVICE_NAME} -n 100" >&2
exit 1

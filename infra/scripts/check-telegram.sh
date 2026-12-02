#!/usr/bin/env bash
set -euo pipefail

# Verifies outbound HTTPS reachability to Telegram Bot API from the production RF host
# without printing TELEGRAM_BOT_TOKEN in process arguments or terminal output.

API_BASE="${TELEGRAM_API_BASE_URL:-https://api.telegram.org}"
API_BASE="${API_BASE%/}"

echo "1. Checking TLS reachability to ${API_BASE}..."
HTTP_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 8 "${API_BASE}")"
echo "   Base endpoint responded (HTTP ${HTTP_CODE})."

if [[ -n "${TELEGRAM_BOT_TOKEN:-}" ]]; then
  echo "2. Verifying TELEGRAM_BOT_TOKEN via getMe (token hidden via stdin config)..."
  BOT_OK="$(curl -fs --max-time 8 --config - <<EOF | grep -Ec '"ok"[[:space:]]*:[[:space:]]*true' || true
url = "${API_BASE}/bot${TELEGRAM_BOT_TOKEN}/getMe"
EOF
)"
  if [[ "$BOT_OK" -ge 1 ]]; then
    echo "   Telegram Bot API authentication OK."
  else
    echo "   ERROR: Telegram getMe returned non-OK response. Verify TELEGRAM_BOT_TOKEN." >&2
    exit 1
  fi
else
  echo "2. TELEGRAM_BOT_TOKEN not set in current shell; skipped bot token check."
fi

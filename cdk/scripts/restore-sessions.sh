#!/bin/bash
# Trigger session restore from S3 on startup
set -euo pipefail

PROXY_URL="${1:-http://localhost:8001}"
MAX_RETRIES=30
RETRY_INTERVAL=5

echo "Waiting for session-proxy to be ready..."
for i in $(seq 1 "${MAX_RETRIES}"); do
  if curl -sf "${PROXY_URL}/health" > /dev/null 2>&1; then
    echo "session-proxy is ready (attempt ${i})"
    break
  fi
  if [[ "${i}" -eq "${MAX_RETRIES}" ]]; then
    echo "ERROR: session-proxy did not become ready in time" >&2
    exit 1
  fi
  sleep "${RETRY_INTERVAL}"
done

echo "Restoring sessions from S3..."
RESPONSE=$(curl -sf -X POST "${PROXY_URL}/sessions/restore" \
  -H "Content-Type: application/json" \
  -w "\n%{http_code}")

HTTP_CODE=$(echo "${RESPONSE}" | tail -1)
BODY=$(echo "${RESPONSE}" | head -1)

if [[ "${HTTP_CODE}" == "200" ]]; then
  echo "Session restore successful: ${BODY}"
else
  echo "WARNING: Session restore returned HTTP ${HTTP_CODE}: ${BODY}" >&2
fi

#!/usr/bin/env bash
# 팀 대시보드 정적 사본을 빌드해 ../site$BASE_PATH 에 넣는다.
#   scripts/build.sh                 → /airport
#   BASE_PATH=/assac scripts/build.sh → /assac
#   SNAPSHOT=1 scripts/build.sh      → 팀 주소에서 사본을 새로 받은 뒤 빌드
set -euo pipefail
cd "$(dirname "$0")/.."
export BASE_PATH="${BASE_PATH:-/airport}"
[ "${SNAPSHOT:-0}" = 1 ] && node scripts/snapshot.mjs
npm ci
npx next build
DEST="../site${BASE_PATH}"
[ -d "$DEST" ] && mv "$DEST" "$(mktemp -d)/old"
cp -R out "$DEST"
echo "→ $DEST"

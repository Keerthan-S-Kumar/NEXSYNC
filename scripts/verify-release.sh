#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
for f in *.command scripts/*.sh; do bash -n "$f"; done
for f in server.mjs public/*.mjs desktop/*.mjs tests/*.mjs scripts/*.mjs extension/*.mjs; do node --check "$f"; done
node --test tests/*.test.mjs
node scripts/review.mjs
if command -v java >/dev/null; then bash scripts/verify-java.sh; fi

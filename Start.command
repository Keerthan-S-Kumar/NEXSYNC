#!/bin/bash
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])<20?1:0)'; then
  echo "Please install Node.js 22 or 24 LTS from https://nodejs.org and reopen Start.command."
  read -r -p "Press Return to close."
  exit 1
fi
exec node server.mjs --open

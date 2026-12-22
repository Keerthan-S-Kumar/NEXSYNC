#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ "$(uname -s)" != Darwin ]]; then echo "Build on macOS 13 or newer."; exit 1; fi
node -e 'if(Number(process.versions.node.split(".")[0])<20)throw Error("Install Node 22 or 24 first")'
node --test tests/*.test.mjs
mkdir -p build
work="$(mktemp -d "$PWD/build/local.XXXXXXXX")"
app="$work/NEXSYNC.app"
resources="$app/Contents/Resources"
mkdir -p "$resources/desktop" "$app/Contents/MacOS"
cp desktop/Info.plist "$app/Contents/"
cp -R public vendor licenses tests server.mjs START-HERE.txt desktop/NEXSYNC.icns "$resources/"
cp desktop/*.mjs "$resources/desktop/"
cp -L "$(command -v node)" "$app/Contents/MacOS/node"
xcrun clang -mmacosx-version-min=13.0 -O2 -fno-objc-arc -framework Cocoa desktop/portable/Launcher.m -o "$app/Contents/MacOS/NEXSYNC"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict "$app"
echo "Built for this Mac at $app"
if [[ "${CI:-}" != true ]]; then open -R "$app"; fi

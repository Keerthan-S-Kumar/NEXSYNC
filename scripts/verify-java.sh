#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
d="$(mktemp -d)"
src="android/app/src/main/java/studio/nexa/companion"
java com.sun.tools.javac.Main -d "$d" "$src/Signal.java" tests/JavaCheck.java
java -cp "$d" JavaCheck "$src"/*.java

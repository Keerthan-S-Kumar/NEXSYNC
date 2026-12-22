#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/android"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -x ./gradlew ]]; then runner=./gradlew
elif [[ -n "${GRADLE_HOME:-}" && -x "$GRADLE_HOME/bin/gradle" ]]; then runner="$GRADLE_HOME/bin/gradle"
elif command -v gradle >/dev/null; then runner=gradle
else
  echo "Open the android folder in Android Studio or supply Gradle 8.11.1 and JDK 17."
  exit 1
fi
"$runner" --no-daemon :app:assembleDebug :app:lintDebug
echo "APK: $PWD/app/build/outputs/apk/debug/app-debug.apk"

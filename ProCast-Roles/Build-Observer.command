#!/bin/zsh
set -eu
cd "${0:A:h}/android"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
if [[ ! -f "$ANDROID_HOME/platforms/android-35/android.jar" ]]; then
  echo "Android SDK 35 missing. Install platform 35 and build tools in Android Studio SDK Manager."
  exit 1
fi
if [[ ! -x "${JAVA_HOME:-}/bin/java" && -d "/Applications/Android Studio.app/Contents/jbr/Contents/Home" ]]; then
  export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
fi
cached=("$HOME"/.gradle/wrapper/dists/gradle-8.*/*/gradle-8.*/bin/gradle(Nn))
if (( ${#cached} )); then
  runner="$cached[-1]"
elif command -v gradle >/dev/null; then
  runner=gradle
else
  echo "Install Gradle 8.9–8.14 and JDK 17, or open the android folder in Android Studio."
  exit 1
fi
"$runner" --no-daemon :app:assembleDebug
echo "Built $PWD/app/build/outputs/apk/debug/app-debug.apk"

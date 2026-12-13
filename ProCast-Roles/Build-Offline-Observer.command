#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
if [[ ! -x "${JAVA_HOME:-}/bin/javac" ]]; then
  if [[ -x "/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/javac" ]]; then
    export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
  else
    export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
  fi
fi
export PATH="$JAVA_HOME/bin:$PATH"
d8jar="$ANDROID_HOME/cmdline-tools/latest/lib/r8.jar"
if [[ ! -r "$d8jar" ]]; then
  echo "Set ANDROID_HOME to an SDK with Android command-line tools (latest) and D8."
  exit 1
fi
umask 077
export PROCAST_SIGN_DIR="${PROCAST_SIGN_DIR:-${PWD:h}/ProCast-Signing-Private}"
[[ -f "$PROCAST_SIGN_DIR/observer.p12" ]] || { echo "Set PROCAST_SIGN_DIR to your signing folder. Only use Setup-Signing.command for a new app identity."; exit 1; }
[[ ! -e ProCast-Observer-V5.6.apk ]] || { echo "Move the previous APK before rebuilding.";exit 1; }
private=android/.v5-build
mkdir -p "$private"
b="$(mktemp -d "$private"/compile-XXXXXX)"
trap 'rm -rf "$b"' EXIT
mkdir -p "$b"/{api,stubs,classes}
python3 android/offline/api.py "$b/api"
javac --release 8 -Xlint:-options -d "$b/stubs" "$b"/api/**/*.java
jar cf "$b/api.jar" -C "$b/stubs" .
javac --release 8 -Xlint:-options -cp "$b/api.jar" -d "$b/classes" android/app/src/main/java/**/*.java
javac --release 8 -Xlint:-options -cp "$b/classes:$b/api.jar" -d "$b/tests" android/offline/InviteTest.java
java -cp "$b/classes:$b/tests:$b/api.jar" net.procast.studio.InviteTest
jar cf "$b/app.jar" -C "$b/classes" .
java -cp "$d8jar" com.android.tools.r8.D8 --min-api 34 --lib "$JAVA_HOME" --classpath "$b/api.jar" --output "$b" "$b/app.jar"
cp "$b/classes.dex" "$private/classes.dex"
python3 android/offline/package.py "$private" android/app/src/main/AndroidManifest.xml "$b/test.apk"
node android/offline/verify.mjs "$b/test.apk" "$PROCAST_SIGN_DIR/observer.cer"
if [[ -r "$ANDROID_HOME/cmdline-tools/latest/lib/apkanalyzer-classpath.jar" ]]; then
  java -cp "$ANDROID_HOME/cmdline-tools/latest/lib/apkanalyzer-classpath.jar" android/offline/ReadManifest.java "$b/test.apk" > "$b/manifest.xml"
  grep -q "net.procast.studio.Capture" "$b/manifest.xml"
fi
mv "$b/test.apk" ProCast-Observer-V5.6.apk
echo "Key-signed offline candidate created. Use Build-Observer.command with SDK 35 for the standard build."

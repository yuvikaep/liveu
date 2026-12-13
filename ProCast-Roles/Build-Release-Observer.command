#!/bin/zsh
set -eu
cd "${0:A:h}/android"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
if [[ ! -f "$ANDROID_HOME/platforms/android-35/android.jar" ]]; then
  echo "Install Android SDK 35 and build tools 35.0.0 in Android Studio.";exit 1
fi
if [[ ! -x "${JAVA_HOME:-}/bin/java" && -d "/Applications/Android Studio.app/Contents/jbr/Contents/Home" ]]; then
  export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
fi
tools="$ANDROID_HOME/build-tools/35.0.0"
[[ -x "$tools/apksigner" && -x "$tools/zipalign" ]] || { echo "Install Android build tools 35.0.0";exit 1; }
cached=("$HOME"/.gradle/wrapper/dists/gradle-8.*/*/gradle-8.*/bin/gradle(Nn))
if (( ${#cached} )); then runner="$cached[-1]"; else runner=gradle; fi
dir="${PROCAST_SIGN_DIR:-${PWD:h:h}/ProCast-Signing-Private}"
keystore="$dir/observer.p12"
if [[ ! -f "$keystore" ]];then read -r "keystore?Absolute path to your Android release keystore: ";fi
[[ -f "$keystore" ]] || exit 1
aliasname="observer"
[[ -n "$aliasname" ]] || exit 1
umask 077
"$runner" --no-daemon :app:assembleRelease
dest=../ProCast-Observer-V5.6-release.apk
[[ ! -e "$dest" ]] || { echo "Archive the previous release first.";exit 1; }
tmp="$(mktemp -d ./release-XXXXXXXX)"
trap 'rm -rf "$tmp"' EXIT
"$tools/zipalign" -f 4 app/build/outputs/apk/release/app-release-unsigned.apk "$tmp/aligned.apk"
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias "$aliasname" --out "$tmp/release.apk" "$tmp/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$tmp/release.apk"
mv "$tmp/release.apk" "$dest"
shasum -a 256 "$dest"

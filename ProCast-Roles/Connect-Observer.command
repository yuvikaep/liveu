#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}/platform-tools:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v adb >/dev/null; then
  echo "Install Android SDK Platform Tools and connect one authorized phone over USB."
  exit 1
fi
port=3181
case "${1:-}" in
  --youtube-test) port=3182 ;;
  --live) port=3183 ;;
  --disconnect) exec adb -d reverse --remove tcp:3181 ;;
  "") ;;
  *) echo "Use --youtube-test for port 3182, --disconnect to remove forwarding, or no argument for rehearsal.";exit 1 ;;
esac
adb -d get-state
adb -d reverse tcp:3181 tcp:$port
echo "USB linked to localhost:$port. Open ProCast Observer. Use the room code under + Sources."
echo "Disconnect after testing with zsh Connect-Observer.command --disconnect"

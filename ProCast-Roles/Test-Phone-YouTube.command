#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools:$PATH"
for bin in node ffmpeg ffprobe; do
  if ! command -v "$bin" >/dev/null; then echo "Missing $bin. See README.md."; exit 1; fi
done
echo '08248549365290f4f5956132a9bfbb0f796fb878a796a263ebe7096686efedab  ProCast-Observer-V5.6.apk' | shasum -a 256 -c -
node android/offline/verify.mjs ProCast-Observer-V5.6.apk
echo "Private test · Nothing is sent until you confirm the output in the switcher."
echo "Use a Private event. Check the channel, visibility and auto-start in YouTube Studio."
echo "Select Camera + Gameplay, enable game audio, approve a single game and inspect the feed."
echo "On Mac: Approve → Preview → Confirm video → check Game sound detected → Take."
if command -v adb >/dev/null && adb -d get-state 2>/dev/null | grep -q '^device$'; then
  sdk="$(adb -d shell getprop ro.build.version.sdk | tr -d '\r')"
  if [[ "$sdk" == <-> && "$sdk" -ge 34 ]]; then
    read -r "consent?Install/update Observer V5.6 and forward USB for this test? [y/N] "
    if [[ "$consent" == [yY] ]]; then
      if ! adb -d install -r ProCast-Observer-V5.6.apk; then
        echo "V5.6 has a new signing identity. If Android reports a signature conflict, back up local app data first. Removing the old test app erases its data. No uninstall attempted."
        exit 1
      fi
      zsh Connect-Observer.command --youtube-test
      trap 'adb -d reverse --remove tcp:3181 >/dev/null 2>&1 || true' EXIT
      echo "Enable USB in Observer. The room code is under + Sources."
    fi
  else echo "Observer needs Android 14 or higher."; fi
else
  echo "No authorized USB phone found. Use + Sources → Wi-Fi on the same network or a configured internet invite. USB needs Android SDK Platform Tools."
fi
zsh Start-YouTube.command

#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
for bin in node ffmpeg ffprobe; do
  command -v "$bin" >/dev/null || { echo "Missing $bin. See README.md"; exit 1; }
done
if [[ ! -x ./youtube-output || youtube-output.c -nt ./youtube-output ]]; then zsh build-output.sh; fi
echo "PRIVATE PREVIEW  •  No YouTube signal until you select and confirm a Private event."
echo "On the Mac connect the unlocked iPhone with USB, open QuickTime Player → File → New Movie Recording."
echo "Choose the iPhone screen from the menu by Record. Recording is unnecessary. Keep private material and alerts off screen."
echo "In Chrome preview the QuickTime window only. Request to join, approve in Sources, Preview → Confirm video → Take."
echo "Check audio before sending. Stop the test and end the YouTube event separately."
exec caffeinate -i node local-test.js --iphone --youtube-test

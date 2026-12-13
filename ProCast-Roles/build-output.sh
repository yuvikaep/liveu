#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
lib=/opt/homebrew/opt/ffmpeg
if [[ ! -d "$lib/include/libavformat" ]]; then lib="$(brew --prefix ffmpeg)"; fi
clang -O2 -Wall -Wextra -I"$lib/include" -L"$lib/lib" youtube-output.c -lavformat -lavutil -o youtube-output.new
mv youtube-output.new youtube-output

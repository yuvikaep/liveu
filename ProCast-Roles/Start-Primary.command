#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -x ./youtube-output || youtube-output.c -nt ./youtube-output ]]; then zsh build-output.sh; fi
exec node local-test.js --live --primary

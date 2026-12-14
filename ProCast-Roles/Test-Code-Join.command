#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
echo 'Code-only joining test. Local service only; no YouTube signal is sent.'
exec caffeinate -i node local-test.js --youtube-test --code-test

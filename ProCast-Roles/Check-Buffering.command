#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "Local media and simulated packet delay checks. No YouTube connection or viewer measurement."
node continuity-media-test.js
node endurance-test.js
echo "Checks passed here. Run Start-Field-Test.command for actual publisher and compositor measurements."

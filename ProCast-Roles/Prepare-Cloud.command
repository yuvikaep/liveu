#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "Generate private deployment folders on this Mac. No server will be contacted."
read -r "joinhost?Public join domain: "
read -r "primaryhost?Primary relay domain: "
read -r "backuphost?Backup relay domain: "
node cloud/configure.js "$joinhost" "$primaryhost" "$backuphost"
if command -v docker >/dev/null && docker compose version >/dev/null 2>&1; then
  for folder in primary/cloud backup/cloud edge; do
    (cd "deploy-private/$folder" && docker compose config --quiet)
    echo "$folder · Compose config checked"
  done
fi
echo "Keep cloud.local.json and deploy-private private. See CLOUD.md for transfer and failover testing."

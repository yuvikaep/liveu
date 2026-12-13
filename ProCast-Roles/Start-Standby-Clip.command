#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -x ./youtube-output || youtube-output.c -nt ./youtube-output ]]; then zsh build-output.sh; fi
echo 'Backup ingest only. Use with Start-Primary, never with automatic or dual sending.'
echo 'Sends a looping holding screen with silence. This may go live immediately.'
echo 'Check the event and visibility. Stopping the studio will NOT stop this sender.'
read -r "profile?Match primary profile (full/balanced/limited): "
case "$profile" in full|balanced|limited) ;; *) exit 1;; esac
read -r "confirm?Type SEND BACKUP to transmit. Stop separately with Ctrl+C: "
[[ "$confirm" = 'SEND BACKUP' ]] || exit 0
read -rs "streamsecret?YouTube event stream key (hidden): "
echo
printf '%s\n' "$streamsecret" | caffeinate -i node standby/encoder.js --send-backup "$profile"

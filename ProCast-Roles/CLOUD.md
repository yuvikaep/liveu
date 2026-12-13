# ProCast Studio V5.7 cloud setup with Observer V5.6

This deployment uses two independent media relay hosts and a public HTTPS entry point. The Mac runs the mixer, operator tabs, recording and YouTube encoder. A single entry point or Mac outage still interrupts service. For higher availability, replace the entry point with an existing redundant HTTPS load balancer that supports WebSockets, preserves Origin, and prefers the first healthy relay. The relays handle the guest feeds and can read the video. Use servers you trust.

## Prepare the hosts

1. Use two Linux hosts for media and a separate entry host, each with Docker Engine, Docker Compose and a distinct DNS name. Point each name at its host. Allow TCP 80 and 443 for Caddy certificates and HTTPS. Keep port 8080 and all Mac operator ports private. Disable request header logging on any extra proxies.
2. On the Mac run **Prepare-Cloud.command** once with your actual domain names. It creates private deployment folders and checks the Compose configuration if Docker Compose is available. For a command-line setup instead, run the following command inside the studio folder, substituting the domain names in public, primary, backup order.

```sh
node cloud/configure.js join.example.org primary.example.org backup.example.org
```

3. Keep cloud.local.json on the Mac. Transfer each generated folder privately to its intended host, including hidden configuration files. The generated node folders contain a shared random credential. Never publish them. Example commands use SSH aliases already configured on your Mac.

```sh
scp -r deploy-private/primary primary-host:procast-primary
scp -r deploy-private/backup backup-host:procast-backup
scp -r deploy-private/edge entry-host:procast-edge
ssh primary-host 'cd procast-primary/cloud && docker compose up -d --build'
ssh backup-host 'cd procast-backup/cloud && docker compose up -d --build'
ssh entry-host 'cd procast-edge && docker compose up -d'
```

Use fresh destination directories on first deployment. On each host, check `docker compose ps` in the same directory. Validate the gateway config using `docker compose exec edge caddy validate --config /etc/caddy/Caddyfile` on the entry host. The two relay hosts use the service name proxy in the same command.

## Rehearse failover before an event

1. Start a single Mac session. In Sources enable the web link and internet link. Both relays should show connected. Each /ready returns HTTP 503 without the studio and 200 when connected. Allow a few seconds for health checks.
2. Choose Test internet link. It checks the public page, APK hash and two WebSocket upgrades from the Mac. Open the copied invite on a phone using mobile data and confirm Android connection, approval, camera, game sound and playback.
3. Off air, stop the primary relay with `docker compose stop relay` on its host. Confirm cover on loss. The entry proxy selects the reachable backup. Clients retry the same invite. Reapprove, preview, confirm and take the feed after it rejoins. Expect a gap. Restart the primary with `docker compose start relay`. Verify both healthy. Keep the backup running until all guests finish.
4. Revoke with Turn off web. Confirm the invite no longer works. To stop service use `docker compose down` per host. Keep TLS volumes. Rotate secrets with a fresh deployment if a credential is exposed.

## Capacity and scope

The relay uses a shared WSS connection per host to the Mac. It sheds delayed frames under congestion. Plan for 48 standby screens at up to 0.4 Mbps and two selected screens at up to 4.5 Mbps each, plus camera insets, audio, protocol overhead and extra headroom. JPEG cameras vary widely. Size each relay for the entire workload. Reserve separate outbound capacity for YouTube. Dual sending uses twice the chosen output bitrate plus audio and overhead. See README.md for planning estimates. Rehearse with the actual devices and networks for the full event duration. No zero-buffer guarantee is possible.

The included verification log covers offline checks. The deployment generator and all three Compose configurations were checked locally. Docker services, certificates, public routing, private YouTube playback and physical Android capture still need live validation.

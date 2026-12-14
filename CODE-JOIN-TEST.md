# iPhone code joining and streaming

The iOS app now resolves a six-digit studio code through the connection service configured at build time. The player enters their name and code, taps Join studio, then starts ProCast Broadcast using the iOS broadcast picker. The director approves the request, checks Preview, and confirms the video before taking it to Program.

The player does not paste an IP address or invite. A public connection service must still be deployed before cellular or unrelated networks can reach the studio. One relay instance currently serves one studio; this is not a global multi-studio directory.

## Local test

Run `ProCast-Roles/Test-Code-Join.command`. It starts the isolated studio at `http://127.0.0.1:3184`, prints the operator URL and the pinned HTTPS connection endpoint, and blocks YouTube output. Keep the process running throughout the phone test.

Configure both iOS targets with the endpoint printed by the launcher and SHA-256 fingerprint from the local TLS identity:

```sh
python3 ProCast-iOS/configure-server.py --url 'https://LOCAL_ADDRESS:3284/api/join' --pin 'SHA256_CERTIFICATE_FINGERPRINT'
```

Build the ProCastObserver scheme for the connected iPhone in Xcode and Run. App signing and the iOS broadcast permission remain necessary. Local testing requires the phone to reach the Mac's local network address. This is not a cellular-network deployment test.

For a deployed service, configure its real public HTTPS origin instead (no pin for a publicly trusted certificate):

```sh
python3 ProCast-iOS/configure-server.py --url 'https://YOUR_DEPLOYED_DOMAIN/api/join'
```

The cloud bridge registers the studio code over its authenticated connection. The lookup returns only the publisher invite; operator access and guest approval are separate. Both primary and backup must use the same public entry origin. See ProCast-Roles/CLOUD.md for deployment prerequisites.

## Stream recovery

The iPhone sender now uses VideoToolbox H.264 with bounded frame queues, reduced resolution and bitrate during congestion, periodic keyframes, and a fresh code lookup on reconnect. Temporary approval delays and relay retry close codes retry without deliberately ending ReplayKit. Director removal, invalid credentials, certificate failures, or the user stopping sharing still end the session. Reconnected video needs review again before it can return to Program.

This reduces network load and stale queues; it cannot promise uninterrupted video through an internet outage or an iOS interruption.

## Verification on December 14, 2026

- Complete `npm test` suite passed, including code lookup, permissions, media routing, approval gates, simulated jitter, and relay failover.
- Simulation: 50 WebSocket clients and 1,500 H.264 packets; primary loss recovered 25 native senders and admitted 25 web senders again.
- iOS build succeeded and updated app installed and launched on the connected iPhone.
- Real iPhone joined with the six-digit code and H.264 video decoded in the local Studio. Initial static-app telemetry showed approximately 20 fps, 400 kbps, and zero late/skipped packets or resyncs during that observed interval.
- Real BGMI landscape was visually upright; the browser decoded gameplay and a Take action switched it into Program. Game audio packets and non-silent sound were detected by the receiver.
- Game loading produced intermittent frame gaps and triggered cover/review; the cause of those gaps is not yet isolated. Do not treat this as an uninterrupted-stream guarantee.
- One-minute gameplay sample: 30 telemetry samples at 20–25 fps, no stale/invisible samples, no additional late/skipped packets or resyncs; game sound detected in 29 samples. This measures receiver telemetry, not perceived end-to-end latency.
- Long-duration gameplay, listening verification of audio, physical network outage recovery, and public cellular testing remain to be verified. No YouTube output was sent.

## Low-bandwidth update

The current iPhone build targets 360p15 at 380 kbps video, reducing to 270p12 at 220 kbps during congestion. Game audio uses 16 kHz mono PCM (256 kbps) over the phone uplink; the receiver expands it to the existing 48 kHz mixer format. This trades picture detail and audio fidelity for lower upload demand. Install the matching receiver before this app update.

The decoder now closes failed instances, requests bounded keyframes and rejects callbacks from replaced decoders. Unit recovery tests pass. An 8-second synthetic 1 Mbps paced-link test delivered 120 H.264 frames and 400 audio packets at approximately 706 kbps including modeled packet overhead, maximum simulated link queue 100 ms, and no playout resets. This is not yet a real iPhone cellular 1 Mbps test.

## Capture cadence correction

A 30-second real input measurement on the previous low-data build received 399 frames (13–14 fps), with a maximum 92 ms gap and no gaps above 250 ms. This interval did not reproduce a long freeze, but demonstrated low frame cadence. The updated build targets 30 fps at the same 380 kbps video budget (20 fps at the reduced profile), and uses fixed deadlines instead of rounding each interval upward. This may reduce detail at the same bitrate. Synthetic 1 Mbps test: 240 frames and 400 audio packets in 8 seconds, modeled 725 kbps including overhead, maximum queue 72 ms, zero playout resets. Real updated-build verification remains pending.

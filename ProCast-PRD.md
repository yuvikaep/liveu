# ProCast Esports Studio
## Product requirements and release gates • v2.0

**First event** — Galaxy of Gamers Supernova, 16 squads of four, up to 50 authorized observers, one 16:9 YouTube program. The tournament name and starter rosters are editable examples.

**Decision** — qualify a two-phone private rehearsal before scaling. A stable broadcast must continue through a director browser crash and a lost phone. Viewer buffering depends on the viewer network and platform. Measure program continuity, input recovery and destination health separately.

### 1. What ships in this preview

| Area | Implemented in source | Required before tournament use |
|---|---|---|
| Studio | Five pages of ten, Preview and Program, cut, fade, stinger, split, PiP, slate, WebM recording | Hardware rehearsal, independent secondary-source lock, ready tally and frame-age alarms |
| Android | Kotlin foreground service, consent picker, BGMI playback filter, H.264 encoder, preview promotion and reconnect | Compile and sign, validate selected app, audio compatibility, rotation, thermal and reconnect tests |
| Media | Node WebSocket relay, selective subscriptions, browser WebCodecs and canvas, server Chrome recorder and FFmpeg output | Instrument real devices, validate 50 publishers, qualify SFU migration and redundant output |
| Stats | 64 editable players, reversible alive status, separate kill credit, placement calculation, match archive, overall, MVP, kill graphic, banner, zone timer, CSV | Immutable corrections, tournament-specific tie rules, team logo library, dispute workflow |
| Audio | Program game channel, director mic, playlist, automatic ducking, synthesized pads, commercial override | Headphone monitoring, calibrated meters, remote caster return, sync test, cleared cue library |
| Sponsors | Corner image, L-band, text rotation, MP4, requested-duration CSV | Scheduled asset rotation independent of operator, rendered-frame audit, downstream verification, signed PDF |
| Access | Director, stats and media tokens, room-code publisher, private compositor | Named sessions, per-slot admission, revocation, audit, role-filtered views and recovery |

The standalone HTML uses four illustrative stills repeated across 50 rehearsal slots and can accept local silent video. The companion and server are engineering source. No device, channel or production capacity is certified.

### 2. Match-day workflow

1. The director sets the event, confirms the roster and rules, assigns unique observer names, checks the approved sponsor manifest and selects a delay. Configure the destination on the server. Rehearse into a local file first.
2. Observers enter six digits and a name. Before production, require director approval for a new device and issue a short-lived, publish-only credential scoped to one match and one slot. A reconnect must preserve identity. A new device cannot silently replace a connected one.
3. Observers explicitly choose BGMI in the Android picker. Until app-only scope is verified, keep sources quarantined. If the device cannot enforce the policy, exclude it from the live pool. Capture only playback permitted by the game. If unavailable show “Game audio unavailable” and continue video with silence. Never substitute a microphone.
4. The director selects Preview. Promote that observer while keeping Program high. Display the first decoded high-quality frame time, audio state, stale status and a ready indicator. Take on Space or double-click. A cold cut may use the already-decoded low layer while the high layer arrives. Do not wait on a missing keyframe with a black canvas.
5. The stats operator marks the eliminated player and credits the killer separately. Environmental eliminations award no kill. The media operator controls cleared music and ads. Each sees an acknowledgement or a reason for rejection.
6. At match end review placements, display match standings and MVP, export and archive. Show overall standings after archive without double counting. Hold the closing slate for at least the configured delay, confirm downstream receipt, then stop and reconcile sponsor delivery.

### 3. Media architecture

**Pilot implementation.** Android sends Annex B AVC with codec headers on keyframes and 48 kHz mono PCM for promoted sources. The relay forwards only the visible ten plus Preview and Program, with game audio from Program only. The dedicated headless Chrome subscribes to the selected pair independently of the director. It mixes Web Audio and a 1920 × 1080 canvas. MediaRecorder sends WebM chunks to a bounded delay queue. FFmpeg encodes H.264 at a 7 Mbps target with a two-second GOP and AAC at 160 kbps. Without a key, the sink is a local FLV. Output statistics describe the encoder, not audience playback. The pilot uses a single Node process and a local match snapshot.

**Production design.** Move phone transport to a private LiveKit SFU with adaptive subscription, TURN and congestion control after a two-device bake-off. Keep MediaMTX optional for SRT or RTMP contribution. Use an isolated GPU worker for composition with NVENC, a warm standby and a single fenced publisher. Avoid repeated lossy transcodes where possible. Store ordered match events and asset manifests in PostgreSQL, use Redis for ephemeral presence and fan-out, and retain a replayable snapshot. Keep the control API independent from the media adapter. The browser framework is replaceable.

**Capacity assumptions.** Standby requests 640 × 360, 15 fps, 400 kbps. Preview and Program request 1920 × 1080, 60 fps, 4.5 Mbps each. With 48 standby and two promoted sources the video payload is 28.2 Mbps. Two mono 16-bit PCM streams add 1.536 Mbps. Budget at least 38.7 Mbps inbound with 30% headroom before retransmission spikes. A remote director could receive 13 Mbps of video for ten low feeds and two separate high feeds, plus audio. Measure each additional operator separately. These are estimates, not throughput tests.

The 180-second delay at a nominal 9 Mbps intermediate bitrate needs roughly 203 MB of video payload plus audio, overhead and bursts. Pilot queue cap is 320 MiB. In production use a timestamped ring buffer, reserve disk space and handle pressure without reducing the selected anti-sniping delay. Block changes to active delay and prevent early release after failover.

### 4. Acceptance criteria

All thresholds below are proposed go-live gates. Use synchronized clocks and report p50, p95, p99 and maximum for each device class. Count a stale source as failed even if the encoder repeats its last frame.

| Trial | Pass condition |
|---|---|
| 50-phone soak | 50 physical publishers, 3 operators and 1 output worker for 120 minutes. No worker restart, unbounded memory growth or unintended publisher. Record temperature, battery, codec, frame age and bandwidth per phone. |
| Switching | 200 cuts. For warmed feeds p95 command to first new program frame ≤300 ms. Separately report promotion to decoded 1080p. Target p95 ≤2 s on qualified devices. |
| Output | 1920 × 1080 at 60 fps target, 6–8 Mbps video, AAC 48 kHz. Fewer than 0.5% dropped output frames, no unintended black interval over 250 ms, audio skew within ±100 ms. Measure actual unique source frames too. |
| Control | p95 accepted command to operator render ≤100 ms on venue LAN. Test 50 ms as stretch goal. Duplicate command IDs cannot award multiple kills. |
| Feed loss | Disconnect Program, then freeze packets without disconnecting. Within 2 s display a branded slate or approved backup and suppress stale audio. Resume after a fresh decoded frame. |
| Director loss | Close the director for 60 s. Server output, scheduled ads and match state persist. Mic loss must be indicated. Reconnect and restore state within 5 s of authentication. |
| Network disruption | Test constrained uplinks, 3% loss, 150 ms RTT and a 10 s outage. No forced switch to another observer identity. Rejoin within 10 s of restored connectivity or alert. |
| Privacy | Test app switching, lock, incoming calls, notifications, consent revocation, blocked playback and wrong app selection. No unrelated video, audio or microphone content enters Program. |
| Delay | Test 0, 30 and 180 s with timestamp slates. No frame exits the server before the requested delay. Measure platform-added latency separately and test safe tail drain. |
| Authorization | Attempt every action from each role, expired tokens, duplicate slots and a second publishing worker. Deny unauthorized writes before changing state. |
| Destination | Run an unlisted rehearsal with explicit owner approval. Compare server recording to actual viewer playback and platform health. Verify destination recovery and emergency stop. |

### 5. Scoring and overlays

Use stable tournament, match, team, player and observer IDs. Preserve a rules version per match. Default placement points from first through eighth are 10, 6, 5, 4, 3, 2, 1, 1. Ninth through sixteenth receive zero. One credited elimination adds one point. Placement is assigned on the fourth elimination. The last surviving team gets first. Reversing a squad elimination must restore consistent rankings.

Match points = placement points + credited kills × kill value. Overall sums archived matches and the active match once. The preview breaks ties by points, then kills, then roster slot. MVP uses highest kills with roster order for ties. Obtain organizer approval of tie rules before publication. Rehearse 16 squads, simultaneous eliminations, restoration of an eliminated squad, a zero-kill winner and a post-match correction.

The production event record needs an event ID, actor, match, sequence, timestamp, previous version, affected IDs and correction reason. Apply changes atomically, reject stale edits and let operators undo with compensating events. Reserve graphic-safe margins and define priority as emergency slate, commercial, results, dual view, sponsor and lower third. Avoid covering critical game HUD regions.

### 6. Audio and sponsorship

Only primary Program contributes game audio in every layout. Caster and game activity reduce music to 20% of its current gain. Proposed attack is 100 ms and recovery 800 ms. Commercial mode suppresses game, mic and music. Restore previous mute and fader states at end or cancellation. Test muted inputs, overlapping cues, missing files, ad interruption and clipped peaks.

For each creative keep sponsor, asset hash, rights window, scheduled duration, format, render timestamps, visible frames, output session, interruption reason and destination confirmation. Count exposure only where eligible frames actually reach the defined measurement point. Report requested, rendered and confirmed seconds separately. Export CSV and PDF grouped by sponsor and creative. Never invoice from button-click timestamps alone.

### 7. Rollout and decision owners

| Gate | Owner | Evidence |
|---|---|---|
| Private bench | Engineering | Build Android, pass smoke test, two physical phones, confirm audio and screen privacy |
| Venue trial | Broadcast lead | Ten phones, loss drills, switch timing, local recording review and caster sync |
| Capacity | Infrastructure lead | 50-phone soak, operator concurrency, GPU headroom, failover and queue sizing |
| Release | Event director | Approved scoring rules, cleared assets, sponsor reconciliation, unlisted rehearsal and rollback drill |

If any privacy, continuity or delay gate fails, keep the product in rehearsal. Use the event’s proven production workflow until the failure is corrected and retested.

# ProCast Studio v3 • Launch review

**13 December 2026  |  Mac localhost build  |  16 teams, 64 players, 10 sponsor slots, two operator roles**

**Decision**  Proceed with an offline rehearsal. Hold public broadcast and paid tournament delivery. A controlled private YouTube rehearsal is the next integration test after the on-air privacy fixes. No stream was sent during this review.

The first release can use one laptop and approved local clips. That release needs its own working fallback. Qualify Android and 50 simultaneous phones separately before selling a multi-observer service.

## Evidence from this review

| Check | Result | What it establishes |
|---|---|---|
| npm run verify | Passed | Role checks, simulated feed routing, roster and sponsor storage, scoring changes, two 100-frame fixtures and synthetic WebM through a one-second queue to FFmpeg and FLV. The file probe identified H.264 1080p60 and AAC 48 kHz. |
| Browser integration | Blocked here | The smoke server could not bind 127.0.0.1 port 3187. A real Chrome recording test on the launch Mac remains open. |
| Android build | Blocked here | Android SDK 35 was missing. ADB was unavailable. No APK or device audio, thermal or privacy result. |
| Event content | Incomplete | The local rehearsal snapshot had 16 team slots, zero team logos, zero saved sponsor presets and zero uploaded sponsor creatives. No separate live-match snapshot existed. This says nothing about assets held elsewhere. |
| External delivery | Unverified | No YouTube connection, physical observer load or audience-side playback was tested. The three-minute test mode disables the caster mic. |

## Stop-ship findings for the first broadcast

Each item has a release test. Record the build, date, operator and evidence for each pass.

- [ ] **P0 • Keep preview private.** In simulated UI tests, selecting Preview 3 changed Program from feeds 1 + 2 to 1 + 3 in both Split and PiP with no Take. Keep a separate committed second feed. Require an explicit on-air change. Verify every preview, keyboard and reconnect path while recording Program. Until fixed, rehearse in Single only.
- [ ] **P0 • Give emergency cover priority.** With a sponsor active, the server rejected the holding slate until the ad was hidden. Add a single action that immediately replaces picture and unwanted audio, cancels rotation and prevents a queued ad from reappearing. Test during a corner placement, commercial, transition and frozen feed. Define a separate emergency stop for content already in the delay queue.
- [ ] **P0 • Keep output independent of operator access.** In an isolated session with the browser launch stubbed, closing the sending switcher stopped the output session. Code also closes locally published inputs owned by the tab. Make the full-event encoder independent, keep the short-test timeout, and ensure a backup source or slate survives. Disconnect the director for 60 seconds and recover control within five seconds of reauthentication. Preserve a separate explicit stop.
- [ ] **P0 • Verify playable video.** An in-memory test accepted Take after one dummy delta packet with no keyframe. Require a recent decoded frame and an approved source before Take. Confirm compositor readiness for every cut. Kill or freeze the active input and check fallback plus stale-audio suppression within two seconds.
- [ ] **P0 • Protect the delayed ending.** Stop clears the queue immediately. Add Finish after delay with a countdown and a separate Stop now. Test 0, 30 and 180 seconds with visible timestamps and an end marker. Verify the final marker at the viewer. For rehearsals, leave a closing slate running until the viewer has received the ending.
- [ ] **P0 • Recover from output failures.** The relay error path stops the output. Rehearse a dropped uplink, a stopped compositor and a Mac restart. Provide a backup encoder or independent destination path, clear alarms, bounded recovery and simultaneous local recording. Confirm the backup really reaches the intended channel.

## Tournament operations

- [ ] **Points operator**  Add unique scoring event IDs and reject duplicates. Replaying a manual +1 twice added two kills. The paired elimination already rejects an eliminated victim. Lock team identities across matches. In a test a renamed slot inherited 12 archived points. Store the event, roster, rules, operator and correction history. Approve tie breaks, test a squad restoration, match archive, correction and overall CSV.
- [ ] **Ads + Switcher**  Load and approve all sponsor names and creatives. Test cue, Show, Hide, missing files, interrupted playback and restoration of music and commentary. Rotation uses a fixed interval and can replace a longer commercial. Give each asset an approved duration and avoid starting the next placement before completion.
- [ ] **Event setup**  Create an explicit publish step from rehearsal to the event. The full session seeds setup from rehearsal before it has its own saved state. Later changes in rehearsal do not automatically update the saved live event. Compare team, rules and sponsor versions before sending.
- [ ] **Sponsor reporting**  Current CSV and PDF count requested and estimated server-drawn time before delay. They include local output. Add event, output session, creative ID, interruptions and separate destination evidence. Reconcile against a viewer recording before reporting delivery. Exclude rehearsal and dropped queued material.
- [ ] **Platform and rights**  Review paid promotion disclosure, the sponsor format, tournament permissions and music rights. Disable standalone third-party commercial breaks in the YouTube profile. Review integrated branding individually. See [YouTube sponsorship policy](https://support.google.com/youtube/answer/3364658?hl=en).
- [ ] **Audio and picture**  Run the actual caster mic, game audio, music, ducking, sponsor graphics and commentary together. Check clipping, stale sounds after a cut and lip sync. Local sources target 30 fps when promoted. A 60 fps file can contain repeated frames. The current 7 Mbps H.264 profile needs a high-motion viewer test and selectable presets. See [YouTube encoder guidance](https://support.google.com/youtube/answer/2853702?hl=en).

## Release sequence

| Stage | Responsible role | Pass evidence |
|---|---|---|
| 1. One Mac | Both operators, or one tester using two windows | Chrome smoke check, a continuous local recording, private preview and emergency-cover drills, end-to-end scores, real overlays and reviewed final standings. |
| 2. Private YouTube | Ads + Switcher | A brief connection check, then a full-match rehearsal on a dedicated private destination with actual mic, viewer-side monitoring, recoverable output, final marker and reviewed recording. Confirm visibility before sending and end the event in Studio. |
| 3. Two Android devices | Engineering | Build and install on Android 14+. Validate game-only selection, wrong app, calls, lock screen, notification privacy, hidden app, capture denial, permission revocation, game sound without microphone, heat and reconnection. The existing USB helper handles one phone. |
| 4. Ten phones | Engineering and both operators | Secure network ingest, separate authenticated operator sessions, actual uplink measurements, repeated cuts, 3% packet loss, 150 ms round-trip latency and a 10-second outage. Verify recovery and identity. |
| 5. Fifty phones | Broadcast lead | 120 minutes with 50 physical feeds, both roles and an independent output worker. Run 200 cuts, a loss drill and a backup takeover. Save logs plus simultaneous source, output and viewer samples. |

**Proposed acceptance targets from the project PRD**  For at least 95% of warmed cuts, show the next feed within 300 ms. Measure promotion to decoded 1080p separately, targeting two seconds for 95%. Keep dropped output frames below 0.5%, audio skew within ±100 ms and unintended black intervals below 250 ms. Validate source frame age and unique frames. These are targets awaiting measurement.

## Code references for engineering

The reviewed project root is `/Users/santosh/Live U/ProCast-Roles`. Line numbers refer to the reviewed version.

| Area | Location |
|---|---|
| Dual layout and input fps | public/studio.js 330–346, public/inputs.js 143–198 |
| Source admission and stream lifetime | server.js 383–400, 496–505, 590–615, 644–665 |
| Delay, relay failure, encode and destination | server.js 693–722, 748–815, 869–887 |
| Scoring, archive and standings | public/model.js 130–140, 218–241, 263, 300–310 |
| Event seed, ad rotation and measurement | server.js 45–79 and 337–358, public/roles.js 341–371, public/metrics.js |
| Deployment and Android | local-test.js 92–105, Connect-Observer.command, MainActivity.kt 42–63 and 217–230 |

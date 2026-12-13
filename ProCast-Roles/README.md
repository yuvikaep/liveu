# ProCast Studio v5.7 for Mac

**Studio 5.7 works with Observer 5.6.** Keep your installed 5.6 APK. Stop the previous studio before launching this copy. Timed game, inset and audio inputs now have a 1,000 ms reserve by default. That adds about 820 ms over v5.6. For a lower latency session on a reliable link, start with `PROCAST_FAST_INPUT=1 zsh Start-Live.command` for the older 180 ms setting. Older untimed inputs skip the reserve. Preview high quality can take an extra second to appear after selection.

**If the source stalls** the active compositor draws an animated holding screen at the first draw after 400 ms without decoded main video and clears scheduled game audio. Two closely spaced fresh frames from that same approved source allow automatic recovery. Emergency cover, revoked feeds, review requirements and full-screen clips retain priority. A disconnected or hidden phone may require approval and another Take. The holding screen needs a functioning compositor, encoder and upload. If any of these fail, viewer playback can stop. Recovery does not recreate missing gameplay.

**Check your setup.** Run Check-Buffering.command to reproduce the local delay simulation and real H.264/PCM packet timing test. A failure means this run missed a test limit. It does not diagnose viewer playback. Use Start-Field-Test.command with real publishers and inspect automaticHolds, automaticHoldMs and compositor.gapsOver100ms in the JSON summary. A null compositor means draw data was unavailable. Automatic holds can include decoder startup. Drawing cadence does not measure unique gameplay frames or YouTube delivery. See VERIFY.txt for actual test results and scope.


**Start here for a private phone test.** Run Test-Phone-YouTube.command on the Mac. Install the included signed test APK on Android 14+ and use the same Wi-Fi or an authorized USB phone with ADB. For Wi-Fi use + Sources → Enable Wi-Fi, then enter the address, pairing code and room in Observer. Select gameplay, camera and eligible game audio. Approve the request on the Mac, Preview, Confirm video, check Game sound detected and Take. Check that the actual phone is on Program. Select a Private event in YouTube Studio. Enter the key only in the local YouTube test panel. Confirm the preview and watch from a second device. Stop sending and end the event in Studio. The launcher never starts a broadcast automatically.

## V5.7 setup on one Mac

**Signing change.** The included offline Android 14+ test build is signed with a new RSA-3072 certificate. An older test install may report a signature conflict. Preserve anything needed from the old app before removing it, as removal clears its local data. Never remove the old app automatically. The certificate SHA-256 is `ea5eff5a60f257a91023280f337858e51b13d683548f123d267399ca88b16abf`. The phone test launcher also checks the exact bundled APK hash. Refresh that hash after any authorized rebuild.

Keep the **ProCast-Signing-Private** folder beside the original studio folder on the build Mac, or point PROCAST_SIGN_DIR to it. Back up observer.p12 separately and put password.txt in a password manager. The key alias is **observer**. Keep observer.cer for cross-checks. Never send the signing folder to guests or cloud hosts. Setup-Signing.command creates a different identity and is only for a brand-new app. Reuse this identity for updates.

| Purpose | Launch on the Mac | What happens |
|---|---|---|
| Local rehearsal with demos | Start-ProCast.command | Two demo feeds and local recording |
| Phone and private YouTube test | Test-Phone-YouTube.command | Check the APK, then confirm a three-minute test manually |
| Longer local test | Start-Field-Test.command | 50 empty slots, no YouTube, local encode and reports |
| One Mac with two YouTube senders | Start-Live.command | Select dual sending to duplicate the encoded program |
| Separate standby video | Start-Primary.command plus Start-Standby-Clip.command | Two encoders, backup shows a silent holding screen |
| Future second Mac | Start-Primary.command and Start-Backup.command on separate Macs | Each needs its own approved inputs, controls and network path |
| Cloud package | Prepare-Cloud.command | Generates private folders for three hosts. Follow CLOUD.md |

**Field test.** Close other full sessions first. For USB use `zsh Connect-Observer.command --live` after launching the test. For Wi-Fi or link use Sources. Take a reviewed source, then select Field test and choose four or six hours. The Mac encodes at the 1080p60 target and discards the video. Check output health while switching and rehearsing approved clips. Use Finish after delay to stop early. The launcher prevents idle sleep. Keep the Mac powered and open.

Every two seconds a field-*.csv logs connected observers, fresh video, reviewed feeds, facecams, recent source sound, cover, MP4, relay status, FFmpeg progress and input packet deltas. The companion JSON file summarizes the run on exit. Inspect reachedDuration, all50FreshSamples, all50ReviewedSamples and maxSampleGapSeconds together. Check for covers, skips, late arrivals and resyncs. A sample counts as fresh if video arrived within 1.8 seconds and the sending app reported visibility within 7.5 seconds. Audio detection measures source samples before mixing. These checks cannot prove audible sound, correct content or uninterrupted viewer playback. Abrupt power loss may leave only the CSV.

**Separate standby.** Choose either dual sending or paired mode for an event. With Start-Primary.command, send the actual program first. Run Start-Standby-Clip.command in a separate Terminal window, choose the exact same profile, verify event visibility, type SEND BACKUP and enter the same event key privately. This may broadcast immediately. The backup sends a looping holding screen and silent stereo audio to the backup ingest. It has no access to gameplay, mic or the delayed feed. Check both ingests in a private event. Stop the backup separately with Ctrl+C before the regular event finish and confirm End stream in YouTube Studio. Stopping the primary or pressing emergency cover does not stop the backup. Both processes depend on this Mac, power and connection. A local crash test exercises encoder independence only. YouTube switching must be checked in a real event.

**Second computer.** A separate Mac can run the standby clip, or use Start-Backup.command for a separate production. For that production match profiles, delay, scoring, sources and timing on both systems. The guest relay supports one director. Never share one cloud.local.json between two active studios. These launchers do not mirror inputs or mix decisions.

**V5.7 playback stability.** Install Observer V5.6, update the Mac package, and refresh the guest page. If using cloud mode, update both relay containers too. A one-second input reserve is enabled by default for timed publishers. The studio paces video, inset and audio using sender timestamps. Older apps still connect without this timing information. Sources shows queued milliseconds, late packets, skipped packets and resyncs. These are studio input measurements. They cannot measure YouTube viewer buffering.

| YouTube profile | Target | Suggested stable upload, single | Suggested stable upload, dual |
|---|---|---|---|
| Full | 1080p60 at 12 Mbps | 16 Mbps | 32 Mbps |
| Balanced | 1080p60 at 8 Mbps | 11 Mbps | 22 Mbps |
| Limited | 720p30 at 4 Mbps | 6 Mbps | 11 Mbps |

Pick a profile before starting output. The upload figures are planning estimates with headroom. Allow extra capacity for other traffic. For a weak connection start with Limited and single output. For adequate upstream capacity, select **Send to primary and backup together** to feed both YouTube ingest endpoints simultaneously. Confirm both paths in YouTube Studio during a private rehearsal. Single output is the default because dual consumes roughly twice the upstream bandwidth. The full event sender retries each dual path independently. Both senders share the Mac, encoder and internet connection. The three-minute test does not retry a failed sender.

Short bursts of network delay can be absorbed. Longer outages can cause gaps, recovery at a fresh keyframe, or holding cover. Android checks its send queue every half-second. Browser H.264 senders can reduce resolution during congestion and retry full quality after a quiet period. The selected reserve adds to capture, encoding, operator delay and platform latency. Emergency cover and review reset clear or gate queued media. Already transmitted content cannot be recalled.

**Verification.** A ten-minute virtual clock test measured spacing at the studio packet queue with synthetic 60 fps video and 20 ms audio packets under up to 150 ms added jitter. The test counts intervals over 50 ms between consecutive video packets. It excludes startup, browser rendering, public networks and viewer playback. The dual sender test compares a local backup FLV against an uninterrupted local sender through simulated primary loss. Follow CLOUD.md for deployment. Run Build-Release-Observer.command with SDK 35, build tools 35.0.0, Gradle and your release keystore for a production-signed APK. The bundled offline candidate uses the new long-term signing identity. It still requires a standard SDK build and real device testing. Verification results are in VERIFY.txt.

Run the .command launcher from this folder. Both dashboards run on localhost. Keep Terminal open and keep the private links to yourself. Stop any earlier copy on the same port with Control+C first. The Mac needs Node 22, Chrome, and FFmpeg with libx264, libvpx and Opus. The YouTube launchers also use Apple command-line tools and Homebrew FFmpeg development libraries to compile the sender. Runtime Node dependencies are bundled.

| Launcher | Port | Inputs at startup | Output and saved data |
| --- | --- | --- | --- |
| Start-ProCast.command | 3181 | Two moving test feeds | Local FLV or browser WebM only. Saves rehearsal data in match.json. |
| Start-YouTube.command | 3182 | Two moving test feeds | Optional three-minute YouTube test. Copies rehearsal team names, logos, scoring rules and sponsors. Starts with zero scores. Export reports before quitting. |
| Start-Live.command | 3183 | Empty with a holding screen | Optional full YouTube broadcast with 0–180 seconds of delay. First launch copies rehearsal setup, clears scores and logs, then uses live-match.json once you make changes. |
| Verify-ProCast.command | None | Offline fixtures | Runs automated checks and a short synthetic encoding test. |

Opening a launcher does not send video to YouTube. Each studio opens two Chrome tabs. If Chrome stays closed, open the two private links printed by that launcher. A workspace upgrade keeps your setup if you keep match.json, live-match.json and sponsor-assets together. The package excludes private data. Avoid sending your working folder to others.

## Mobile gameplay in V5.7

Use the matching Mac build and Observer V5.6. Stop the older Mac session before starting this version. To keep scores and sponsor assets, copy match.json, live-match.json and sponsor-assets from your previous folder into the new one if present. Keep your original folder as a backup.

| Goal | Route | What you need |
| --- | --- | --- |
| Phone gameplay with internal audio and optional facecam | Android game | Android 14+, one Observer install and an internet invite |
| No Observer APK on the phone | Capture card | Phone with compatible wired video/audio output, USB capture device, computer browser and optional webcam |
| Guest webcam, tab or supported window | Browser | Camera permission or a compatible browser screen picker. Browser audio is captured from shared tabs only. |

A standard phone web page cannot read another app's image and internal audio when the browser lacks screen capture. This includes current Chrome for Android and Safari on iOS. Installing the page as a PWA does not give it Android MediaProjection. See [browser compatibility](https://caniuse.com/mdn-api_mediadevices_getdisplaymedia), [single-app capture](https://developer.android.com/media/grow/media-projection) and [Android playback policy](https://developer.android.com/media/platform/av-capture).

### Android through the same guest link

1. On the Mac run **Start-ProCast.command → Ads + Switcher → + Sources → Enable web link → Enable internet link → Copy internet link**. Complete the Mac Funnel setup below or configure a dedicated HTTPS proxy. Use port 443 or 8443 and a DNS hostname with a publicly trusted certificate for the Android link. The local link is for same-Mac testing. Keep invites private.
2. Open the complete HTTPS link in Android Chrome. Select **Android game · Observer app**. Install the signed test build once via **Download APK** or use the matching APK supplied separately by the director. Use only a trusted director and verify the address. Return to the original page, enter your name, select BGMI or PUBG Mobile Global and choose **Screen** or **Camera + Screen**. Select front or rear camera and **Include game audio when available**, then **Open Observer**. If Chrome cannot launch the app, use **Copy link**, paste it into Observer's invite field and select the settings manually. This internet link does not require Tailscale on the phone.
3. Confirm the host and sources in Observer. Use **Test connection** to check access without sending gameplay. Select **Join with selected sources**, approve the permissions, choose one app in the Android picker and pick the same game. Cancel if only device-wide capture is offered. The companion cannot independently verify that the selected window is the intended game.
4. On the Mac approve the named request, select **Preview**, inspect the game and facecam, then choose **Confirm video** or **Confirm BGMI**. Play game sounds. Under Sources look for **Game sound detected**. The indicator is based on incoming audio samples. **Audio silent** means frames arrived below the signal threshold. **Audio unavailable** means no active track was reported. Check the selected game, permission, game volume and actual recorded sound. Android can deliver silence when a game opts out. ProCast never substitutes the phone microphone. Choose **Take** after review.
5. Stop in the Android notification, then select **Turn off web** on the Mac. This expires the shared internet invite for both browser and app guests. A fresh approval is needed for a new public session. If the connection drops, recheck the feed before taking it.

### No APK on the phone

Connect the phone's video output to the card and the card to your computer. A normal charging cable alone does not supply a capture signal. This mode can show notifications, other apps and all audio carried by the card. Turn on Do Not Disturb, close private material and review all outputs before broadcast.

1. Choose **Enable web link → Test on this Mac** or open an internet link on the computer with the card. Select **Capture card · no Observer app**. Choose **Screen** or **Camera + Screen**.
2. Use **List video inputs**, select the card and choose a different webcam for the optional inset. Select **List audio inputs** and explicitly choose the card's audio. If labels are unavailable the browser may briefly open the default input with your consent for enumeration. That stream is immediately stopped and never sent. A device label cannot prove what the input contains. Confirm that it carries only the intended sound. If a compatible card audio input is absent, turn off game audio to preview silent video.
3. Check **Preview privately**, motion and the sound meter. Choose **Request to join**, then use the director's approval and preview flow. Verify a short recording before going live. Never switch the source to private material during a broadcast.

The test suite uses simulated devices, packet fixtures and in-memory connections. It does not verify a particular phone, USB device, external proxy or game installation.

## Choose an input in V5.7

| Input | Camera | Screen | Both together |
| --- | --- | --- | --- |
| Mac in Ads + Switcher | Default webcam | Chrome tab | One tab with camera in a chosen corner |
| Web link in a supported browser | Default / front or rear preference | One browser tab or window if the picker identifies it | Camera overlay in one of four corners |
| Android 14+ test APK | Front or rear | BGMI or PUBG Mobile Global through Android single-app sharing | Gameplay with a bottom-right camera inset |

The combined view uses one slot. To switch the camera and gameplay separately, add them as individual sources. Take the gameplay, preview the camera, then select PiP or Split. Audio follows the primary source. Camera capture never enables the microphone. Keep other participants informed about what will be broadcast.

### First test on one Mac

1. Restart **Start-ProCast.command** after ending the previous session. In **Ads + Switcher → + Sources**, enter a unique name. Select **Camera** and allow webcam access. To try both in the same slot, stop the camera source first. Open a separate game or video tab, return to Sources, choose a camera inset position and select **Camera + Screen**. Share only that tab. Select its audio in the picker if required.
2. Choose **Preview**, inspect the result, and **Take**. Use **Sources → Stop** to release the camera. This direct switcher input is managed by the director and does not go through the guest approval queue.
3. To test the guest workflow on the same Mac, select **Sources → Web link → Enable web link → Test on this Mac**. Leave the guest page open beside the director. Enter a name, choose the source, select **Preview privately**, inspect the picture and select **Request to join**. The link is local to this Mac until internet access is enabled.
4. In the director tab, select **Requests → Approve → Preview**. Check the actual video, open **Sources → Confirm video**, then **Take**. Give the compositor time to receive video if server output is running. Change points and sponsor graphics as usual. On the guest page choose **Stop sharing** and check that Program switches to cover. Turning off web input disconnects web guests and expires all links from this session. It leaves the APK listeners running.

### Send a browser link to someone on another network

On the Mac install and sign in to [Tailscale](https://tailscale.com/download). Enable [Funnel](https://tailscale.com/docs/features/tailscale-funnel) for the Mac if required. Reserve port 8443 for this test and avoid running another Serve or Funnel service there. The browser guest needs only the HTTPS link and media permissions. Keep the guest tab in the foreground. If a phone browser cannot open the screen capture picker, use the Android APK for BGMI or a supported desktop browser. An ordinary mobile camera link cannot capture BGMI while you switch apps.

1. In **Sources → Web link**, choose **Enable web link**, then **Enable internet link**. Confirm that you want the guest page available on the internet. Follow **Authorize Funnel on Mac** if shown. The Mac starts the foreground Funnel command for the guest port. If it fails, check Tailscale sign-in, Funnel permissions, port 8443 and the Tailscale CLI installation.
2. Choose **Copy internet link**. Send the full link privately to the guest. The local link works only on the studio Mac. A shared session token is in the link fragment. It is sent to the guest socket when the guest requests access. Anyone who gets a copy can request access, so check the identity of each person before approving them. Never send the operator links or YouTube key.
3. Use the preview and approval steps above. Choose **Turn off web** to revoke the session, then confirm your forwarding setup is off. The public page serves guest controls and provides an invite-protected test APK download. Operator, upload, scorekeeping and output routes remain on the Mac. No guest page is published automatically at startup.

**Optional reverse proxy** — If you already administer a dedicated HTTPS origin, set PROCAST_WEB_ORIGIN to that exact origin without a trailing slash in the launcher's environment. Forward HTTP and WebSocket upgrades to the corresponding guest listener on 127.0.0.1, preserving the browser Origin. Pass X-ProCast-Invite for native upgrades without adding an Origin. Exclude authorization and invite headers from access logs. The guest ports are 3381 for rehearsal, 3382 for the short test and 3383 for the full studio. Use only these guest ports. Keep 3181–3183 private. With this option you manage proxy setup, certificates and shutdown. Confirm that the proxy cannot forward to other local services.

### APK camera options

Use the included **ProCast-Observer-V5.6.apk** with this Mac build. Select Gameplay screen, Camera, or both. For camera alone, clear Gameplay screen and select Camera. No BGMI installation or screen capture permission is required for camera alone. Select rear camera if needed before joining. Grant camera permission when using the camera and check the device's notification while sharing. Join via the APK invite, Wi-Fi or USB steps below. Approve on the Mac and verify the correct camera, orientation and content in Preview before using **Confirm video** for camera modes and PUBG Mobile, or **Confirm BGMI** for BGMI screen alone.

The phone starts the camera after approval. It can remain active while you play. Use **Stop sharing** when finished. The combined mode sends game video and a separate camera image stream through one connection. The Mac adds the inset. The camera uses up to 640 × 480, targeting 5 fps standby, about 10 fps as an inset and about 12 fps as an active camera-only source. A missing inset requires fresh review. Verify your hardware before live use. Camera-only video has no sound. Game audio still uses Android's game playback permission.

**Pilot limits** — Browser capture depends on camera availability, permission, screen picker support, foreground scheduling and a secure context. Use localhost or HTTPS. Web video targets 360p15 standby and up to 1080p30 active with H.264. The JPEG fallback targets 360p6 standby and 540p12 active. Actual quality and frame rates vary. Web links are intended for small rehearsals. Check bandwidth before an event. This build has automated simulated capture, isolation and approval tests. Physical camera use, mobile gameplay, public HTTPS forwarding, Chrome recording and real 50-device transmission still need field verification.

## Broadcast controls

**Full mode stays on air if the operator disconnects.** Keep the private switcher link in Terminal. Reopen it to regain control. Closing a browser tab drops inputs published by that tab, its local mic and browser playlist control. An independently connected phone can continue. A missing primary source falls back to the waiting graphic. Closing Terminal or sleeping the Mac interrupts the broadcast. The short YouTube test still stops on switcher disconnect or after three minutes.

| Control | Result |
| --- | --- |
| Emergency cover or Shift + Escape in Ads + Switcher | Puts an immediate holding screen on the current Program, mutes the master mix, clears the ad, stops rotation and pauses music. Select Resume program or Take a verified preview to return. Restart music or rotation manually. |
| Finish after delay | Stops acquiring new output, keeps sending the protected queue, then closes the encoder and sender. Wait for completion and confirm the ending in YouTube Studio. |
| Stop now | Discards queued frames and stops transmission. This cannot recall content already sent. |
| Second view | Selecting Split or PiP commits the current preview as the second source. Further preview changes stay private until Take or the explicit secondary change. |

**Delay warning.** Emergency cover changes the video at the compositor. Already queued frames remain in the delay and will still go out. If sensitive content may be queued, use Stop now instead of Finish after delay. Check End stream in YouTube Studio.

Full mode records an encoded FLV backup locally while streaming. Allow at least 5.5 GB per hour and check disk space first. It contains the delayed encoder feed before destination confirmation. In single-output mode the full-event sender alternates backup and primary YouTube ingest for up to five reconnects at the next keyframe after waits of 1, 2, 4, 8 and 8 seconds. Content during network loss can be missing on YouTube. After repeated failures or a startup timeout, check Studio and restart manually. This is single-host recovery. A Mac crash, failed encoder or compositor requires separate recovery.

For a previous installation, stop the earlier session and keep your private match.json, live-match.json and sponsor-assets together. Save a backup before opening the updated studio. This release assigns team IDs to existing slots and retains archived totals. It cannot reconstruct a historical team rename. After archiving, team names lock for that event. For a new event, use a separate clean copy of the package. Refresh both tabs after updating. Repeated delivery of one scoring event is ignored and stale revisions are rejected. Two separate manual clicks are separate scoring events.

## First rehearsal on a single laptop

1. Run Start-ProCast.command. In Ads + Switcher preview Test 2, then select Take or press Space. Number keys 1–9 and 0 select feeds on the current page. Arrow keys change pages. Double-click takes a source directly.
2. Select **+ Sources** and enter a unique name. Use **Loop a video** for a Chrome-playable clip, or **Share a tab** and select the game tab. Enable tab audio in the picker when needed. Whole-screen and window selections are rejected. Do not select the studio tab. Local inputs target 360p15 on standby and up to 1080p30 when promoted. The output targets 60 fps and repeats frames as needed. Keep the switcher awake and visible beside Points Table to minimize browser throttling.
3. Select Preview next to the new source. Inspect the video and decoded resolution, then Take. Choose Split or PiP. Selecting the layout locks the second view. Use the second-view button to replace it with the current preview. When taking the locked feed the previous Program becomes the secondary. Only the primary feed supplies game audio. Use Stop in Sources to release an input. A stale source falls back to a holding graphic after about 1.8 seconds.
4. In **Points Table** select a team name to edit its four players and upload a PNG, JPEG or WebP logo up to 4 MiB. Use Log elimination to mark a victim out and credit a scoring player together. Choose Zone for an uncredited elimination. Undo score reverses the latest scoring change. Alive, Out, + and − allow separate corrections. The operator enters scoring events manually.
5. Choose Alive tracker, Standings, MVP or Overall. Switch back to Ads + Switcher to see the result on Program. Scoring rules determine points. Archive completed matches to add their results to Overall. Confirm all team names before archiving your first match. Equal points are sorted by kills then team slot.
6. In **Sponsor ads → Setup**, configure the ten slots by name and choose defaults. Use a corner logo, a transparent 16:9 L-band or a Chrome-playable MP4. The limit is 80 MiB per creative. Corner and L-band can display a name without a graphic. Select the name to preview, then click Show. Hide clears the ad. Edit the slot after taking it off Program. In local rehearsal MP4 commercials cover the picture and mute game, caster and music. Save at least two sponsors to rotate on the server. Manual Show or Hide stops rotation. Set a rotation interval longer than the longest commercial. In YouTube modes choose Review & play for cleared full-screen program MP4 clips. Clips are excluded from automatic rotation. Do not insert third-party pre-roll, mid-roll, post-roll or video bumper ads. Check permissions and disclosure at https://support.google.com/youtube/answer/3364658.
7. Use Audio to add a local music playlist and test the soundboard. Connect the optional caster microphone only with permission and headphones. Keep the switcher open. Music is session-only. The three-minute YouTube test disables the caster microphone.
8. Choose Local output → Start server output. Use zero delay for the first recording. Change scores, run ads and take sources for 30 seconds. Choose Finish after delay, wait for the recording to finish, then play program-*.flv in an FLV-compatible player. Browser WebM recording is a separate option.
9. In Sponsor ads → Setup choose CSV or PDF report. Both include totals and individual placements. Requested time reflects Show/Hide. Composed time estimates consecutive server canvas draws before delay and encoding. It excludes long frame gaps, transitions, missing assets and slots without server output. Local FLV recordings count. Browser-only previews and WebM recordings do not count. Transmissions can end with a partial measurement interval. These metrics cannot establish YouTube delivery, audience size or impressions.

## YouTube test and full event

Use a dedicated Private encoder event for testing. Check channel, visibility and auto-start directly in YouTube Studio. The studio cannot change those settings. A stream URL and a stream key are separate values. Use the selected event's stream key only in the masked localhost field. Keep the key out of chat, screenshots and terminal commands.

1. Run Start-YouTube.command. Choose YouTube test in Ads + Switcher. Confirm the intended visibility, then Send Program to YouTube only when ready. Test patterns are silent. Use a soundboard cue to check audio.
2. Confirm incoming preview, bitrate, stream health and Live status in YouTube Studio. Auto-start may broadcast immediately. The local sender stops after three minutes or when its switcher disconnects. Use Stop / status to stop earlier, then End stream in YouTube Studio.
3. For a full event, run Start-Live.command separately. Check saved setup before starting. Add a source, Preview, then Take. Choose YouTube Live, enter the key and delay, check the destination and confirm sending. This mode has no three-minute limit. Keep the switcher tab and Mac awake. Check the output meter and YouTube Studio.
4. When the last segment ends, select Stop / status → Finish after delay. Check that the viewer receives the ending, then select End stream in YouTube Studio. Use Stop now only for an immediate termination. Keep Terminal open until completion.

## Optional private APK invite on 4G, 5G or another Wi-Fi

Start with your own Mac and Android 14+ phone. Use the V5.6 app and Mac package together. Remote input starts off. It can run alongside local Wi-Fi and USB inputs. Only the phone publishing service listens on the selected tunnel address. The switcher and scoring panels stay on the Mac.

1. Install [Tailscale](https://tailscale.com/download) on the Mac and phone. Connect both to the same private Tailscale network. For your own devices, use the same account. Check that the devices can reach each other. Leave the Mac online, turn off Wi-Fi on the phone and enable mobile data. Keep Tailscale connected. See the [setup guide](https://tailscale.com/docs/how-to/quickstart).
2. Open **Start-ProCast.command → Ads + Switcher → + Sources → Remote phones**. Click **Refresh**. Compare the 100.x address with the Mac's Tailscale address, especially if other VPNs are active. Select the matching address and choose **Enable remote → Copy APK invite**. The port is 3281 for rehearsal, 3282 for the short YouTube test or 3283 for the full event. Allow the selected TCP port from the approved phones in your private network policy. Keep router port forwarding off.
3. Transfer the invite privately to your phone. It contains the studio address, certificate fingerprint, room code and a session secret. On the phone, install **ProCast-Observer-V5.6.apk**, enter a unique name and paste the invite into the remote field. Leave USB unchecked and skip the local fields. Select **Test connection** to check the TLS certificate and invite without starting capture. This does not measure available video bandwidth.
4. Check that BGMI is installed. Confirm sharing, choose **Join with selected sources**, grant the necessary permissions, then select **one app → BGMI**. Cancel if only the whole screen is offered. On the Mac choose **Approve → Preview**. Inspect the picture, return to Sources and select **Confirm BGMI → Take**. Review the connection health, then record a short local test including an ad and a points update. Check motion and audio before any public broadcast.
5. Try a network change during rehearsal. A lost feed should go to cover. A reconnected phone needs fresh video and review before returning to Program. To finish, stop sharing on the phone and select **Turn off remote**. That disconnects remote feeds and invalidates the shared invite. Enable again and copy a new invite when needed. The app does not store the remote invite in preferences. Clear it from the input and clipboard when finished.

For other people, keep your login private. Use [device sharing](https://tailscale.com/docs/features/sharing) with individual accounts and restrict their access to the necessary observer port through the network access policy. Sharing the Mac may allow other services on that device depending on policy. The ProCast invite alone does not grant access to the private network. One invite works for multiple approved phones in that session. Rotate the invite to revoke it for all phones. Never share operator links or a YouTube key.

**Troubleshooting** — If no tunnel is listed, reconnect Tailscale on the Mac and select Refresh. The network picker looks for a 100.64.0.0/10 IPv4 address on a tunnel interface. It cannot independently identify the VPN provider. If Test connection fails, check that the Mac is awake, the IP matches, the Tailscale connection and access rules allow the route, and the invite is current. When the Mac loses that tunnel address, remote input turns off. Enable again after reconnecting. Remote video uses the available mobile upload and Mac download capacity. Relayed paths and weak networks may suffer delay or frame loss. Test under expected load.

## Android Observer V5.6 • Local Wi-Fi rehearsal

The included ProCast-Observer-V5.6.apk is a test build for Android 14 or newer with BGMI installed for game capture. Use it with the V5.7 studio. The full Android SDK platform was unavailable during packaging. See build and verification details below. Do the first run off air.

1. Open Start-ProCast.command on the Mac. In Ads + Switcher, choose **+ Sources**. Select the Mac's private Wi-Fi address and click **Enable Wi-Fi inputs**. Keep both devices on the same trusted network. The Mac dashboard stays on localhost. Only the encrypted phone publishing port listens on the selected address. Wi-Fi input is off by default.
2. Install the provided APK on a trusted test phone. Match the studio address shown on the Mac, including the port. Try Find studio on Wi-Fi or enter it manually. Ports are 3281 for rehearsal, 3282 for the short YouTube test and 3283 for the full studio. Discovery can select a different session if several are open. Always compare the address.
3. Copy the 24-character pairing code from Sources to the phone. Spaces are optional. This verifies the studio certificate before the phone sends room credentials or video. The phone remembers this code, the address and its name. Enter the current six-digit room code and a unique observer name. Keep the room code private. Battery, charging, battery temperature and network status are shared with the switcher while connected.
4. Confirm one-app sharing. Grant notification access for the persistent Stop control. Android's audio permission is used for eligible BGMI playback. Denying audio permits silent video. In the Android picker select **one app → BGMI**. Cancel if only full-screen capture is available. Android controls that selection. ProCast checks that BGMI is installed and filters audio by the BGMI app ID and game usage. It cannot independently prove the selected video belongs to BGMI.
5. Approve only a known request in Sources. Choose Preview for that phone. Check the picture and confirm with the observer that one-app sharing is enabled. Open Sources again, select **Confirm BGMI**, then use Take once fresh video is available. Approval permits private video inspection. Confirmation unlocks the feed for Program. Do not confirm a wrong app, lock screen or unrelated content.
6. Check the health row for battery level, battery temperature, network round-trip time, incoming bitrate, observed frame rate and game audio recorder state. The audio indicator cannot prove audible game sound. Confirm actual audio in a local recording. Amber indicators call attention to low battery, an elevated temperature reading, high latency, a queue buildup or a stale feed.
7. Switch away from BGMI, lock the phone, stop capture, disconnect Wi-Fi and reconnect during rehearsal. Verify that the Program falls back to cover, the previous view is cleared, and the phone requires review again. Verify this on each phone before considering a live run. Use Stop sharing in the notification and turn off Wi-Fi inputs on the Mac after testing.

If the network isolates devices or blocks discovery, try the manual address on a trusted non-guest Wi-Fi or USB. Do not open Internet-facing ports. The Mac generates a private certificate under .procast-observer with a one-year lifetime. Keep this folder private. If the identity changes, verify the new pairing code directly on the Mac. Multiple phones can join on Wi-Fi with distinct names. Remote phones use the separate private tunnel option above.

## Android build and verification

The supplied signed test APK uses Java, D8 and a resource-free offline packaging path with compile-only Android API declarations. The APK contains the app's own DEX and Android manifest. The Android tools binary XML parser read the manifest, and the included verifier checked the APK v2 signature and file digests. Installation, Android runtime compatibility, LAN and mobile streaming and actual BGMI capture remain unverified. The offline signing key is local and excluded from distribution.

For a standard Android build, use JDK 17, Android SDK 35, Gradle 8.9–8.14 and the Android Gradle plugin dependencies. Run Build-Observer.command or open android in Android Studio. The output is android/app/build/outputs/apk/debug/app-debug.apk. Debug uses a different key. For release use Build-Release-Observer.command with Build Tools 35.0.0 and the existing observer.p12. The password is requested by apksigner. For an isolated rebuild of the offline test package use Build-Offline-Observer.command with JDK 21, Android command-line tools including D8, Node, Python 3 and OpenSSL. Keep the locally generated signing key private. The offline builder expects the original password.txt locally in the signing directory during signing. Store it separately after use.

## USB alternative

Connect one phone over USB with debugging authorized. Install Android SDK Platform Tools on the Mac. Start the studio and run the appropriate command in this directory.

| Mode | Command |
| --- | --- |
| Rehearsal | zsh Connect-Observer.command |
| Three-minute test | zsh Connect-Observer.command --youtube-test |
| Full event | zsh Connect-Observer.command --live |
| Remove USB forwarding | zsh Connect-Observer.command --disconnect |

Clear the remote invite and enable USB mode on the V5.6 phone. Enter the six-digit code shown under + Sources and a unique observer name. Use the same Approve, Preview and Confirm BGMI checks as Wi-Fi. Choose single-app sharing and select BGMI. Cancel if single-app capture is unavailable. Android controls the picker and ProCast cannot prove that the selected app is BGMI. Check the preview before broadcasting. Approve only known requests. Input is gated until approval. Reconnects from the same installation and name can reclaim their slot for two minutes. Disconnect and remove USB forwarding after testing.

The APK restricts audio capture to the chosen BGMI or PUBG Mobile Global app UID and eligible game, media and unknown-usage playback. Android requests audio permission for playback capture. The companion has no microphone recording path. Audio depends on the game allowing capture. Standby targets 360p15 at 400 kbps. Preview, Program and pinned secondary request 1080p60 at 4.5 Mbps with a 720p30 fallback for unsupported devices. Actual timing depends on encoder hardware and network conditions.

## Validation and scope

Run npm run verify for simulated capture card audio, wrong-device rejection, APK handoff, invite expiry, game sound detection, simulated guest preview and composition, web invite isolation, camera loss and review, in-memory TLS and WebSocket remote pairing, invite rotation, mobile telemetry, isolated Wi-Fi control, two simulated phone sessions, director handoff, simulated relay loss and recovery, delay boundaries, role and permission checks, mock routing, scoring, saved assets, reports, two decoded fixtures and a synthetic WebM → delay → FFmpeg → FLV integration test. Run npm run smoke for a separate Chrome and localhost recording check. It requires permission to bind port 3187 and launch Chrome.

This local pilot uses a WebSocket relay, WebCodecs, Chrome canvas and FFmpeg. The full-event session has 50 slots. Rehearsal and short-test modes reserve two for test patterns. Fifty simultaneous physical devices, Android capture privacy, real-world switch latency, sustained 1080p60 and YouTube delivery require hardware testing. The USB helper supports one phone. For primary and backup cloud guest relays see CLOUD.md. The mixer and local operator controls still run on the Mac. Do not expose the localhost service directly to the internet.

## What has been tested

Offline verification includes a synthetic 1080p60 encode through a one-second delay, a file-only destination with a simulated director handoff, FLV decoder testing after a simulated transport interruption, and virtual-clock queue checks through 180 seconds. The automated tests never need a real key. Wi-Fi verification includes TLS credential creation, access boundaries, two simulated V5 phones, hidden-app handling and telemetry. The Chrome smoke test requires local permissions and was blocked in the build environment. Confirm actual Chrome capture, audio, high-motion footage, 30- and 180-second delayed endings and private viewer playback on the event machine before public use. Android hardware tests and the 50-device capacity rehearsal remain open.

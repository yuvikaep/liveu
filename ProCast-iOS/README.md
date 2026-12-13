# ProCast Observer for iPhone — initial source build

This is source code, not an installable IPA or TestFlight release. The app and broadcast extension compiled successfully against iPhoneOS 27.2 with Xcode 27.2 on December 13, 2026, with code signing disabled. It has not been installed or tested on a physical iPhone. Do not use it in a real event yet.

The first version sends a scaled JPEG screen stream at up to 720p12, with 48 kHz mono game PCM audio, to the existing ProCast studio over WSS. It intentionally ignores microphone audio. It does not include a face camera. Sustained performance, system permission behavior, game audio, orientation and reconnection require device tests. Temporary network failures and excessive upload backlog now retry with delays from 1 to 30 seconds while ReplayKit keeps the broadcast alive. Reconnection resets review and queued media. Explicit server rejection and certificate validation errors stop the broadcast.

## Build and install

1. Install full Xcode from Apple's Mac App Store and complete iOS platform setup. Command Line Tools alone do not contain the iPhone SDK.
2. Sign in under Xcode Settings → Accounts. You need a signing team that can provision App Groups and this broadcast extension.
3. Run python3 configure.py. Supply your unique bundle ID and actual Apple Team ID. The supplied project uses placeholder values and cannot sign as shipped.
4. Open ProCastObserver.xcodeproj. In BOTH targets choose your team and enable the same App Group shown in their entitlements. Do not change one target's group without changing the other and both Info.plist values.
5. Connect and trust your iPhone for the initial Xcode install. Select the physical phone and Run ProCastObserver. Enable Developer Mode on the phone if Xcode requests it. Subsequent gameplay streaming is wireless. A TestFlight distribution can avoid installation by cable but needs Apple distribution setup and upload.
6. Build-iPhone.command builds using the configured local signing setup. It does not install, upload, export an IPA or purchase any developer membership.

## Connect to your studio

Use the updated ProCast-Roles workspace containing iOS protocol support. Published V5.7 ZIP alone does not provide the iPhone join-link button. The app source does not turn on the Mac server, public hosting or YouTube.

For the same Wi-Fi, run Start-YouTube.command yourself, open Sources → Enable Wi-Fi inputs → Copy iPhone join link. Share it privately to your phone, open it or paste it in the app. Check the name and save. The invite pins the Mac's full TLS certificate fingerprint. Do not bypass certificate mismatch.

For an already deployed public relay, paste the complete HTTPS guest invite in the app. Normal HTTPS certificate validation applies. The relay must forward the X-ProCast-Invite header and WebSocket traffic. Public deployment is not included.

Tap the Screen Broadcast button, choose ProCastBroadcast and confirm Apple's prompt. The extension initially waits for director approval. Open PUBG and approve the participant on the Mac. Preview the video, confirm it and Take. Verify audible game sound locally before any YouTube test. Start with a Private YouTube event and verify its destination before sending.

## Capture scope and stopping

ReplayKit Screen Broadcast can include the entire phone display, other apps and notifications. ProCast cannot assert that only PUBG is visible. Enable Do Not Disturb. The director can cover output immediately. On the phone stop using the recording indicator or Control Center. Pausing resets director review.

The app stores its invite in its private shared App Group so the broadcast extension can read it. A newly saved invite takes effect at the next broadcast. Stopping/revoking studio input expires session access according to the studio mode. Never distribute your working invite or signing credentials.

## Verification performed here

Unsigned iPhoneOS 27.2 Debug build passed for both ProCastObserver and ProCastBroadcast using Xcode 27.2. The app uses an explicit alias to the SwiftUI State property wrapper to retain iOS 16 compatibility without requiring the new SDK State macro plugin. Foundation invite validation also passed previously.

Signing, provisioning, installation, screen capture, game audio and real network testing are pending. Xcode currently requires Apple Account sign-in and no physical iPhone is listed as a run destination. The project still contains a placeholder team and requires a real signing team.

The wider studio verification suite passed routing, backup and virtual-clock endurance checks, but the local real-clock continuity test exceeded its 50 ms scheduling threshold (61.6 ms and 66.2 ms on two runs). No zero-buffering guarantee is made.

## Device installation update

The signed app reached installation on the connected iPhone 13. The missing broadcast extension CFBundleDisplayName was fixed in both Info.plist files and the generator. Launch is currently blocked by iPhone Developer App certificate trust. Screen capture and game audio remain untested.

Broadcast picker fix: RPBroadcastProcessMode moved directly under NSExtension, matching the installed Apple Xcode Broadcast Upload Extension template. The corrected build was reinstalled; feed validation is pending.

## Remembered studio and reconnect update

The app restores the saved studio and displays a six-digit room field after initial private-invite pairing. First-time joining still requires a full invite; a global code resolver/public relay has not been deployed. The saved host must remain reachable and the certificate pin must match. Room codes do not discover arbitrary servers.

The extension retries transient network failures with exponential delay capped at 30 seconds, uses WebSocket ping timeout detection, drops queued media on reconnect and ignores callbacks from previous connections. User/system Stop, explicit server rejection and certificate validation failure are not bypassed. Director review is retained after reconnection. Real iPhone outage recovery remains untested.

The Mac launcher now persists room and operator credentials separately for each local mode, with mode 0600 files. Existing active YouTube-test credentials were preserved. Keep .procast-local private and do not include it in shared packages. The running server uses its existing configuration; future launcher restarts load these credentials. Wi-Fi receiver still must be enabled by the director after server restart.

Validation: unsigned iOS SDK build passed; updated signed app launched on the iPhone. Invite serialization tests, stable credential restart/mode separation/permission/corruption checks, publisher tests and wireless tests passed. These do not establish end-to-end PUBG streaming or uninterrupted network recovery.

## Capture load update

A physical iPhone BGMI feed reached Program. The previous JPEG capture measured 6.7–7.3 Mbps at 9–11 decoded fps with late/skipped frames. The updated signed build targets 854×480 bounding dimensions at 15 fps (actual ultrawide output is shorter), with lower JPEG quality. Slow sends, large frames, slow encodes or backlog select 640×360 / 12 fps for eight seconds. Queued video admission is reduced to 90 KB. This is still JPEG capture, not a 60 fps hardware video encoder. Build and installation passed; post-update device measurements are pending.

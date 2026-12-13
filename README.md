# ProCast Studio • engineering preview

## Rehearse immediately

Open ProCast.html in desktop Chrome. The file has its own CSS, scripts, icons and four original illustrative stills repeated across 50 slots. No server or login is involved. Select a source with 1–9 or 0, then press Space to take it. Arrow keys change the page. The left monitor is preview. The right monitor is program. In split and PiP the preview is also the secondary source, so changing it changes the picture.

- Use Event to load a silent local video into the preview slot. Select another slot to load a second video. Use Output to start and stop a WebM recording. Keep recordings short because they accumulate in memory.
- Open Scoreboard to edit names, mark a victim Out and add a kill to the correct player. Click Out to restore. Archive a completed match before the next. Match CSV is the current result. Overall uses the same roster slots across archived matches.
- Use Audio to select cleared music and optionally enable the microphone. Use headphones. The pads play synthesized cues. Use Sponsors for a logo, text rotation or an MP4. Rehearsal logs include operator actions only.
- Reloading may restore the match if local browser storage is available. Reselect local media. The elapsed clock is session time. The standalone Start stream control opens recording and output options only.

## Run the self-hosted preview

Use Node 22+, desktop Google Chrome, FFmpeg with libx264 and AAC, and ffprobe on the same machine. Work in the extracted project directory. Run npm install if the bundled runtime packages are missing. The test suite simulates sockets in memory.

```sh
npm test
npm run smoke
npm start
```

Open http://127.0.0.1:3180 and enter the generated director token from the terminal. The smoke test runs a separate loopback server on 3187, forces local output, selects a source and probes the recorded FLV. It needs permission to launch Chrome and listen on local ports. npm run bundle regenerates the offline file from public/.

| Environment setting | Purpose |
|---|---|
| DIRECTOR_TOKEN, STATS_TOKEN, MEDIA_TOKEN | Provide separate long random codes through the host environment. Optional roles are disabled if absent. |
| ROOM_CODE | Six digits enable real-input mode. Without this code the server shows sample stills. |
| PORT and HOST | Defaults are 3180 and 127.0.0.1. Keep loopback behind an authenticated TLS reverse proxy. Preserve Host and WebSocket upgrades. |
| YOUTUBE_KEY | Unset writes a local program-*.flv. A configured key changes the next server start-stream action to YouTube RTMPS. Keep it off during rehearsals. |
| NVENC | Set to 1 only for a compatible NVIDIA encoder. Leave unset for software encoding. |
| CHROME_CHANNEL | Defaults to chrome. Use a Chrome installation with H.264 WebCodecs and WebM recording. |

Use one trusted private network for the pilot. The six-digit code alone is unsuitable for public ingress. The approved operator must control access to host processes because FFmpeg receives a destination URL as an argument. Keep this directory private. match.json stores scores and placement logs. Copy it after stopping the server for backup. Media uploads are memory-only, limited to 80 MiB each, and expire on restart. The current track and commercial are shared across operators. Keep the playlist or rotation operator tab active. Stop placements explicitly. A delayed stop discards the pending tail. Allow the delay to elapse after the closing slate before stopping.

## Android companion source

Open android/ in Android Studio with JDK 17, Android SDK 35 and Gradle 8.9. Supply the operator-controlled WSS address at build time. No stream URL or YouTube secret goes to an observer. From android/ with Gradle installed, run

```sh
gradle -PstudioUrl=wss://YOUR_PRIVATE_HOST/control :app:assembleDebug
```

Install the resulting debug APK on an Android 14+ test phone. Join with the room code and unique observer name. Select a single application and choose BGMI. Whole-screen sharing is possible in the system picker. **Use a clean test phone with no private content.** The pilot cannot verify the chosen window. The audio filter uses com.pubg.imobile and game usage only. No microphone fallback is implemented. Stop via the ongoing notification or the app. A reconnect with the same name reclaims the same slot until the server restarts.

## Release status

Read ProCast-PRD.md before using real devices. This version has no public deployment, signed APK, tested live channel, guaranteed frame rate or proof of sponsor delivery. The JavaScript tests validate control logic. Chrome media playback, WebCodecs, Android capture, sustained performance and real network delivery require the hardware qualification plan. Icons are derived from Lucide under the included license.

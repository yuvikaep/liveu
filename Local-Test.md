# ProCast local test on macOS

Double-click Start-ProCast.command from the extracted folder, or run the following from Terminal in that folder.

```sh
zsh Start-ProCast.command
```

Requires Node.js 22, FFmpeg with libx264, and Google Chrome. Runtime packages are included. Keep Terminal open. Only 127.0.0.1:3180 is used. If Chrome does not open, use the private link printed in Terminal. A fresh session is created on each run. The launcher disables YouTube, disconnects other roles and keeps test scores in memory. Match data is left untouched.

1. Look for Local test and two moving patterns marked Test 1 and Test 2. The two generated 640×360 H.264 sources are silent and repeat every four seconds. They use the same WebSocket publisher protocol as the mobile client. All other slots have no signal.
2. Press Space to exchange Program and Preview. Select Fade and press Space again. Try the split-screen or PiP button.
3. Open Local output and choose Record program locally. Switch a few times, play a soundboard cue, then return to Local output and select Stop & save WebM. Play the download to check picture and audio.
4. Optional server test: choose Start server output with zero delay. A separate Chrome compositor and FFmpeg write program-*.flv in this folder. Stop output before exiting. On a slower machine this test can run below real time.
5. Press Control+C in Terminal to close the server.

To verify the patterns without opening a network port, run node local-test.js --verify. Run npm test for the simulated routing and scoring tests. These are separate from an actual browser session and Android field trial.

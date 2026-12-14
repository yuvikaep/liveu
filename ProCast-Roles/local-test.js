// Loopback launchers. Sending requires a separate explicit switcher action.
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { WebSocket } from "ws";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { localCredentials } from "./local-credentials.js";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const codeTest = process.argv.includes("--code-test");
const youtube = process.argv.includes("--youtube-test");
const iphone = process.argv.includes("--iphone");
if(iphone&&!youtube)throw Error("Use Test-iPhone-PUBG.command");
const field = process.argv.includes("--field");
const live = process.argv.includes("--live") || field;
const lane = process.argv.includes("--backup")
  ? "backup"
  : process.argv.includes("--primary")
    ? "primary"
    : "auto";
if (field && lane !== "auto")
  throw Error("Field tests use local encoding only");
if (live && youtube) throw Error("Choose a single output mode");
const port = codeTest ? "3184" : live ? "3183" : youtube ? "3182" : "3181";
const fps = 25;
function generate(pattern) {
  const encoded = execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      pattern,
      "-frames:v",
      "100",
      "-an",
      "-c:v",
      "libx264",
      "-profile:v",
      "baseline",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "ultrafast",
      "-tune",
      "zerolatency",
      "-crf",
      "24",
      "-x264-params",
      "aud=1:repeat-headers=1:keyint=25:scenecut=0",
      "-f",
      "h264",
      "pipe:1",
    ],
    { maxBuffer: 16000000 },
  );
  const marker = Buffer.from([0, 0, 0, 1, 9]);
  const offsets = [];
  for (
    let pos = encoded.indexOf(marker);
    pos >= 0;
    pos = encoded.indexOf(marker, pos + 5)
  )
    offsets.push(pos);
  assert.equal(offsets.length, 100, "Expected one H.264 access unit per frame");
  return offsets.map((pos, i) => {
    const frame = encoded.subarray(pos, offsets[i + 1] ?? encoded.length);
    const key = frame.includes(Buffer.from([0, 0, 1, 0x65]));
    return Buffer.concat([Buffer.from([key ? 1 : 2]), frame]);
  });
}
if (!live && !iphone && !codeTest) console.log("Preparing two moving H.264 test sources…");
const sources = live || iphone || codeTest
  ? []
  : ["testsrc2=size=640x360:rate=25", "testsrc=size=640x360:rate=25,hflip"].map(
      generate,
    );
for (let source of sources) {
  assert.equal(source.filter((b) => b[0] === 1).length, 4);
  assert.equal(source[0][0], 1);
}
if (process.argv.includes("--verify")) {
  for (let source of sources) {
    const sums = execFileSync(
      "ffmpeg",
      ["-v", "error", "-f", "h264", "-i", "pipe:0", "-f", "framemd5", "pipe:1"],
      { input: Buffer.concat(source.map((f) => f.subarray(1))) },
    )
      .toString()
      .trim()
      .split("\n")
      .filter((l) => !l.startsWith("#"))
      .map((l) => l.split(",").at(-1));
    assert.equal(sums.length, 100);
    assert(new Set(sums).size > 90);
  }
  console.log("Both test feeds decoded with 100 frames each.");
  process.exit(0);
}
const credentials=localCredentials(".procast-local",field?"field":live?"live":youtube?"youtube-test":"rehearsal");
const token=credentials.switcher, code=credentials.room;
Object.assign(process.env, {
  SWITCHER_TOKEN: token,
  STATS_TOKEN: credentials.stats,
  MEDIA_TOKEN: "",
  YOUTUBE_KEY: "",
  NVENC: "",
  ROOM_CODE: code,
  OBSERVER_REVIEW: "1",
  PROCAST_IPHONE:iphone?"1":"",
  PROCAST_CODE_TEST:codeTest?"1":"",
  DEMO_TOKEN: live || iphone || codeTest ? "" : randomBytes(24).toString("hex"),
  HOST: "127.0.0.1",
  PORT: port,
  PROCAST_LANE: lane,
  NODE_ENV: field
    ? "field"
    : live
      ? "studio-live"
      : youtube
        ? "youtube-test"
        : "rehearsal",
  CHROME_CHANNEL: "chrome",
});
const { hub, server, stop, wireless, remote, guests } =
  await import("./server.js");
hub.on("error", (e) => {
  console.error("Local server:", e.message);
  process.exit(1);
});
if (!server.listening) await once(server, "listening");
if (codeTest) {
  const host=wireless.addresses()[0];
  if (!host) throw Error("Connect the Mac to a network for the phone test");
  wireless.start(host);
  await once(wireless.server,'listening');
  console.log('Code-only local test endpoint: https://'+host+':'+wireless.port+'/api/join');
}
const base = "http://127.0.0.1:" + port;
let mirror="";
if(iphone){
  guests.start();
  try {await once(guests.server,"listening");}
  catch {console.error("Could not open private iPhone preview. Close other test windows and try again.");process.exit(1)}
  mirror=guests.info().local+"&mirror";
  console.log("Private Mac window capture • keep this tab open. No demo feeds.");
}
const clocks = [];
for (const [i, frames] of sources.entries()) {
  const socket = new WebSocket("ws://127.0.0.1:" + port + "/control");
  await once(socket, "open");
  socket.send(
    JSON.stringify([
      "source",
      token,
      "Test " + (i + 1),
      process.env.DEMO_TOKEN,
    ]),
  );
  await once(socket, "message");
  let count = 0;
  clocks.push(
    setInterval(() => {
      if (socket.readyState === 1 && socket.bufferedAmount < 1000000)
        socket.send(frames[count++ % frames.length]);
    }, 1000 / fps),
  );
}
const session = base + "/#local=" + token,
  scores = base + "/#local=" + process.env.STATS_TOKEN;
console.log(
  (field
    ? "Local field rehearsal · 50 slots · no broadcast. Start the timed encode from Output.\nPrivate switcher link:\n"
    : live
      ? "Encoder path: " +
        lane +
        " · YouTube Live studio • no signal sent. Choose + Sources, Preview and Take before opening YouTube Live. Closing Chrome leaves the full sender running. Use Finish after delay, or Ctrl+C for immediate stop.\nPrivate switcher link:\n"
      : youtube
        ? "YouTube test ready. Open Ads + Switcher > YouTube test. No signal sent yet. Ctrl+C stops the test.\nPrivate switcher link:\n"
        : "Local rehearsal only. Press Space to switch. Ctrl+C stops the test.\nIf Chrome does not open, use this private link:\n") +
    session +
    "\nPoints Table: " +
    scores,
);
if (process.platform === "darwin" && !process.env.PROCAST_NO_OPEN)
  spawn("open", ["-a", "Google Chrome", ...(iphone?[session,mirror]:[scores, session])]);
for (const sig of ["SIGINT", "SIGTERM"])
  process.once(sig, () => {
    clocks.forEach(clearInterval);
    stop("Local rehearsal ended");
    for (const client of hub.clients) client.terminate();
    wireless.stop();
    remote.stop();
    guests.stop();
    hub.close();
    server.close();
    setTimeout(() => process.exit(0), 5000).unref();
  });

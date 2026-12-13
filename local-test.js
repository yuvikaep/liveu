// Private two-feed rehearsal. No device access, no external streaming destination.
import { spawn, execFileSync } from "node:child_process";
import { randomInt, randomBytes } from "node:crypto";
import { once } from "node:events";
import { WebSocket } from "ws";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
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
console.log("Preparing two moving H.264 test sources…");
const sources = [
  "testsrc2=size=640x360:rate=25",
  "testsrc=size=640x360:rate=25,hflip",
].map(generate);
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
const token = randomBytes(24).toString("hex"),
  code = String(randomInt(100000, 1000000));
Object.assign(process.env, {
  DIRECTOR_TOKEN: token,
  STATS_TOKEN: "",
  MEDIA_TOKEN: "",
  YOUTUBE_KEY: "",
  NVENC: "",
  ROOM_CODE: code,
  HOST: "127.0.0.1",
  PORT: "3180",
  NODE_ENV: "rehearsal",
  CHROME_CHANNEL: "chrome",
});
const { hub, server, stop } = await import("./server.js");
hub.on("error", (e) => {
  console.error("Local server:", e.message);
  process.exit(1);
});
if (!server.listening) await once(server, "listening");
const base = "http://127.0.0.1:3180";
const clocks = [];
for (const [i, frames] of sources.entries()) {
  const socket = new WebSocket("ws://127.0.0.1:3180/control");
  await once(socket, "open");
  socket.send(JSON.stringify(["join", code, "Test " + (i + 1)]));
  await once(socket, "message");
  let count = 0;
  clocks.push(
    setInterval(() => {
      if (socket.readyState === 1 && socket.bufferedAmount < 1000000)
        socket.send(frames[count++ % frames.length]);
    }, 1000 / fps),
  );
}
const session = base + "/#local=" + token;
console.log(
  "Local rehearsal only. Press Space to switch. Ctrl+C stops the test.\nIf Chrome does not open, use this private link:\n" +
    session,
);
if (process.platform === "darwin")
  spawn("open", ["-a", "Google Chrome", session]);
for (const sig of ["SIGINT", "SIGTERM"])
  process.once(sig, () => {
    clocks.forEach(clearInterval);
    stop("Local rehearsal ended");
    for (const client of hub.clients) client.terminate();
    hub.close();
    server.close();
    setTimeout(() => process.exit(0), 5000).unref();
  });

// Off-network integration test. No HTTP listener, browser, real room, keys or RTMP.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright-core";
const root = process.cwd(),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "procast-encoder-"));
const saved = chromium.launch;
Object.assign(process.env, {
  NODE_ENV: "test",
  PROCAST_NO_LISTEN: "1",
  ROOM_CODE: "",
  YOUTUBE_KEY: "",
  NVENC: "",
  SWITCHER_TOKEN: "offline",
  STATS_TOKEN: "offlineStats",
});
const { hub, stop } = await import("./server.js");
class Client extends EventEmitter {
  constructor(key) {
    super();
    this.readyState = 1;
    this.messages = [];
    hub.emit("connection", this, {
      url: "/control",
      headers: {},
      socket: { remoteAddress: "test" },
    });
    this.action("auth", key);
  }
  action(...a) {
    this.emit("message", JSON.stringify(a), false);
  }
  send(data) {
    this.messages.push(JSON.parse(data));
  }
}
try {
  process.chdir(tmp);
  const clip = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=640x360:rate=30",
      "-f",
      "lavfi",
      "-i",
      "sine=sample_rate=48000",
      "-t",
      "3",
      "-c:v",
      "libvpx",
      "-deadline",
      "realtime",
      "-cpu-used",
      "8",
      "-c:a",
      "libopus",
      "-f",
      "webm",
      "pipe:1",
    ],
    { maxBuffer: 8000000 },
  );
  let key, engine;
  chromium.launch = async () => ({
    close: async () => {},
    newPage: async () => ({
      addInitScript: async (fn, k) => (key = k),
      goto: async () => {
        engine = new Client(key);
      },
    }),
  });
  const director = new Client("offline");
  director.action("stream", true, 1);
  await wait(100);
  assert(engine?.messages.some((m) => m.record));
  assert(
    director.messages.some(
      (m) => m.running && m.health.startsWith("Building delay"),
    ),
  );
  const stamp = Date.now();
  for (let offset = 0; offset < clip.length; offset += 65536)
    engine.emit("message", clip.subarray(offset, offset + 65536), true);
  director.action("finish");
  assert.equal(engine.messages.at(-1).seal, true);
  engine.action("sealed");
  assert(director.messages.at(-1).finishing);
  await wait(600);
  assert.equal(fs.readdirSync(tmp).length, 0, "early output");
  await wait(700);
  assert(Date.now() - stamp >= 1000);

  let validated = false;
  for (let i = 0; i < 60; i++) {
    await wait(150);
    const file = fs.readdirSync(tmp).find((x) => x.endsWith(".flv"));
    if (
      !file ||
      fs.statSync(file).size < 50000 ||
      director.messages.at(-1).running
    )
      continue;
    const probe = JSON.parse(
      execFileSync(
        "ffprobe",
        [
          "-v",
          "error",
          "-show_entries",
          "stream=codec_name,width,height,r_frame_rate,sample_rate:format=duration",
          "-of",
          "json",
          file,
        ],
        { encoding: "utf8" },
      ),
    );
    if (Number(probe.format.duration) < 2.8) continue;
    assert(
      probe.streams.some(
        (s) =>
          s.codec_name === "h264" &&
          s.width === 1920 &&
          s.height === 1080 &&
          s.r_frame_rate === "60/1",
      ),
    );
    assert(
      probe.streams.some(
        (s) => s.codec_name === "aac" && s.sample_rate === "48000",
      ),
    );
    assert.equal(director.messages.at(-1).running, false);
    console.log(
      "Synthetic WebM passed through server delay, FFmpeg and FLV probe at 1080p60 / AAC 48 kHz",
    );
    validated = true;
    break;
  }
  assert(validated, "Expected H.264, AAC and a full three second recording");
  const output = fs.readdirSync(tmp).find((x) => x.endsWith(".flv"));
  assert(output, "No FLV output");
  const duration = Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      output,
    ]),
  );
  assert(duration > 2.8, "Truncated recording");
  engine.emit("close");
  director.emit("close");
} finally {
  stop("End offline test");
  chromium.launch = saved;
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}

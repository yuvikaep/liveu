// Prove full-mode director handoff, backup and delayed stop with an isolated
// sender that only copies its input to a temporary file. No networking.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const field = process.argv.includes("--field"),
  paired = process.argv.includes("--backup");
const dual = process.argv.includes("--dual");
const saved = chromium.launch,
  root = process.cwd(),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "procast-handoff-"));
let stop;
try {
  process.chdir(tmp);
  fs.writeFileSync(
    "youtube-output",
    '#!/bin/sh\nread ignored <&3\necho sending >&2\nif [ "$1" = --backup ]; then cat > standby.flv; else cat > received.flv; fi\n',
    { mode: 0o700 },
  );
  Object.assign(process.env, {
    NODE_ENV: field ? "field" : "studio-live",
    PROCAST_LANE: paired ? "backup" : "auto",
    HOST: "127.0.0.1",
    PORT: "3183",
    PROCAST_NO_LISTEN: "1",
    ROOM_CODE: "545454",
    SWITCHER_TOKEN: "one",
    STATS_TOKEN: "two",
    YOUTUBE_KEY: "",
    DEMO_TOKEN: "",
    NVENC: "",
  });
  const server = await import("./server.js");
  stop = server.stop;
  class Client extends EventEmitter {
    constructor(...a) {
      super();
      this.readyState = 1;
      this.bufferedAmount = 0;
      server.hub.emit("connection", this, {
        url: "/control",
        headers: {},
        socket: { remoteAddress: "127.0.0.1" },
      });
      this.act(...a);
    }
    send(data) {
      if (!Buffer.isBuffer(data)) this.last = JSON.parse(data);
    }
    act(...a) {
      this.emit("message", JSON.stringify(a), false);
    }
    close() {
      this.readyState = 3;
      this.emit("close");
    }
  }
  const video = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=25",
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
    "-c:a",
    "libopus",
    "-f",
    "webm",
    "pipe:1",
  ]);
  let token, engine;
  chromium.launch = async () => ({
    close: async () => {},
    newPage: async () => ({
      addInitScript: async (fn, k) => (token = k),
      goto: async () => {
        engine = new Client("auth", token);
      },
    }),
  });
  const admin = new Client("auth", "one");
  const phone = new Client(
    "join",
    "545454",
    "observer",
    "67123510-9ab9-44ab-9ef9-122341231234",
    5,
  );
  admin.act("admit", admin.last.requests[0].id, true);
  phone.emit("message", Buffer.from([1, 22, 33]), true);
  admin.act("preview", 1);
  admin.act("decoded", 1);
  phone.act("health", { visible: true });
  admin.act("verifyPhone", 1, "observer");
  admin.act("take", 1);
  assert.equal(admin.last.state.program, 1);
  if (field) {
    admin.act(
      "youtube",
      "test-only-offline",
      "confirmed-live",
      0,
      "full",
      false,
    );
    assert.match(admin.last.error, /Access denied/);
    admin.act("fieldRun", 1);
    assert.match(admin.last.error, /duration/);
    admin.act("fieldRun", 4);
  } else {
    if (paired) {
      admin.act(
        "youtube",
        "test-only-offline",
        "confirmed-live",
        1,
        "full",
        true,
      );
      assert.match(admin.last.error, /paired encoder/);
    }
    admin.act(
      "youtube",
      "test-only-offline",
      "confirmed-live",
      1,
      dual ? "limited" : "full",
      dual,
    );
  }
  await wait(80);
  assert.equal(engine.last.record, true);
  admin.close();
  const next = new Client("auth", "one");
  assert.equal(next.last.running, true);
  assert.equal(next.last.names[1], "observer");
  next.act("decoded", 1);
  next.act("preview", 1);
  next.act("take", 1);
  assert.match(next.last.error, /compositor/);
  engine.act("decoded", 1);
  next.act("take", 1);
  assert.equal(next.last.state.program, 1);
  engine.emit("message", video.subarray(0, 100), true);
  if (field) {
    engine.act("cadence", 100, 2, 128.4);
    engine.act("picture", "recovering");
    assert.match(next.last.issue, /holding screen/);
    await wait(50);
    engine.act("picture", "video");
    assert(!next.last.issue.includes("holding screen"));
    for (let n = 0; n < 5; n++) {
      phone.emit("message", Buffer.from([1, 22, 33]), true);
      phone.act("health", { visible: true });
      await wait(450);
    }
  }
  next.act("finish");
  assert.equal(engine.last.seal, true);
  engine.emit("message", video.subarray(100), true);
  engine.act("sealed");
  await wait(600);
  assert(!fs.existsSync("received.flv"));
  for (let i = 0; i < 120 && next.last.running !== false; i++) await wait(100);
  if (field) {
    assert.match(next.last.health, /Field test ended/);
    const name = fs.readdirSync(tmp).find((n) => /^field-\d+\.csv$/.test(n));
    const [header, ...rows] = fs.readFileSync(name, "utf8").trim().split("\n");
    assert(header.startsWith("elapsed_s,connected,fresh_video"));
    assert(
      rows.some((row) => row.split(",").slice(1, 4).join(",") === "1,1,1"),
      rows.join("\n"),
    );
    assert(
      rows.every((row) => row.split(",").length === 17 && row.endsWith(",4")),
    );
    const summary = JSON.parse(fs.readFileSync(name.replace(/csv$/, "json")));
    assert.equal(summary.finishedCleanly, true);
    assert.equal(summary.reachedDuration, false);
    assert.equal(summary.peakFresh, 1);
    assert.deepEqual(summary.compositor, {
      draws: 100,
      gapsOver100ms: 2,
      maxGapMs: 128.4,
    });
    assert.equal(summary.automaticHolds, 1);
    assert(summary.automaticHoldMs >= 40);
    assert.equal(summary.samples, rows.length);
    assert(!fs.readdirSync(tmp).some((n) => n.endsWith(".flv")));
    console.log(
      "Short field fixture passed. Timed mode, broadcast lockout, aggregate CSV, clean finish, no retained video.",
    );
  } else {
    assert.match(next.last.health, /Delayed output finished/);
    const backup = fs.readdirSync(tmp).find((x) => x.startsWith("program-"));
    if (dual)
      assert.deepEqual(
        fs.readFileSync("standby.flv"),
        fs.readFileSync("received.flv"),
      );
    for (const file of [backup, paired ? "standby.flv" : "received.flv"]) {
      const info = execFileSync("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "v",
        "-show_entries",
        "stream=width,height,r_frame_rate",
        "-of",
        "csv=p=0",
        file,
      ])
        .toString()
        .trim();
      assert.equal(info, dual ? "1280,720,30/1" : "1920,1080,60/1");

      const frames = execFileSync("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "v",
        "-count_packets",
        "-show_entries",
        "stream=nb_read_packets",
        "-of",
        "csv=p=0",
        file,
      ]);
      assert(Number(frames) >= (dual ? 87 : 175), "incomplete tail " + frames);
    }
    console.log(
      (paired
        ? "Fixed backup 1080p60 · "
        : dual
          ? "Dual 720p30 · "
          : "Single 1080p60 · ") +
        "Director loss and handoff, compositor readiness, sealed last chunk, delay drain and local backup passed with file-only sink",
    );
  }
  next.close();
  engine.close();
  phone.close();
} finally {
  stop?.("Offline check finished");
  chromium.launch = saved;
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Use a synthetic FLV and in-memory sinks. No sender process or external connection.
import { Uplink } from "./uplink.js";
import { EventEmitter } from "node:events";
import { execFileSync } from "node:child_process";
import { Writable } from "node:stream";
import assert from "node:assert/strict";
const input = execFileSync(
  "ffmpeg",
  [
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
    "5",
    "-c:v",
    "libx264",
    "-g",
    "25",
    "-preset",
    "ultrafast",
    "-c:a",
    "aac",
    "-flvflags",
    "no_duration_filesize",
    "-f",
    "flv",
    "pipe:1",
  ],
  { maxBuffer: 4000000 },
);
let clock = 10,
  events = [],
  connections = [],
  ok;
class Sink extends EventEmitter {
  constructor() {
    super();
    this.stderr = new EventEmitter();
    this.output = [];
    this.stdin = new Writable({
      write: (data, enc, cb) => {
        this.output.push(data);
        cb();
      },
    });
    this.stdin.on("finish", () => {
      this.exitCode = 0;
      this.emit("close", 0);
    });
  }
  kill() {
    this.exitCode = 1;
    this.emit("close", 1);
  }
}
const uplink = new Uplink({
  clock: () => clock,
  key: "test-value",
  notify: (...a) => events.push(a),
  finished: (result) => (ok = result),
  connect: (_key, backup) => {
    assert.equal(backup, connections.length === 1);
    const c = new Sink();
    connections.push(c);
    return c;
  },
});
for (let idx = 0; idx < input.length; idx += 173) {
  uplink.push(input.subarray(idx, idx + 173));
  const c = connections.at(-1);
  if (!c) continue;
  if (!uplink.sending) c.stderr.emit("data", "sending");
  if (connections.length === 1 && idx > input.length / 4) {
    c.kill();
    clock += 2500;
  }
}
assert.equal(connections.length, 2);
assert.deepEqual(
  events.map((e) => e[0]),
  ["sending", "retry", "sending"],
);
uplink.end();
await new Promise((done) => setImmediate(done));
assert.equal(ok, true);
assert.equal(uplink.key, null);
const resumed = Buffer.concat(connections[1].output);
const decoded = execFileSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-xerror",
    "-i",
    "pipe:0",
    "-map",
    "0:v",
    "-map",
    "0:a",
    "-f",
    "framemd5",
    "pipe:1",
  ],
  { input: resumed },
).toString();
assert(decoded.split("\n").filter((r) => r.startsWith("0,")).length >= 25);
assert(decoded.split("\n").some((r) => r.startsWith("1,")));
const times = [];
const broken = new Uplink({
  clock: () => clock,
  key: "test-value",
  notify: (...a) => times.push(a),
  finished: (value) => (ok = value),
  connect: () => new Sink(),
});
for (let i = 0; i < 6; i++) {
  broken.push(i ? input.subarray(13) : input);
  broken.child.kill();
  clock += 9000;
}
assert.equal(ok, false);
assert.deepEqual(
  times.map((a) => a[2]),
  [1, 2, 4, 8, 8],
);
assert.equal(broken.dead, true);
console.log(
  "Backup endpoint selected after simulated uplink loss, decodable H.264/AAC restart, clean end and retry cap passed",
);

import { DelayQueue } from "./delay.js";
for (const seconds of [0, 1, 30, 180]) {
  let ms = 0;
  const q = new DelayQueue(seconds, () => ms, 8);
  const messages = [];
  const target = {
    write: (b) => {
      messages.push(b.toString());
      return true;
    },
  };
  assert(q.enqueue(Buffer.from("open")));
  assert.equal(q.flush(target), seconds === 0 ? 1 : 0);
  ms = 250;
  assert(q.enqueue(Buffer.from("end")));
  assert(!q.enqueue(Buffer.alloc(9)));
  if (seconds) {
    ms = 1000 * seconds - 1;
    assert.equal(q.flush(target), 0);
    ms++;
    target.writableNeedDrain = true;
    assert.equal(q.flush(target), 0);
    target.writableNeedDrain = false;
    assert.equal(q.flush(target), 1);
    assert.equal(q.remaining(-1), 1);
    ms += 249;
    assert.equal(q.flush(target), 0);
    ms++;
  }
  assert.equal(q.flush(target), 1);
  assert.deepEqual(messages, ["open", "end"]);
  assert.equal(q.bytes, 0);
}
console.log(
  "Virtual clock delay checks at 0, 1, 30 and 180 seconds, backpressure, tail and capacity passed",
);

// A dead primary must not take down the backup or redirect the primary retry onto it.
import { DualUplink } from "./uplink.js";
const targets = [],
  dualEvents = [];
let dualDone = null;
clock = 0;
const dual = new DualUplink({
  key: "offline-demo",
  clock: () => clock,
  connect: (_key, backup) => {
    const sink = new Sink();
    targets.push({ backup, sink });
    return sink;
  },
  notify: (event) => dualEvents.push(event),
  finished: (ok) => (dualDone = ok),
});
for (let i = 0; i < input.length; i += 512) {
  dual.push(input.subarray(i, i + 512));
  for (const t of targets) {
    if (!t.connected) {
      t.sink.stderr.emit("data", "sending");
      t.connected = true;
    }
  }
  if (targets.length === 2 && i > input.length / 4) {
    targets[0].sink.kill();
    assert.match(dual.warning, /Primary retry 1 · Backup sending/);
    clock += 2000;
  }
}
dual.end();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(dualDone, true);
assert.deepEqual(
  targets.map((t) => t.backup),
  [false, true, false],
);
assert(!dualEvents.includes("retry"));
const original = new Sink();
const single = new Uplink({
  key: "offline-demo",
  connect: () => original,
  notify: () => {},
  finished: () => {},
});
single.push(input);
assert.deepEqual(
  Buffer.concat(targets[1].sink.output),
  Buffer.concat(original.output),
);
single.close();
assert(dual.legs.every((l) => !l.key));
console.log(
  "Dual output · backup FLV byte-identical to uninterrupted sender through primary loss and reconnect",
);

import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import "./public/model.js";
const { initial, change, standings, overall } = globalThis.model;
const s = initial(),
  op = (...args) => change(s, args);
op("preview", 50);
op("take");
assert.equal(s.program, 50);
assert.equal(s.preview, 1);
assert.throws(() => op("preview", 51));
assert.throws(() => change(s, ["take"], "stats"));
assert.throws(() => change(s, ["vol", 60, 0], "media"));
change(s, ["vol", 60, 2], "media");
assert.equal(s.vol[2], 60);
assert.throws(() => op("archive"));
for (let i = 15; i > 0; i--)
  for (let j = 0; j < 4; j++) op("alive", false, i, j);
assert.deepEqual(
  s.teams.map((t) => t.place),
  Array.from({ length: 16 }, (_, i) => i + 1),
);
op("alive", true, 7, 3);
assert.equal(s.teams[0].place, 0);
assert.equal(s.teams[7].place, 0);
op("alive", false, 7, 3);
assert.equal(s.teams[7].place, 2);
op("kill", 1, 0, 0);
assert.equal(standings(s)[0].pts, 11);
op("archive");
assert.equal(overall(s)[0].pts, 11);
assert.equal(standings(s)[0].pts, 0);
change(s, ["ad", "Acme", 1], "media", 100);
change(s, ["ad", "", 0], "media", 8100);
assert.equal(s.log[0].end - s.log[0].start, 8000);
console.log(
  "Scoring, correction, archive, permissions, placement timing and switching passed",
);
Object.assign(process.env, {
  NODE_ENV: "test",
  ROOM_CODE: "123456",
  DIRECTOR_TOKEN: "director",
  STATS_TOKEN: "stats",
  MEDIA_TOKEN: "media",
});
const { hub } = await import("./server.js");
class Peer extends EventEmitter {
  constructor(...hello) {
    super();
    this.readyState = 1;
    this.bufferedAmount = 0;
    this.events = [];
    hub.emit("connection", this, {
      url: "/control",
      headers: {},
      socket: { remoteAddress: "test" },
    });
    this.action(...hello);
  }
  send(v) {
    this.events.push(Buffer.isBuffer(v) ? v : JSON.parse(v));
  }
  action(...v) {
    this.emit("message", Buffer.from(JSON.stringify(v)), false);
  }
  video() {
    this.emit("message", Buffer.from([1, 22, 33]), true);
  }
  close() {
    this.readyState = 3;
    this.emit("close");
  }
}
let admin = new Peer("auth", "director"),
  stats = new Peer("auth", "stats"),
  bad = new Peer("join", "bad", "x");
assert.equal(bad.readyState, 3);
stats.action("take");
assert.equal(stats.events.at(-1).error, "Access denied");
let phones = Array.from(
  { length: 50 },
  (_, i) => new Peer("join", "123456", "test" + i),
);
assert.equal(phones[49].slot, 50);
assert.equal(new Peer("join", "123456", "extra").readyState, 3);
admin.action("watch", 4);
phones.forEach((w) => w.video());
assert.deepEqual(
  admin.events.filter(Buffer.isBuffer).map((a) => a[0]),
  [1, 2, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50],
);
admin.action("preview", 50);
assert.equal(phones[49].high, true);
assert.equal(phones[1].high, false);
admin.action("take");
assert.equal(admin.events.at(-1).state.program, 50);
phones[49].close();
assert.equal(admin.events.at(-1).names[50], undefined);
phones[49] = new Peer("join", "123456", "test49");
assert.equal(phones[49].slot, 50);
for (let w of [admin, stats, ...phones]) w.close();
console.log(
  "50 mock sockets, access control, routing, quality signalling and reconnect passed",
);

import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import "./public/model.js";
const { initial, change, standings, overall } = globalThis.model;
const s = initial(),
  op = (...args) =>
    change(
      s,
      args,
      ["preview", "take"].includes(args[0]) ? "switcher" : "stats",
    );
op("preview", 50);
op("take");
assert.equal(s.program, 50);
assert.equal(s.preview, 1);
assert.throws(() => op("preview", 51));
assert.throws(() => change(s, ["take"], "stats"));
assert.throws(() => change(s, ["vol", 60, 0], "media"));
change(s, ["vol", 60, 2], "switcher");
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
const go = (...a) => change(s, a, "switcher");
assert.equal(s.presets.length, 10);
for (let i = 0; i < 10; i++) {
  let p = {
    ...s.presets[i],
    name: "Brand " + i,
    assets: [
      "a".repeat(40) + ".png",
      "b".repeat(40) + ".webp",
      "c".repeat(40) + ".mp4",
    ],
  };
  go("preset", p, i);
}
assert.equal(s.sponsor, "");
assert.throws(() => go("alive", false, 1, 1));
assert.throws(() => go("graphic", 1));
assert.throws(() => go("reset"));
for (let action of [
  ["show", 0, 0, 1],
  ["preset", s.presets[1], 1],
  ["hide", 0],
  ["preview", 1],
  ["take"],
])
  assert.throws(() => change(s, action, "stats"));
assert.throws(() => go("preset", { ...s.presets[2], name: "Brand 1" }, 2));
assert.throws(() => go("show", 0, 1, 0));
change(s, ["show", 0, 1, 1], "switcher", 100);
assert.equal(s.creative, "b".repeat(40) + ".webp");
assert.throws(() => go("preset", s.presets[0], 0));
change(s, ["hide", 100], "switcher", 8100);
assert.equal(s.log[0].end - s.log[0].start, 8000);
go("show", 3, 2, 1);
const stamp = s.started;
go("show", 4, 0, 1);
change(s, ["hide", stamp], "engine");
assert.equal(s.sponsor, "Brand 4");
assert.equal(s.creative, "a".repeat(40) + ".png");
assert.throws(
  () => op("roster", ["GOG", "Mike", "Arun", "Priya", "Dheeraj"], 0),
  /locked/,
);
op("roster", ["Orion", "Mike", "Arun", "Priya", "Dheeraj"], 0);
assert.equal(s.teams[0].players[0].name, "Mike");
assert.equal(s.history[0][0].id, s.teams[0].id);
console.log(
  "Scoring, correction, archive, permissions, placement timing and switching passed",
);
Object.assign(process.env, {
  NODE_ENV: "test",
  ROOM_CODE: "123456",
  SWITCHER_TOKEN: "director",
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
for (const peer of [stats, admin]) {
  peer.action("youtube", "test-test-test-test", "nonpublic");
  assert.equal(peer.events.at(-1).error, "Access denied");
  assert(!JSON.stringify(peer.events).includes("test-test-test-test"));
}
stats.action("take");
assert.equal(stats.events.at(-1).error, "Access denied");
admin.action("kill", 1, 0, 0);
assert.equal(admin.events.at(-1).error, "Access denied");
stats.action("stream", true, 0);
assert.equal(stats.events.at(-1).error, "Access denied");
const scorePacket = ["score", "0000000000000001", 0, ["kill", 1, 2, 0]];
stats.action(...scorePacket);
stats.action(...scorePacket);
assert.equal(stats.events.at(-1).duplicate, true);
stats.action("score", "0000000000000002", 0, ["kill", 1, 2, 0]);
assert.match(stats.events.at(-1).error, /changed/);
assert.equal(admin.events.at(-1).state.teams[2].players[0].k, 1);
admin.action(
  "preset",
  { name: "Supernova", format: 0, assets: ["", "", ""], version: 0 },
  9,
);
admin.action("show", 9, 0, 1);
assert.equal(stats.events.at(-1).state.sponsor, "Supernova");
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
assert.equal(stats.events.filter(Buffer.isBuffer).length, 0);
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

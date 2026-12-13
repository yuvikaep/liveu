import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import "./public/model.js";
import { printLayout } from "./report.js";
const { change, initial } = globalThis.model,
  { exposureMeter, creditExposure, sponsorReport } = globalThis.metrics;
const score = initial(),
  stats = (...a) => change(score, a, "stats");
for (let i = 0; i < 3; i++) stats("alive", false, 0, i);
stats("eliminate", 4, 0, 3);
const id = score.undo.id;
assert.equal(score.teams[0].place, 16);
assert.equal(score.teams[1].players[0].k, 1);
assert.equal(score.kills[0].victim, "Orion 4");
assert.throws(() => stats("eliminate", 4, 0, 3));
assert.throws(() => stats("undo", id - 1));
stats("undo", id);
assert.equal(score.teams[0].place, 0);
assert.equal(score.teams[0].players[3].alive, true);
assert.equal(score.teams[1].players[0].k, 0);
assert.deepEqual(score.kills, []);
assert.throws(() => stats("eliminate", 0, 0, 3));
assert.throws(() => change(score, ["eliminate", 4, 0, 3], "switcher"));
stats("roster", ["Team", "a", "b", "c", "d"], 0, "a".repeat(40) + ".jpg");
assert.throws(() =>
  stats("roster", ["Team", "a", "b", "c", "d"], 0, "../logo"),
);
assert.throws(() => stats("rotate", 5));
change(score, [
  "preset",
  { name: "<script>x</script>", format: 0, version: 0, assets: ["", "", ""] },
  0,
]);
change(score, ["show", 0, 0, 1], "switcher", 1000);
const sample = exposureMeter((...args) => creditExposure(score, ...args, 3000));
for (let t = 0; t <= 1000; t += 20) sample(1000, t);
sample(1000, 1800);
change(score, ["hide", 1000], "switcher", 3000);
sample(0, 1900);
assert.deepEqual(sponsorReport(score).summary[1], [
  "<script>x</script>",
  1,
  1,
  "2.00",
  "1.00",
]);
assert(!printLayout(score).includes("<script>"));
assert.match(printLayout(score), /&lt;script&gt;/);
assert.equal(creditExposure(score, 1000, 5000, 2), undefined);
console.log(
  "Paired scoring, undo, logo validation, exposure gaps, late draws and report escaping passed",
);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "procast-v3-")),
  root = process.cwd();
try {
  process.chdir(tmp);
  Object.assign(process.env, {
    NODE_ENV: "studio-live",
    HOST: "127.0.0.1",
    PORT: "3183",
    ROOM_CODE: "918273",
    SWITCHER_TOKEN: "studio",
    STATS_TOKEN: "score",
    DEMO_TOKEN: "",
    YOUTUBE_KEY: "",
    PROCAST_NO_LISTEN: "1",
  });
  const { hub } = await import("./server.js");
  class Peer extends EventEmitter {
    constructor(...a) {
      super();
      this.readyState = 1;
      this.bufferedAmount = 0;
      this.inbox = [];
      hub.emit("connection", this, {
        url: "/control",
        headers: {},
        socket: { remoteAddress: "127.0.0.1" },
      });
      this.act(...a);
    }
    send(v) {
      const m = Buffer.isBuffer(v) ? v : JSON.parse(v);
      this.inbox.push(m);
      if (m.state) this.state = m.state;
    }
    act(...a) {
      this.emit("message", Buffer.from(JSON.stringify(a)), false);
    }
    packet(kind = 1) {
      this.emit("message", Buffer.from([kind, 7, 8]), true);
    }
    close() {
      if (this.readyState !== 3) {
        this.readyState = 3;
        this.emit("close");
      }
    }
    get last() {
      return this.inbox.at(-1);
    }
  }
  const admin = new Peer("auth", "studio"),
    operator = new Peer("auth", "score");
  assert.equal(admin.last.live, true);
  assert.equal(admin.state.slate, true);
  assert.equal(admin.last.roomCode, "918273");
  assert(!operator.last.roomCode);
  const link = admin.last.link;
  operator.act("youtube", "invalid", "confirmed-live", 0);
  assert.equal(operator.last.error, "Access denied");
  admin.act("stream", true, 0);
  assert.match(admin.last.error, /panel/);
  admin.act("youtube", "example-example", "nonpublic", 0);
  assert.match(admin.last.error, /visibility/);
  admin.act("youtube", "example-example", "confirmed-live", 0);
  assert.match(admin.last.error, /Program/);
  const uuid = randomUUID(),
    hello = ["join", "918273", "A", uuid, 5];
  const denied = new Peer("join", "918273", "B", randomUUID(), 5);
  assert.equal(denied.last.pending, true);
  const req = admin.last.requests[0].id;
  operator.act("admit", req, true);
  assert.equal(operator.last.error, "Access denied");
  admin.act("admit", req, false);
  assert.equal(denied.readyState, 3);
  const phone = new Peer(...hello);
  assert.equal(phone.last.pending, true);
  admin.act("admit", admin.last.requests[0].id, true);
  assert.equal(phone.slot, 1);
  assert.equal(phone.high, false);
  admin.act("preview", 1);
  assert.equal(phone.high, true);
  admin.act("take");
  assert.match(admin.last.error, /no recent video/);
  phone.packet(2);
  admin.act("decoded", 1);
  admin.act("take", 1);
  assert.match(admin.last.error, /decoded/);
  phone.packet();
  admin.act("take", 1);
  assert.match(admin.last.error, /decoded/);
  admin.act("decoded", 1);
  admin.act("take", 1);
  assert.match(admin.last.error, /BGMI/);
  phone.act("health", { visible: true, battery: 78 });
  admin.act("verifyPhone", 1, "A");
  admin.act("take", 2);
  assert.match(admin.last.error, /changed/);
  admin.act("take", 1);
  assert.equal(admin.state.program, 1);
  phone.packet(3);
  assert(Buffer.isBuffer(admin.last));
  assert(!operator.inbox.some(Buffer.isBuffer));
  const clip = new Peer("source", "studio", "Replay", link);
  assert.equal(clip.slot, 2);
  const invalid = new Peer("source", "score", "Bad", link);
  assert.equal(invalid.readyState, 3);
  clip.packet();
  admin.act("decoded", 2);
  admin.act("preview", 2);
  admin.act("layout", 2);
  admin.act("secondary", 2);
  assert.equal(clip.high, true);
  admin.act("preview", 1);
  assert.equal(admin.state.secondary, 2);
  assert.equal(admin.state.layout, 2);
  admin.act("watch", 4);
  clip.packet();
  assert.equal(admin.last[0], 2);
  admin.act("remove", 2, "Replay");
  assert.equal(clip.readyState, 3);
  phone.close();
  const impostor = new Peer("join", "918273", "A", randomUUID(), 5);
  assert.equal(impostor.readyState, 3);
  const reconnect = new Peer(...hello);
  assert.equal(reconnect.slot, 1);
  assert.equal(admin.state.slate, true);
  reconnect.packet();
  admin.act("preview", 1);
  admin.act("decoded", 1);
  reconnect.act("health", { visible: true });
  admin.act("verifyPhone", 1, "A");
  admin.act("take", 1);
  for (let i = 0; i < 2; i++)
    admin.act(
      "preset",
      { name: "Brand " + i, format: 0, version: 0, assets: ["", "", ""] },
      i,
    );
  admin.act("rotate", 5);
  assert.equal(admin.last.rotation, true);
  assert.equal(admin.state.sponsor, "Brand 0");
  admin.act("slate", true);
  assert(admin.state.slate);
  assert.equal(admin.state.sponsor, "");
  assert.equal(admin.state.layout, 0);
  assert(!admin.inbox.filter((m) => "rotation" in m).at(-1).rotation);
  reconnect.act("health", { visible: false });
  admin.act("slate", false);
  assert.match(admin.last.error, /recent/);
  reconnect.act("health", { visible: true });
  reconnect.packet();
  admin.act("slate", false);
  assert.match(admin.last.error, /decoded/);
  admin.act("decoded", 1);
  reconnect.act("health", { visible: true });
  admin.act("preview", 1);
  admin.act("verifyPhone", 1, "A");
  admin.act("slate", false);
  admin.act("show", 1, 2, 1);
  assert.match(admin.last.error, /local-only/);
  admin.act("rotate", 5);
  admin.act("show", 1, 0, 1);
  assert.equal(admin.state.sponsor, "Brand 1");
  assert.equal(
    admin.inbox.filter((m) => "rotation" in m).at(-1).rotation,
    false,
  );
  assert(!fs.existsSync("match.json"));
  assert(fs.existsSync("live-match.json"));
  const persisted = fs.readFileSync("live-match.json", "utf8");
  assert(!persisted.includes(uuid));
  assert(!persisted.includes("example-example"));
  admin.close();
  operator.close();
  reconnect.close();
  console.log(
    "Live mode isolation, approval, source ownership, stale take, pin, reconnect, rotation and output guards passed",
  );
} finally {
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}

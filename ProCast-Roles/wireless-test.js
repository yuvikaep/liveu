import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID, X509Certificate } from "node:crypto";
import assert from "node:assert/strict";
import { createSecureContext } from "node:tls";
import { credentials, parseVitals } from "./wireless.js";
Object.assign(process.env, {
  PROCAST_NO_LISTEN: "1",
  NODE_ENV: "test",
  ROOM_CODE: "101010",
  OBSERVER_REVIEW: "1",
  SWITCHER_TOKEN: "switch",
  STATS_TOKEN: "stats",
  YOUTUBE_KEY: "",
});
const { hub, readPhones, wireless } = await import("./server.js");
class Client extends EventEmitter {
  constructor(lan, ...hello) {
    super();
    this.events = [];
    this.readyState = 1;
    this.bufferedAmount = 0;
    hub.emit("connection", this, {
      url: "/control",
      headers: {},
      observerOnly: lan,
      socket: { remoteAddress: lan ? "192.168.1.10" : "127.0.0.1" },
    });
    this.action(...hello);
  }
  send(packet) {
    this.events.push(Buffer.isBuffer(packet) ? packet : JSON.parse(packet));
  }
  get last() {
    return this.events.at(-1);
  }
  action(...a) {
    this.emit("message", Buffer.from(JSON.stringify(a)), false);
  }
  frame(type = 1) {
    this.emit("message", Buffer.from([type, 0, 0, 0, 1, 101, 9]), true);
  }
  close(code, reason) {
    this.closeCode = code;
    this.closeReason = reason;
    if (this.readyState === 1) {
      this.readyState = 3;
      this.emit("close");
    }
  }
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "pc5-"));
try {
  const id = credentials(temp);
  createSecureContext(id);
  assert.equal(id.pin.length, 24);
  assert.equal(id.pin, credentials(temp).pin);
  assert.equal(
    new X509Certificate(id.cert).fingerprint256
      .replaceAll(":", "")
      .slice(0, 24),
    id.pin,
  );
  assert.equal(fs.statSync(path.join(temp, "identity.pem")).mode & 0o077, 0);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
assert.throws(() => wireless.start("0.0.0.0"));
assert.equal(parseVitals({ battery: 220, visible: true }).battery, null);
assert.equal(
  parseVitals({ network: "<script>", visible: true }).network,
  "Unknown",
);
const director = new Client(false, "auth", "switch"),
  stats = new Client(false, "auth", "stats");
assert(!stats.last.wifi);
for (const hello of [
  ["auth", "switch"],
  ["auth", "stats"],
  ["source", "switch", "Replay", director.last.link],
  ["join", "101010", "A", randomUUID(), 4],
]) {
  assert.equal(new Client(true, ...hello).readyState, 3);
}
stats.action("wifi", false);
assert.equal(stats.last.error, "Access denied");
const phones = [1, 2].map((i) => {
  const f = new Client(true, "join", "101010", "Phone " + i, randomUUID(), 5);
  assert(f.last.pending);
  const id = director.last.requests[0].id;
  director.action("admit", id, true);
  assert.equal(f.slot, i + 2);
  f.action("health", {
    battery: 10 * i,
    charging: true,
    temp: 350,
    visible: true,
    network: "Wi-Fi",
    profile: "360p15",
    audio: false,
    queue: 500,
  });
  return f;
});
const [phone, other] = phones;
const duplicate = new Client(true, "join", "101010", phone.name, phone.identity, 5);
assert.equal(duplicate.closeCode, 4010, "An old live socket asks the same installation to retry");
assert.equal(phone.readyState, 1, "Retry must not evict the original feed");
director.action("preview", 3);
phone.frame();
director.action("decoded", 3);
director.action("take", 3);
assert.match(director.last.error, /BGMI/);
stats.action("verifyPhone", 3, "Phone 1");
assert.equal(stats.last.error, "Access denied");
director.action("verifyPhone", 4, "Phone 2");
assert.match(director.last.error, /Preview/);
director.action("verifyPhone", 3, "Phone 1");
assert.equal(phone.last.verified, true);
director.action("take", 3);
assert.equal(director.last.state.program, 3);
const health = readPhones(Date.now() + 1000);
assert.equal(health[3].battery, 10);
assert.equal(health[4].battery, 20);
assert.equal(health[3].fps, 1);
assert.equal(health[3].transport, "Wi-Fi");
assert.equal(health[4].verified, false);
phone.frame(3);
assert(Buffer.isBuffer(director.last));
phone.action("health", { visible: false });
assert(director.events.filter((x) => x.state).at(-1).state.slate);
assert(phone.needsReview);
const count = director.events.length;
phone.frame();
assert.equal(director.events.length, count);
phone.action("health", { visible: true });
phone.frame();
director.action("decoded", 3);
director.action("slate", false);
assert.match(director.last.error, /BGMI/);
assert.equal(
  stats.events.some(
    (x) => x.requests || x.wifi || x.vitals || Buffer.isBuffer(x),
  ),
  false,
);
for (const f of [...phones, director, stats]) f.close();
console.log(
  "TLS identity, LAN role isolation, two simulated V5 observers, health, hidden-app cover and review gates passed",
);

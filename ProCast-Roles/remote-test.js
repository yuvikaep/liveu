// Run an encrypted observer connection over paired memory streams. No live IP or account required.
import { EventEmitter, once } from "node:events";
import { Duplex } from "node:stream";
import { randomUUID } from "node:crypto";
import tls from "node:tls";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { remoteAddresses, acceptsRemote, tunnelIP } from "./wireless.js";
Object.assign(process.env, {
  PROCAST_NO_LISTEN: "1",
  NODE_ENV: "test",
  ROOM_CODE: "001234",
  OBSERVER_REVIEW: "1",
  SWITCHER_TOKEN: "switch",
  STATS_TOKEN: "stats",
  YOUTUBE_KEY: "",
  PORT: "3181",
});
const { hub, remote, wireless, readPhones } = await import("./server.js");
const addr = "100.75.1.7",
  phone = "100.92.1.2";
const entry = (address) => ({ address, family: "IPv4", internal: false });
assert.deepEqual(
  remoteAddresses({
    en0: [entry(phone)],
    utun4: [entry(addr), entry("172.16.0.1")],
    utun5: [entry("100.128.1.1")],
  }),
  [addr],
);
for (const ip of [
  "0.0.0.0",
  "127.0.0.1",
  "100.63.0.1",
  "100.128.0.0",
  "100.64.256.1",
  "100.64.1.1:3281",
  "100.64.1.1\n",
])
  assert(!tunnelIP(ip));
assert(tunnelIP("100.64.0.0") && tunnelIP("100.127.255.255"));
class Operator extends EventEmitter {
  constructor(token) {
    super();
    this.events = [];
    this.readyState = 1;
    this.bufferedAmount = 0;
    hub.emit("connection", this, {
      url: "/control",
      headers: {},
      socket: { remoteAddress: "127.0.0.1" },
    });
    this.act("auth", token);
  }
  send(data) {
    this.events.push(Buffer.isBuffer(data) ? data : JSON.parse(data));
  }
  get last() {
    return this.events.at(-1);
  }
  act(...args) {
    this.emit("message", Buffer.from(JSON.stringify(args)), false);
  }
}
const root = process.cwd(),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pc51-"));
process.chdir(tmp);
const director = new Operator("switch"),
  stats = new Operator("stats");
remote.addresses = () => [addr];
const listen = tls.Server.prototype.listen;
tls.Server.prototype.listen = function (port, ip, cb) {
  assert.equal(port, 3281);
  assert.equal(ip, addr);
  cb();
  return this;
};
const valid = (token, ip = phone) =>
  acceptsRemote(
    { socket: { remoteAddress: ip }, headers: { "x-procast-invite": token } },
    remote.token,
  );
const ends = [];
async function open(token) {
  const link = (other) =>
    new Duplex({
      read() {},
      write(chunk, enc, cb) {
        other().push(chunk);
        cb();
      },
      final(cb) {
        other().push(null);
        cb();
      },
    });
  const a = link(() => b),
    b = link(() => a);
  b.remoteAddress = phone;
  ends.push(a, b);
  remote.server.prependOnceListener("secureConnection", (socket) =>
    Object.defineProperty(socket, "remoteAddress", { value: phone }),
  );
  remote.server.emit("connection", b);
  const ssl = tls.connect({ socket: a, rejectUnauthorized: false });
  await once(ssl, "secureConnect");
  assert.equal(
    ssl.getPeerCertificate().fingerprint256.replaceAll(":", "").slice(0, 24),
    remote.info().pin,
  );
  const w = new WebSocket("wss://" + addr + ":3281/control", {
    createConnection: () => ssl,
    headers: { "X-ProCast-Invite": token },
    perMessageDeflate: false,
  });
  await once(w, "open");
  return w;
}
try {
  assert(!stats.last.remoteInput);
  for (const op of ["networks", "remote"]) {
    stats.act(op, addr);
    assert.equal(stats.last.error, "Access denied");
  }
  director.act("remote", "0.0.0.0");
  assert(!remote.host);
  director.act("remote", addr);
  const token = director.last.remoteInput.token;
  assert.match(token, /^[0-9a-f]{32}$/);
  assert(
    valid(token) &&
      !valid("f".repeat(32)) &&
      !valid(undefined) &&
      !valid(token, "10.0.0.1"),
  );
  assert(!wireless.host);
  const bad = await open(token);
  bad.send(JSON.stringify(["auth", "switch"]));
  assert.equal((await once(bad, "close"))[0], 4003);
  const client = await open(token);
  const hello = ["join", "001234", "Mobile 1", randomUUID(), 5];
  client.send(JSON.stringify(hello));
  assert(JSON.parse((await once(client, "message"))[0]).pending);
  assert(director.last.requests[0].remote);
  director.act("admit", director.last.requests[0].id, true);
  const { slot, verified } = JSON.parse((await once(client, "message"))[0]);
  assert.equal(verified, false);
  client.send(JSON.stringify(["health", { visible: true, network: "Mobile" }]));
  await new Promise((resolve) => setImmediate(resolve));
  const health = readPhones()[slot];
  assert.equal(health.network, "Mobile");
  assert.equal(health.transport, "Remote");
  director.act("preview", slot);
  const frame = Buffer.from([1, 0, 0, 0, 1, 101, 10]);
  client.send(frame);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(director.last, Buffer.concat([Buffer.from([slot]), frame]));
  assert(!stats.events.some(Buffer.isBuffer));
  director.act("decoded", slot);
  director.act("take", slot);
  assert.match(director.last.error, /BGMI/);
  director.act("verifyPhone", slot, "Mobile 1");
  director.act("take", slot);
  assert.equal(director.last.state.program, slot);
  const retry = await open(token);
  retry.send(JSON.stringify(hello));
  assert.equal((await once(retry, "close"))[0], 4010);
  director.act("remote", false);
  assert(!remote.host && !remote.info().token && !valid(token));
  director.act("remote", addr);
  assert(remote.info().token && !valid(token));
  assert(!JSON.stringify(stats.events).includes(token));
  console.log(
    "Remote TLS and WebSocket pairing, mobile telemetry, role isolation, retry and invite rotation passed",
  );
} finally {
  tls.Server.prototype.listen = listen;
  for (const stream of ends) stream.destroy();
  remote.stop();
  director.emit("close");
  stats.emit("close");
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}

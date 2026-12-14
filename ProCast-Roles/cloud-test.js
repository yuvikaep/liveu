// HTTP upgrades, masked WS frames and media run over duplex streams. No network permissions needed.
import { duplexPair } from "node:stream";
import { once } from "node:events";
import { randomUUID, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import http from "node:http";
import WebSocket from "ws";
import { createRelay } from "./cloud/server.js";
import { CloudLinks } from "./cloud/bridge.js";
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, host, done) {
  done();
  return this;
};
const root = process.cwd(),
  dir = mkdtempSync(tmpdir() + "/procast-load-");
process.chdir(dir);
const origin = "https://join.example.org",
  secret = randomBytes(32).toString("hex");
Object.assign(process.env, {
  NODE_ENV: "studio-live",
  HOST: "127.0.0.1",
  PORT: "3183",
  PROCAST_NO_LISTEN: "1",
  SWITCHER_TOKEN: "operator",
  STATS_TOKEN: "score",
  ROOM_CODE: "123456",
  DEMO_TOKEN: "",
  YOUTUBE_KEY: "",
});
const { guests, server, readPhones } = await import("./server.js");
const cloud = [createRelay(secret, origin), createRelay(secret, origin)];
guests.start();
http.Server.prototype.listen = listen;
function dial(server, path, options = {}) {
  return new WebSocket("ws://localhost" + path, {
    ...options,
    perMessageDeflate: false,
    createConnection() {
      const [a, b] = duplexPair();
      for (const s of [a, b]) {
        s.setTimeout = s.setNoDelay = s.setKeepAlive = () => s;
        s.destroySoon = () => s.end();
      }
      a.once("close", () => b.destroy());
      b.once("close", () => a.destroy());
      server.emit("connection", b);
      return a;
    },
  });
}
async function until(test, name) {
  for (let i = 0; i < 500; i++) {
    if (test()) return;
    await wait(10);
  }
  throw Error("Timeout: " + name);
}
const links = (guests.cloud = new CloudLinks(
  guests,
  {
    origin,
    primary: "https://a.example.org",
    backup: "https://b.example.org",
    secret,
  },
  (url, opts) =>
    dial(cloud[url.startsWith("wss://a.") ? 0 : 1].server, "/studio", opts),
));
const admin = dial(server, "/control");
const act = (...args) => admin.send(JSON.stringify(args));
let requests = [],
  names = {},
  program,
  errors = [],
  packets = 0;
admin.on("message", (d, b) => {
  if (b) {
    packets++;
    return;
  }
  const m = JSON.parse(d);
  if (m.requests) requests = m.requests;
  if (m.names) names = m.names;
  if (m.error) errors.push(m.error);
  if (m.state) program = m.state;
});
const phones = [];
async function join(node, index, identity=randomUUID()) {
  const w = dial(
    cloud[node].server,
    "/control",
    index % 2 ? { origin } : { headers: { "x-procast-invite": guests.token } },
  );
  phones.push(w);
  w.clientIdentity=identity;
  w.on("message", (d) => Object.assign(w, JSON.parse(d)));
  await once(w, "open");
  w.send(
    JSON.stringify([
      "join",
      guests.token,
      "Phone" + index,
      w.clientIdentity,
      5,
      "screen",
      "bgmi",
    ]),
  );
  return w;
}
try {
  links.start();
  await once(admin, "open");
  act("auth", "operator");
  await until(
    () =>
      cloud.every((c) => c.relayReady()) && guests.info().relays.every(Boolean),
    "two active links",
  );
  assert(cloud.every(c=>c.roomCode==='123456'),'Studio code registered on both relays');
  const req=new (await import('node:events')).EventEmitter();
  Object.assign(req,{url:'/api/join',method:'POST',headers:{},socket:{remoteAddress:'test'}});
  let resolved;
  const res={writeHead(status){assert.equal(status,200);return this},end(data){resolved=JSON.parse(data)}};
  cloud[0].server.emit('request',req,res);req.emit('data','{"code":"123456"}');req.emit('end');
  assert.equal(resolved.invite,origin+'/#'+guests.token);
  const bad = dial(cloud[0].server, "/control", { origin });
  await once(bad, "open");
  bad.send('["join","wrong"]');
  assert.equal((await once(bad, "close"))[0], 4003);
  await Promise.all(Array.from({ length: 50 }, (_, i) => join(0, i)));
  await until(() => requests.length === 50, "50 pending");
  for (const r of requests) act("admit", r.id, true);
  await until(
    () => phones.every((w) => w.slot) && Object.keys(names).length === 50,
    "50 admissions",
  );
  const frame = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=640x360:rate=15",
    "-frames:v",
    "1",
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-f",
    "h264",
    "pipe:1",
  ]);
  const key = Buffer.concat([Buffer.from([129, 0, 0, 0, 0]), frame]);
  const health = JSON.stringify([
    "health",
    { visible: true, profile: "360p15" },
  ]);
  for (const w of phones) w.send(health);
  const start = Date.now();
  for (let n = 0; n < 30; n++) {
    const stamped = Buffer.from(key);
    stamped.writeUInt32LE(Math.round((n * 1000) / 15), 1);
    for (const w of phones) w.send(stamped);
    await wait(Math.max(0, start + ((n + 1) * 1000) / 15 - Date.now()));
  }
  await until(() => packets >= 300, "10 visible feeds");
  const vitals = readPhones();
  assert.equal(Object.keys(vitals).length, 50);
  assert(
    Object.values(vitals).every(
      (v) => v.age !== null && v.age < 1500 && v.pacing && !v.pacing.resets,
    ),
  );
  console.log(
    "50 WS clients, 1500 H.264 packets, " +
      ((key.length * 1500) / 1e6).toFixed(1) +
      " MB offered in " +
      (Date.now() - start) +
      " ms, " +
      packets +
      " routed to monitor",
  );
  act("preview", 1);
  act("decoded", 1);
  act("verifyPhone", 1, names[1]);
  act("take", 1);
  await until(() => program.program === 1, "take");
  mkdirSync("sponsor-assets");
  const file = "b".repeat(40) + ".mp4";
  writeFileSync("sponsor-assets/" + file, "fixture");
  act(
    "preset",
    { name: "Interval", version: 0, format: 2, assets: ["", "", file] },
    0,
  );
  act("show", 0, 2, 1);
  await until(() => errors.length, "confirmation gate");
  assert.match(errors.shift(), /Confirm/);
  act("show", 0, 2, 1, "cleared-program-clip");
  await until(() => program.creative === file, "cleared full screen");
  act("hide", program.started);
  await until(() => !program.sponsor, "return");
  const first=phones[0], identity=first.clientIdentity, oldSlot=first.slot;
  first.terminate();await until(()=>!Object.values(names).includes('Phone0'),'old connection removed');
  const again=dial(cloud[0].server,'/control',{headers:{'x-procast-invite':guests.token}});
  again.on('message',d=>Object.assign(again,JSON.parse(d)));
  await once(again,'open');again.send(JSON.stringify(['join',guests.token,'Phone0',identity,5,'screen','bgmi']));
  await until(()=>again.slot===oldSlot,'same installation rejoined without duplicate-name rejection');
  assert.equal(again.verified,false,'Reconnected media remains under director review');
  again.clientIdentity=identity;
  phones[0]=again;
  links.nodes[0].socket.terminate();
  await until(
    () => program.slate && Object.keys(names).length === 0,
    "loss cover",
  );
  assert.equal(guests.info().relays[1], true);
  assert.equal(guests.info().url, origin + "/#" + guests.token);
  await Promise.all(Array.from({ length: 50 }, (_, i) => join(1, i, phones[i].clientIdentity)));
  await until(() => requests.length === 25, "browser guests need fresh approval; native devices retain admission");
  for (const r of requests) act("admit", r.id, true);
  await until(
    () =>
      Object.keys(names).length === 50 && phones.slice(50).every((w) => w.slot),
    "backup 50 slots",
  );
  assert(phones.slice(50).every((w) => w.verified === false));
  assert.deepEqual(errors, []);
  console.log(
    "Primary loss, cover, same invite on standby, 25 native recoveries, 25 fresh web admissions, MP4 confirmation and hide passed",
  );
} finally {
  guests.stop();
  for (const w of phones) w.terminate();
  admin.terminate();
  for (const c of cloud) c.stop();
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
}

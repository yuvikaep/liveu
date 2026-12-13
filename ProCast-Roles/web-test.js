import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { validJpeg, funnelOrigin } from "./guests.js";
Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "3181",
  PROCAST_NO_LISTEN: "1",
  ROOM_CODE: "123456",
  OBSERVER_REVIEW: "1",
  SWITCHER_TOKEN: "switch",
  STATS_TOKEN: "stats",
  YOUTUBE_KEY: "",
  PROCAST_WEB_ORIGIN: "https://guest.example.test",
});
const { guests, hub, readPhones } = await import("./server.js");
class Peer extends EventEmitter {
  constructor(web, ...hello) {
    super();
    this.readyState = 1;
    this.bufferedAmount = 0;
    this.events = [];
    hub.emit("connection", this, {
      url: "/control",
      webGuest: !!web,
      nativeGuest: web === "android",
      headers: {},
      socket: { remoteAddress: "127.0.0.1" },
    });
    this.act(...hello);
  }
  get last() {
    return this.events.at(-1);
  }
  act(...args) {
    this.emit("message", Buffer.from(JSON.stringify(args)), false);
  }
  frame(data) {
    this.emit("message", data, true);
  }
  send(packet) {
    this.events.push(Buffer.isBuffer(packet) ? packet : JSON.parse(packet));
  }
  close(code) {
    if (this.readyState === 1) {
      this.code = code;
      this.readyState = 3;
      this.emit("close");
    }
  }
}
const original = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, address, ready) {
  assert.equal(address, "127.0.0.1");
  assert.equal(port, 3381);
  ready();
  return this;
};
const director = new Peer(false, "auth", "switch"),
  stats = new Peer(false, "auth", "stats");
try {
  assert.equal(
    funnelOrigin("Available on the internet:\nhttps://mac.demo.ts.net:8443/\n"),
    "https://mac.demo.ts.net:8443",
  );
  assert.equal(funnelOrigin("https://mac.demo.ts.net:8443.other.org/"), "");
  stats.act("guest", "local");
  assert.equal(stats.last.error, "Access denied");
  director.act("guest", "local");
  const link = new URL(director.last.guest.local),
    token = link.hash.slice(1);
  assert.equal(link.origin, "http://127.0.0.1:3381");
  assert(guests.valid(token));
  director.act("guest", "internet");
  assert.equal(director.last.guest.url, "https://guest.example.test/#" + token);
  for (const url of [
    "/",
    "/guest.js",
    "/publisher.js",
    "/guest.css",
    "/asset/team",
    "/studio.js",
    "/report.pdf",
    "/control",
    "/index.html",
    "/../server.js",
  ]) {
    const res = {
      writeHead(code) {
        this.code = code;
        return this;
      },
      end(data) {
        this.body = data;
      },
    };
    guests.server.emit("request", { url, method: "GET" }, res);
    assert.equal(
      res.code,
      ["/", "/guest.js", "/publisher.js", "/guest.css"].includes(url)
        ? 200
        : 404,
    );
    if (res.body) assert(!res.body.toString().includes(token));
  }
  function download(key, origin) {
    const result = {
      writeHead(code) {
        this.code = code;
        return this;
      },
      end(data) {
        this.data = data;
      },
    };
    guests.server.emit(
      "request",
      {
        method: "POST",
        url: "/observer.apk",
        headers: { authorization: "Bearer " + key, origin },
      },
      result,
    );
    return result;
  }
  const origin = "https://guest.example.test";
  assert.equal(download(token, origin).data?.readUInt16BE(0), 0x504b);
  assert.equal(download("bad", origin).code, 403);
  assert.equal(download(token, "https://other.example").code, 403);
  const handle = guests.ws.handleUpgrade;
  let nativeUpgrade = false;
  guests.ws.handleUpgrade = (req) => {
    nativeUpgrade = req.nativeGuest && req.webGuest && req.observerOnly;
  };
  const upgrade = (key) =>
    guests.server.emit(
      "upgrade",
      { url: "/control", headers: { "x-procast-invite": key } },
      { destroy() {} },
      Buffer.alloc(0),
    );
  upgrade("wrong");
  assert(!nativeUpgrade);
  upgrade(token);
  assert(nativeUpgrade);
  guests.ws.handleUpgrade = handle;
  let denied = false;
  guests.server.emit(
    "upgrade",
    { url: "/control", headers: { origin: "https://other.example.test" } },
    {
      destroy() {
        denied = true;
      },
    },
    Buffer.alloc(0),
  );
  assert(denied);
  for (const args of [
    ["auth", "switch"],
    ["join", "123456", "Wrong", randomUUID(), 5],
    ["source", "switch", "X"],
    ["join", token, "Bad", randomUUID(), 5, "wrong"],
  ])
    assert.equal(new Peer(true, ...args).code, 4003);
  const jpeg = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=blue:size=640x360",
    "-frames:v",
    "1",
    "-c:v",
    "mjpeg",
    "-f",
    "image2pipe",
    "pipe:1",
  ]);
  const camera = Buffer.concat([Buffer.from([6, 1]), jpeg]),
    inset = Buffer.concat([Buffer.from([5, 0]), jpeg]);
  assert(validJpeg(camera));
  assert(!validJpeg(Buffer.alloc(100)));
  assert(!validJpeg(Buffer.concat([Buffer.from([5, 4]), jpeg])));
  const guest = new Peer(
    true,
    "join",
    token,
    "Web Guest",
    randomUUID(),
    5,
    "both",
  );
  assert(guest.last.pending);
  const request = director.last.requests[0];
  assert(request.web && request.mode === "both");
  director.act("admit", request.id, true);
  guest.act("health", { visible: true, profile: "540p12" });
  director.act("preview", guest.slot);
  guest.frame(camera);
  assert.deepEqual(
    director.last,
    Buffer.concat([Buffer.from([guest.slot]), camera]),
  );
  assert.equal(readPhones()[guest.slot].transport, "Web");
  director.act("decoded", guest.slot);
  director.act("take", guest.slot);
  assert(director.last.error);
  director.act("verifyPhone", guest.slot, "Web Guest");
  director.act("take", guest.slot);
  assert.equal(director.last.state.program, guest.slot);
  const apk = new Peer(
    "android",
    "join",
    token,
    "Android",
    randomUUID(),
    5,
    "both",
    "pubg",
  );
  assert.equal(director.last.requests[0].game, "PUBG Mobile");
  assert(!director.last.requests[0].web);
  assert(apk.face);
  director.act("admit", director.last.requests[0].id, true);
  apk.act("health", { visible: true });
  director.act("preview", apk.slot);
  apk.frame(Buffer.from([1, 0, 0, 1, 101]));
  director.act("decoded", apk.slot, false);
  director.act("verifyPhone", apk.slot, "Android");
  assert(director.last.error && apk.needsReview);
  apk.frame(inset);
  director.act("decoded", apk.slot, true);
  director.act("verifyPhone", apk.slot, "Android");
  assert(!apk.needsReview);
  director.act("take", apk.slot);
  assert.equal(director.last.state.program, apk.slot);
  const pcm = Buffer.from([3, 0, 32, 0, 30]);
  apk.frame(Buffer.from([3, 0, 0, 0, 0]));
  assert.equal(readPhones()[apk.slot].audioState, "Audio silent");
  apk.frame(pcm);
  assert.equal(readPhones()[apk.slot].audioState, "Game sound detected");
  assert.deepEqual(
    director.last,
    Buffer.concat([Buffer.from([apk.slot]), pcm]),
  );
  assert.equal(readPhones()[apk.slot].transport, "APK via link");
  const timed = (ms, data) => {
    const h = Buffer.alloc(5);
    h[0] = data[0] | 128;
    h.writeUInt32LE(ms, 1);
    return Buffer.concat([h, data.subarray(1)]);
  };
  const packets = () => director.events.filter(Buffer.isBuffer);
  const originalCount = packets().length;
  apk.frame(timed(100, Buffer.from([1, 55, 66])));
  apk.frame(timed(110, inset));
  apk.frame(timed(120, pcm));
  assert.equal(packets().length, originalCount);
  await new Promise((resolve) => setTimeout(resolve, 1150));
  assert.deepEqual(
    packets()
      .slice(originalCount)
      .map((x) => x[1]),
    [1, 5, 3],
  );
  assert.deepEqual(
    director.last,
    Buffer.concat([Buffer.from([apk.slot]), pcm]),
  );
  apk.frame(timed(380, pcm));
  apk.frame(timed(395, Buffer.from([2, 111])));
  apk.act("health", { visible: false });
  await new Promise((resolve) => setTimeout(resolve, 1150));
  assert.equal(packets().length, originalCount + 3);
  console.log(
    "Timed gameplay, inset and audio order, immediate purge on hidden content passed",
  );
  readPhones(Date.now() + 2000);
  assert(apk.needsReview);
  assert(!JSON.stringify(stats.events).includes(token));
  assert(!stats.events.some(Buffer.isBuffer));
  guest.close();
  apk.close();
  director.act("guest", false);
  assert(!guests.valid(token));
  director.act("guest", "local");
  assert(!guests.valid(token));
  assert.equal(
    new Peer("android", "join", token, "Expired", randomUUID(), 5, "both").code,
    4003,
  );
  console.log(
    "Android web handoff, APK download permissions, mobile facecam and PCM routing passed",
  );
  console.log(
    "Guest page isolation, link expiry, camera frames, dual-source review and camera loss passed",
  );
} finally {
  guests.stop();
  director.close();
  stats.close();
  http.Server.prototype.listen = original;
}

import { expandPCM16 } from "./audio-pcm.js";
import { encoding } from "./encoder-profile.js";
import { FieldReport } from "./field-report.js";
import { Playout, studioReserve } from "./playout.js";
import { Guests, validJpeg } from "./guests.js";
import { DelayQueue } from "./delay.js";
import { Wireless, parseVitals } from "./wireless.js";
import { Uplink, DualUplink } from "./uplink.js";
import { reportPDF } from "./report.js";
import http from "node:http";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { WebSocketServer } from "ws";
import { chromium } from "playwright-core";
import "./public/model.js";
const { initial, change } = globalThis.model;
const env = process.env,
  port = Number(env.PORT || 3180),
  room = env.ROOM_CODE,
  real = !!room,
  dir =
    env.SWITCHER_TOKEN || env.DIRECTOR_TOKEN || randomBytes(16).toString("hex");
const youtubeKey = env.YOUTUBE_KEY;
delete env.YOUTUBE_KEY;
const live = env.NODE_ENV === "studio-live";
const field = env.NODE_ENV === "field";
const fullRoom = live || field;
const inputReserve = env.PROCAST_FAST_INPUT === "1" ? 180 : studioReserve;
const lane = live ? env.PROCAST_LANE || "auto" : "auto";
if (!["auto", "primary", "backup"].includes(lane))
  throw Error("Unknown encoder role");
if (
  fullRoom &&
  (env.HOST !== "127.0.0.1" ||
    port !== 3183 ||
    youtubeKey ||
    !real ||
    env.DEMO_TOKEN)
)
  throw Error("Live studio requires the local launcher");
const snapshot = field
  ? "field-match.json"
  : live
    ? "live-match.json"
    : "match.json";
const youtubeTest = env.NODE_ENV === "youtube-test";
if (youtubeTest && (env.HOST !== "127.0.0.1" || port !== (env.PROCAST_CODE_TEST === "1" ? 3184 : 3182) || youtubeKey))
  throw Error("Test requires local-only port 3182 and no environment key");
if (real && !/^\d{6}$/.test(room))
  throw Error("ROOM_CODE must have six digits");
if (!env.SWITCHER_TOKEN && !env.DIRECTOR_TOKEN)
  console.log("Ads + Switcher token", dir);
const roles = new Map([[dir, "switcher"]]);
for (let r of ["stats"]) {
  let token = env.STATS_TOKEN || randomBytes(16).toString("hex");
  if (!env.STATS_TOKEN) console.log("Points Table token", token);
  if (token) {
    if (roles.has(token)) throw Error("Use unique tokens");
    roles.set(token, r);
  }
}
const sourceSnapshot =
  fullRoom && !fs.existsSync(snapshot) ? "match.json" : snapshot;
let state =
  !youtubeTest && env.NODE_ENV !== "test" && fs.existsSync(sourceSnapshot)
    ? JSON.parse(fs.readFileSync(sourceSnapshot))
    : initial();
if (youtubeTest) {
  state.title = "ProCast • YouTube test";
  if (fs.existsSync("match.json")) {
    const saved = JSON.parse(fs.readFileSync("match.json"));
    state.presets = saved.presets ?? state.presets;
    state.rules = saved.rules ?? state.rules;
    saved.teams?.forEach((team, i) => {
      state.teams[i].name = team.name;
      state.teams[i].badge = team.badge;
      team.players.forEach((p, j) => (state.teams[i].players[j].name = p.name));
    });
  }
}
if (fullRoom && sourceSnapshot !== snapshot) {
  change(state, ["reset"], "stats");
  state.log = [];
  state.history = [];
  state.sponsor = "";
  state.banner = "";
}
globalThis.model.migrate(state);
const phoneTest=youtubeTest&&env.PROCAST_IPHONE==="1";
const review = fullRoom || env.OBSERVER_REVIEW === "1";
if (review)
  Object.assign(state, {
    program: fullRoom || phoneTest ? 0 : 1,
    preview: fullRoom || phoneTest ? 0 : 2,
    layout: 0,
    slate: fullRoom || phoneTest,
    graphic: 0,
    secondary: 0,
  });
if (state.sponsor && state.started) {
  state.log.unshift({
    name: state.sponsor,
    format: state.format,
    start: state.started,
    end: state.lastSaved || state.started,
    renderMs: state.renderMs,
    draws: state.draws,
  });
}
state.playing = false;
state.sponsor = "";
state.slot = -1;
state.creative = "";
state.format = 0;
state.started = 0;
state.presets ??= initial().presets;
const store = "sponsor-assets";
function available(id) {
  return fs.existsSync(store + "/" + id);
}
const files = {
    "/": "index.html",
    "/model.js": "model.js",
    "/studio.js": "studio.js",
    "/metrics.js": "metrics.js",
    "/continuity.js": "continuity.js",
    "/publisher.js": "publisher.js",
    "/inputs.js": "inputs.js",
    "/roles.js": "roles.js",
    "/icons.js": "icons.js",
    "/style.css": "style.css",
    "/scenes.png": "scenes.png",
  },
  assets = {},
  phones = new Map(),
  operators = new Set(),
  attempts = new Map();
let output = null,
  reporting = false;
const send = (w, m) => {
  if (w.readyState === 1) w.send(JSON.stringify(m));
};
function broadcast(m) {
  for (let w of operators) send(w, m);
}
function health() {
  return {
    health:
      output?.status ||
      (field
        ? "50-slot field rehearsal · No broadcast"
        : live
          ? "Ready • YouTube Live • " + lane + " • No signal sent"
          : youtubeTest
            ? "Ready • YouTube test • No signal sent"
            : "Stopped • " + (youtubeKey ? "YouTube RTMPS" : "Local FLV")),
    running: !!output,
    remote: !!(live || youtubeTest || youtubeKey),
    finishing: !!output?.finishing,
    backup: output?.report?.name || output?.backupName || "",
    issue: [
      output?.picture === "recovering"
        ? "Input interrupted · showing holding screen"
        : "",
      output?.warning,
      output?.diskWarning,
      output?.controlLost
        ? "Switcher offline · Browser feeds and mic unavailable"
        : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
function readyForAir(n, op) {
  if (!review) return;
  const source = phones.get(n);
  if (
    !source?.lastVideo ||
    source.revoked ||
    Date.now() - source.lastVideo > 1800
  )
    throw Error("Source has no recent video");
  for (const monitor of output && !source.needsReview
    ? [op, output.socket]
    : [op]) {
    const ack = monitor?.decoded?.get(n);
    if (
      !source.keySeen ||
      !ack ||
      (source.face &&
        (!ack.face || Date.now() - (source.lastFace || 0) > 1800)) ||
      ack.source !== source ||
      Date.now() - ack.time > 1500
    )
      throw Error(
        monitor === op
          ? "Wait for a decoded preview"
          : "Wait for compositor video",
      );
  }
  if (
    source.observer &&
    (!source.telemetryAt ||
      Date.now() - source.telemetryAt > 7500 ||
      source.needsReview)
  )
    throw Error("Check the camera or BGMI in Preview and confirm in Sources");
}
function inventory() {
  return Object.fromEntries([...phones].map(([n, w]) => [n, w.name]));
}
function profile() {
  for (let [n, w] of phones) {
    let high =
      n === state.program ||
      n === state.preview ||
      (state.layout > 0 && n === state.secondary);
    if (high !== w.high) {
      w.high = high;
      send(w, { high, timed: true, slot: n, verified: !w.needsReview });
    }
  }
}
function save() {
  if (env.NODE_ENV === "test" || youtubeTest) return;
  state.lastSaved = Date.now();
  fs.writeFileSync(snapshot + ".tmp", JSON.stringify(state));
  fs.renameSync(snapshot + ".tmp", snapshot);
}
export const server = http.createServer(async (req, res) => {
  try {
    let path = req.url,
      asset = path.match(/^\/asset\/(music|logo|ad|team)$/)?.[1];
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method === "POST" && path === "/report.pdf") {
      if (
        roles.get(req.headers.authorization?.replace(/^Bearer /, "")) !==
        "switcher"
      )
        return res.writeHead(403).end();
      if (reporting) return res.writeHead(429).end();
      reporting = true;
      try {
        const pdf = await reportPDF(state);
        return res
          .writeHead(200, {
            "Content-Type": "application/pdf",
            "Cache-Control": "no-store",
            "Content-Disposition":
              "attachment; filename=ProCast-placements.pdf",
          })
          .end(pdf);
      } finally {
        reporting = false;
      }
    }
    if (req.method === "POST" && asset) {
      if (
        ![asset === "team" ? "stats" : "switcher"].includes(
          roles.get(req.headers.authorization?.replace(/^Bearer /, "")),
        )
      ) {
        res.writeHead(403).end();
        return;
      }
      let type = req.headers["content-type"] || "";
      if (
        !{
          music: /^audio\/(mpeg|wav|ogg|mp4)$/,
          ad: /^video\/mp4$/,
          team: /^image\/(jpeg|png|webp)$/,
          logo: /^image\/(jpeg|png|webp)$/,
        }[asset].test(type)
      ) {
        res.writeHead(415).end();
        return;
      }
      let chunks = [],
        size = 0;
      for await (let b of req) {
        if ((size += b.length) > (asset === "team" ? 4 : 80) * 1024 ** 2) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(b);
      }
      if (asset !== "music") {
        if (!size) return res.writeHead(400).end();
        const ext = {
          "image/jpeg": "jpg",
          "image/webp": "webp",
          "image/png": "png",
          "video/mp4": "mp4",
        }[type];
        const id = randomBytes(20).toString("hex") + "." + ext;
        fs.mkdirSync(store, { recursive: true });
        await fs.promises.writeFile(store + "/" + id, Buffer.concat(chunks), {
          flag: "wx",
        });
        res
          .writeHead(201, { "Content-Type": "application/json" })
          .end(JSON.stringify({ id }));
        return;
      }
      let url = "/media/" + randomBytes(20).toString("hex");
      assets[asset] = { url, type, data: Buffer.concat(chunks) };
      broadcast({ asset, url });
      res.writeHead(204).end();
      return;
    }
    const file = path.match(/^\/creative\/([a-f0-9]{40}\.(png|webp|jpg|mp4))$/);
    if (file && available(file[1])) {
      const loc = store + "/" + file[1],
        size = fs.statSync(loc).size,
        range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      let start = range ? +range[1] : 0,
        end = range && range[2] ? Math.min(size - 1, +range[2]) : size - 1;
      if (start > end)
        return res.writeHead(416, { "Content-Range": "bytes */" + size }).end();
      const headers = {
        "Content-Type": {
          png: "image/png",
          jpg: "image/jpeg",
          webp: "image/webp",
          mp4: "video/mp4",
        }[file[2]],
        "Content-Length": end - start + 1,
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=31536000, immutable",
      };
      if (range)
        headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
      res.writeHead(range ? 206 : 200, headers);
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(loc, { start, end })
        .on("error", () => res.destroy())
        .pipe(res);
      return;
    }
    let item = Object.values(assets).find((x) => x.url === path);
    if (item) {
      res.writeHead(200, {
        "content-type": item.type,
        "content-length": item.data.length,
      });
      res.end(item.data);
      return;
    }
    if (!Object.hasOwn(files, path)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Type",
      path === "/"
        ? "text/html; charset=utf-8"
        : path.endsWith("css")
          ? "text/css"
          : path.endsWith("png")
            ? "image/png"
            : "text/javascript",
    );
    fs.createReadStream("public/" + files[path]).pipe(res);
  } catch {
    res.writeHead(500).end();
  }
});
const pending = new Map(),
  assigned = new Map();
function sourceInfo() {
  return {
    guest: review ? guests.info() : null,
    kinds: Object.fromEntries(
      [...phones]
        .filter(([, f]) => f.observer)
        .map(([n, f]) => [
          n,
          { mode: f.mode, web: f.guest && !f.nativeGuest, game: f.game },
        ]),
    ),
    roomCode: review ? room : "",
    wifi: review ? wireless.info() : null,
    remoteInput: review ? remote.info() : null,
    phoneSlots: [...phones].filter(([n, f]) => f.observer).map(([n]) => n),
    blocked: blockedSlots(),
    requests: [...pending].map(([id, w]) => ({
      id,
      name: w.name,
      remote: w.remote,
      web: w.guest && !w.nativeGuest,
      game: w.game,
      mode: w.mode,
    })),
    removable: [...phones].filter(([n, w]) => !w.demo).map(([n]) => n),
  };
}
function coverLostObserver(f) {
  if (!f.observer) return;
  if (f.slot === state.program && !state.slate)
    commit(["slate", true], "switcher");
  else if (state.layout && state.secondary === f.slot)
    try {
      commit(["layout", 0], "switcher");
    } catch {
      commit(["slate", true], "switcher");
    }
}
function resetReview(w) {
  w.playout?.clear();
  w.keyRequest = undefined;
  coverLostObserver(w);
  w.needsReview = true;
  w.lastAudio = w.lastSound = 0;
  w.lastVideo = 0;
  w.lastFace = 0;
  w.keySeen = false;
  for (const o of operators) o.decoded.delete(w.slot);
  broadcast({ clearFeed: w.slot, blocked: blockedSlots() });
  requests();
}
function blockedSlots() {
  return [...phones].filter(([n, w]) => w.needsReview).map(([n]) => n);
}
function requests() {
  for (const o of operators)
    if (o.role === "engine") send(o, { blocked: blockedSlots() });
  for (const o of operators) if (o.role === "switcher") send(o, sourceInfo());
}
function admit(w) {
  const { name, identity } = w;
  let record = assigned.get(name),
    n = record?.n;
  if (!n) {
    const used = new Set([...assigned.values()].map((x) => x.n));
    n = Array.from({ length: 50 }, (_, i) => i + 1).find(
      (i) =>
        !used.has(i) &&
        (!review ||
          w.demo ||
          ((fullRoom || i > 2) &&
            i !== state.program &&
            i !== state.preview &&
            i !== state.secondary)),
    );
    if (!n) return w.close(4003, "All slots reserved");
  }
  if (phones.has(n)) return w.close(4003, "Name already in use");
  assigned.set(name, {
    identity,
    n,
    session: w.guest ? guests.token : w.remote ? remote.token : null,
  });
  if (w.observer) {
    w.needsReview = true;
    w.sample = { bytes: 0, frames: 0, start: Date.now() };
    w.on("pong", (data) => {
      if (data.toString() === String(w.lastPing))
        w.rtt = Date.now() - w.lastPing;
    });
  }
  w.slot = n;
  w.role = "phone";
  phones.set(n, w);
  profile();
  requests();
  broadcast({ names: inventory() });
}
let rotation = null;
function rotate(seconds) {
  clearInterval(rotation);
  rotation = null;
  if (seconds) {
    let index = 0;
    const advance = () => {
      const list = state.presets
        .map((p, i) => ({ p, i }))
        .filter(
          (x) =>
            x.p.version &&
            (!(live || youtubeTest || youtubeKey) || x.p.format !== 2),
        );
      if (list.length < 2) {
        rotate(0);
        broadcast({ error: "Save two eligible sponsors for rotation" });
        return;
      }
      const { p, i } = list[index++ % list.length];
      try {
        commit(["show", i, p.format, p.version], "switcher", true);
      } catch (e) {
        rotate(0);
        broadcast({ error: e.message });
      }
    };
    rotation = setInterval(advance, seconds * 1000);
    rotation.unref();
    advance();
  }
  broadcast({ rotation: !!rotation });
}
export const hub = new WebSocketServer({
  server,
  maxPayload: 4 * 1024 * 1024,
  perMessageDeflate: false,
});
function networkChanged(error) {
  requests();
  if (error)
    for (const o of operators) if (o.role === "switcher") send(o, { error });
}
export const guests = new Guests(hub, port + 200, networkChanged);
export const wireless = new Wireless(hub, port + 100, networkChanged);
guests.roomCode = room;
wireless.roomCode = room;
export const remote = new Wireless(hub, port + 100, networkChanged, true);
function audioState(f, now) {
  if (f.mode === "camera") return "Camera only";
  if (!f.high) return "Audio on standby";
  if (f.lastSound && now - f.lastSound < 2600) return "Game sound detected";
  if (f.lastAudio && now - f.lastAudio < 2600) return "Audio silent";
  if (!f.vitals?.audio)
    return f.vitals?.audioWanted ? "Audio unavailable" : "No audio track";
  return f.needsReview ? "Audio pending review" : "Waiting for sound";
}
export function readPhones(now = Date.now()) {
  const vitals = {};
  for (const [n, f] of phones) {
    if (!f.observer) continue;
    const a = f.sample,
      elapsed = Math.max(1, now - a.start),
      fresh = f.telemetryAt && now - f.telemetryAt < 7500;
    if (
      (!fresh ||
        now - (f.lastVideo || 0) > 2400 ||
        (f.face && now - (f.lastFace || 0) > 1800)) &&
      !f.needsReview
    )
      resetReview(f);
    vitals[n] = {
      ...(fresh ? f.vitals : {}),
      fps: Math.round((1000 * a.frames) / elapsed),
      kbps: Math.round((8 * a.bytes) / elapsed),
      rtt: f.rtt ?? null,
      audioState: audioState(f, now),
      transport: f.appleSource?"iOS screen":f.nativeGuest
        ? "APK via link"
        : f.guest
          ? "Web"
          : f.remote
            ? "Remote"
            : f.wireless
              ? "Wi-Fi"
              : "USB",
      age: f.lastVideo ? Math.max(0, now - f.lastVideo) : null,
      stale: !fresh,
      verified: !f.needsReview,
      pacing: f.playout?.stats(),
    };
    f.sample = { bytes: 0, frames: 0, start: now };
    if (f.readyState === 1 && f.ping) {
      if (f.lastPing && f.rtt == null) f.misses = (f.misses || 0) + 1;
      else f.misses = 0;
      if (f.misses >= 5) {
        f.terminate();
        continue;
      }
      f.rtt = null;
      f.lastPing = now;
      f.ping(String(now));
    }
  }
  return vitals;
}
setInterval(() => {
  const vitals = readPhones();
  if (output?.report && !output.finishing) {
    try {
      output.report.sample(phones, state, guests.info().relays, output);
    } catch {
      stop("Field report write failed");
    }
  }
  for (const o of operators) if (o.role === "switcher") send(o, { vitals });
}, 2000).unref();
let audioEpoch = 0;
function resync(w) {
  if (!w.playout || performance.now() - (w.keyRequest ?? -Infinity) < 500)
    return;
  w.keyRequest = performance.now();
  send(w, { requestKey: true });
}
setInterval(() => {
  for (const w of phones.values()) w.playout?.flush();
}, 5).unref();
function routeMedia(w, data, queuedReview, epoch) {
  if (w.sample) {
    w.sample.bytes += data.length;
    if (data[0] !== 3 && data[0] !== 5) w.sample.frames++;
  }
  if (data[0] === 1 || data[0] === 6) w.keySeen = true;
  if (data[0] !== 3 && data[0] !== 5) w.lastVideo = Date.now();
  let n = w.slot,
    packet = Buffer.concat([Buffer.from([n]), data]);
  for (let o of operators) {
    if (
      o.role === "stats" ||
      ((queuedReview || w.needsReview) &&
        (o.role === "engine" || data[0] === 3))
    )
      continue;
    let selected =
        n === state.program ||
        n === state.preview ||
        (state.layout > 0 && n === state.secondary),
      grid = o.role !== "engine" && Math.floor((n - 1) / 10) === o.page;
    if (!selected && !grid) continue;
    // Protect the on-air decoder first. Lost reference frames require an IDR.
    const priority =
      n === state.program || (state.layout && n === state.secondary);
    const ceiling = priority ? 1200000 : selected ? 550000 : 180000;
    o.lostRef ??= new Set();
    if (o.bufferedAmount > ceiling) {
      if (data[0] === 1 || data[0] === 2) o.lostRef.add(n);
      continue;
    }
    if (data[0] === 1 || data[0] === 6) o.lostRef.delete(n);
    if (o.lostRef.has(n) && data[0] === 2) {
      resync(w);
      continue;
    }
    if (
      o.readyState === 1 &&
      (data[0] === 3
        ? n === state.program && !state.slate && epoch === audioEpoch
        : selected || grid)
    )
      o.send(packet);
  }
}
hub.on("connection", (w, req) => {
  w.guest = req.webGuest === true;
  w.nativeGuest = w.guest && req.nativeGuest === true;
  w.remote = req.remoteObserver === true;
  w.wireless = w.guest || w.remote || req.observerOnly === true;
  if (
    req.url !== "/control" ||
    (!w.guest &&
      req.headers.origin &&
      !["http://" + req.headers.host, "https://" + req.headers.host].includes(
        req.headers.origin,
      ))
  )
    return w.close();
  let ip = w.guest ? "guest" : req.socket.remoteAddress,
    timeout = setTimeout(() => {
      if (!w.role) w.close();
    }, 6000);
  w.on("error", () => w.terminate());
  w.on("close", () => {
    clearTimeout(timeout);
    operators.delete(w);
    if (w.requestId && pending.delete(w.requestId)) requests();
    if (w.role === "switcher")
      for (const f of phones.values())
        if (f.owner === w) f.close(4003, "Source session closed");
    if (w.slot && phones.get(w.slot) === w) {
      coverLostObserver(w);
      phones.delete(w.slot);
      // Never reuse a disconnected guest's decoded frames or stale slot selections.
      for (const monitor of operators) monitor.decoded.delete(w.slot);
      broadcast({ clearFeed: w.slot });
      if (fullRoom && (w.guest || w.revoked || w.owner)) {
        let cleared = false;
        for (const field of ["preview", "secondary", "program"]) {
          if (state[field] === w.slot) {
            if (field === "program" && !state.slate)
              commit(["slate", true], "switcher");
            if (field === "secondary") state.layout = 0;
            state[field] = 0;
            cleared = true;
          }
        }
        if (cleared) {
          broadcast({ state });
          profile();
        }
      }
      if (w.owner || w.revoked || (w.guest && !w.nativeGuest)) assigned.delete(w.name);
      else if (review && !w.demo) {
        const reservation = assigned.get(w.name);
        setTimeout(() => {
          if (!phones.has(w.slot) && assigned.get(w.name) === reservation)
            assigned.delete(w.name);
        }, 120000).unref();
      }
      requests();
      broadcast({ names: inventory() });
    }
    if (output?.socket === w && !output.sealed) stop("Compositor disconnected");
    if (youtubeTest && output?.owner === w)
      stop("Test stopped • Switcher disconnected");
    if (
      live &&
      output &&
      w.role === "switcher" &&
      ![...operators].some((o) => o.role === "switcher")
    ) {
      output.controlLost = true;
      broadcast(health());
    }
  });
  w.on("message", (data, binary) => {
    try {
      if (!w.role) {
        if (binary || data.length > 512 || (attempts.get(ip) || 0) > 30)
          return w.close();
        let [op, key, name, identity, version, mode = "screen", game, platform] =
          JSON.parse(data);
        if (w.guest) {
          if (
            op !== "join" ||
            !guests.valid(key) ||
            !["screen", "both", "camera"].includes(mode)
          )
            return w.close(4003, "Invalid or expired web invite");
          key = room;
        }
        w.mode = ["screen", "both", "camera"].includes(mode) ? mode : "screen";
        w.appleSource=op==="join"&&platform==="ios"&&mode==="screen"&&w.wireless&&(!w.guest||w.nativeGuest);
        w.game = w.appleSource?"iOS screen":
          w.guest && !w.nativeGuest
            ? ""
            : game === "pubg"
              ? "PUBG Mobile"
              : "BGMI";
        w.face =
          op === "join" && (!w.guest || w.nativeGuest) && w.mode === "both";
        if (
          (w.wireless && (!review || op !== "join")) ||
          (review && op === "join" && version !== 5)
        )
          return w.close(4003, "Observer v5 only");
        if (op === "auth" && roles.has(key)) {
          w.role = roles.get(key);
          if (w.role === "engine" && (!output || output.socket))
            return w.close();
          if (w.role === "switcher" && output?.controlLost) {
            output.controlLost = false;
            broadcast(health());
          }
          w.decoded = new Map();
          operators.add(w);
          w.page = 0;
          if (w.role === "switcher") w.link = randomBytes(16).toString("hex");
          send(w, {
            role: w.role,
            link: w.link,
            ...(w.link ? sourceInfo() : {}),
            blocked: blockedSlots(),
            youtubeTest,
            inputReserve,
            field,
            lane,
            live,
            rotation: !!rotation,
            rehearsal: env.NODE_ENV === "rehearsal" && !youtubeKey,
            state,
            real,
            names: inventory(),
            ...health(),
          });

          for (let [asset, { url }] of Object.entries(assets))
            send(w, { asset, url });
          if (w.role === "engine") {
            output.socket = w;
            send(w, { record: true });
            if (field && output.report) {
              const o = output;
              o.limit = setTimeout(() => {
                if (o !== output || o.finishing) return;
                o.finishing = true;
                send(w, { seal: true });
                o.sealTimeout = setTimeout(() => {
                  if (output === o && !o.sealed)
                    stop("Field recording finalization failed");
                }, 8000);
              }, o.report.hours * 3600000);
            }
            for (const source of phones.values())
              if (source.high) resync(source);
          }
          return;
        }
        // A mobile path can disappear before the ping timeout releases its slot.
        // Let the same installation retry without replacing another active phone.
        if (
          w.wireless &&
          key === room &&
          typeof identity === "string" &&
          [...phones.values(), ...pending.values()].some(
            (f) =>
              f.wireless &&
              f.name === name &&
              f.identity === identity,
          )
        )
          return w.close(4010, "Previous connection still closing");
        const local = op === "source" && roles.get(key) === "switcher";
        if (
          real &&
          (local || (op === "join" && key === room)) &&
          typeof name === "string" &&
          /^[a-zA-Z0-9 _-]{1,20}$/.test(name) &&
          name === name.trim() &&
          name.length &&
          phones.size + pending.size < 50 &&
          ![...phones.values(), ...pending.values()].some(
            (x) => x.name === name,
          )
        ) {
          w.name = name;
          if (local) {
            w.demo =
              identity === env.DEMO_TOKEN &&
              !!identity &&
              /^Test [12]$/.test(name);
            if (!w.demo) {
              w.owner = [...operators].find(
                (o) =>
                  o.role === "switcher" && o.link === identity && !!identity,
              );
              if (!w.owner || assigned.has(name))
                return w.close(
                  4003,
                  "Connect the switcher or choose a new name",
                );
            }
          } else if (review) {
            if (
              typeof identity !== "string" ||
              !/^[a-f0-9-]{36}$/.test(identity)
            )
              return w.close(4003, "Update Observer");
            w.identity = identity;
            w.observer = true;
            const previous = assigned.get(name);
            if (
              previous?.session &&
              previous.session !== remote.token &&
              previous.session !== guests.token &&
              !phones.has(previous.n)
            )
              assigned.delete(name);
            if (
              assigned.get(name)?.identity !== identity ||
              (assigned.get(name)?.session || null) !==
                (w.guest ? guests.token : w.remote ? remote.token : null)
            ) {
              if (assigned.has(name))
                return w.close(4003, "Choose another name");
              w.requestId = randomBytes(10).toString("hex");
              pending.set(w.requestId, w);
              w.role = "pending";
              send(w, { pending: true });
              requests();
              setTimeout(() => {
                if (pending.has(w.requestId)) w.close(4011, "Approval pending; retry");
              }, 90000).unref();
              return;
            }
          }
          admit(w);
          return;
        }
        attempts.set(ip, (attempts.get(ip) || 0) + 1);
        return w.close(4003, "Invalid access or duplicate observer");
      }
      if (w.role === "pending") return w.close(4003, "Wait for approval");
      if (w.role === "phone") {
        if (w.revoked) return;
        if (!binary && w.observer && data.length < 1024) {
          const [op, info] = JSON.parse(data);
          if (op !== "health") return w.close(4003, "Invalid phone message");
          if (
            info?.visible &&
            w.vitals?.visible &&
            w.telemetryAt &&
            Date.now() - w.telemetryAt < 250
          )
            return;
          const wasVisible = w.vitals?.visible;
          w.vitals = parseVitals(info);
          w.telemetryAt = Date.now();
          if (!w.vitals.visible && wasVisible !== false) {
            resetReview(w);
          }
          return;
        }
        if (w.observer && w.vitals?.visible === false) return;
        let stamp = null;
        if (binary && data.length >= 6 && data[0] & 128) {
          stamp = data.readUInt32LE(1);
          const kind = data[0] & 127;
          data = data.subarray(4);
          data[0] = kind;
        }
        if (binary && data[0] === 7) {
          if (!w.appleSource || stamp === null) return w.close(4003, "Invalid native audio");
          data = expandPCM16(data);
        }
        if (binary && (data[0] === 5 || data[0] === 6)) {
          if (
            (data[0] === 5
              ? !w.face
              : !w.owner && !w.guest && !w.appleSource && w.mode !== "camera") ||
            !validJpeg(data)
          )
            return w.close(4003, "Invalid camera data");
          if (data[0] === 5) w.lastFace = Date.now();
        }
        if (
          !binary ||
          data.length < 2 ||
          ![1, 2, 3, 5, 6].includes(data[0]) ||
          (w.observer && w.mode === "camera" && data[0] === 3)
        )
          return w.close();
        if (
          data[0] === 3 &&
          (data.length % 2 !== 1 ||
            data.length > 16385 ||
            (stamp !== null
              ? !w.playout || w.playout.awaitKey
              : !w.lastVideo || Date.now() - w.lastVideo > 1800))
        )
          return;
        if (data[0] === 3) {
          w.lastAudio = Date.now();
          for (let k = 1; k + 1 < data.length; k += 2) {
            if (Math.abs(data.readInt16LE(k)) >= 96) {
              w.lastSound = w.lastAudio;
              break;
            }
          }
        }
        if (stamp !== null) {
          w.playout ??= new Playout(
            (packet, review, epoch) => {
              if (
                w.readyState !== 1 ||
                w.revoked ||
                phones.get(w.slot) !== w ||
                w.vitals?.visible === false
              )
                return;
              try {
                routeMedia(w, packet, review, epoch);
              } catch {
                w.close(4003, "Invalid timed frame");
              }
            },
            () => resync(w),
            undefined,
            inputReserve,
          );
          w.playout.push(stamp, data, w.needsReview, audioEpoch);
          return;
        }
        routeMedia(w, data, w.needsReview, audioEpoch);
        return;
      }
      if (binary) {
        if (!youtubeTest && w.role === "switcher" && data.length === 4098) {
          let target = output?.socket;
          if (target?.readyState === 1 && target.bufferedAmount < 250000)
            target.send(Buffer.concat([Buffer.from([0, 4]), data]));
          return;
        }
        if (output?.socket === w) enqueue(output, data);
        else w.close();
        return;
      }
      if (data.length > 4096) return w.close();
      if (env.PROCAST_CODE_TEST === "1" && JSON.parse(data)?.[0] === "stream") throw Error("Code joining test does not send YouTube output");
      let action = JSON.parse(data),
        [op, v, i] = action;
      if (op === "cadence" && output?.socket === w && output.report) {
        const maxMs = action[3];
        if (
          Number.isSafeInteger(v) &&
          v > 0 &&
          Number.isSafeInteger(i) &&
          i >= 0 &&
          i < v &&
          Number.isFinite(maxMs) &&
          maxMs >= 0
        )
          output.report.cadence = {
            draws: v,
            gapsOver100ms: i,
            maxGapMs: maxMs,
          };
        return;
      }
      if (op === "picture" && output?.socket === w) {
        if (!["video", "clip", "covered", "recovering"].includes(v)) return;
        if (output.picture !== v) {
          output.picture = v;
          output.report?.picture(v);
          broadcast(health());
        }
        return;
      }
      if (op === "finish" && w.role === "switcher") {
        const o = output;
        if (!o?.socket || youtubeTest || o.finishing)
          throw Error("Output is not ready to finish");
        o.finishing = true;
        o.status = "Finishing · waiting for final frame";
        broadcast(health());
        send(o.socket, { seal: true });
        o.sealTimeout = setTimeout(() => {
          if (output === o && !o.sealed) stop("Could not finalize recorder");
        }, 8000);
        return;
      }
      if (op === "sealed" && output?.socket === w && output.finishing) {
        output.sealed = true;
        clearTimeout(output.sealTimeout);
        output.finishTimeout = setTimeout(() => {
          if (output?.socket === w)
            stop("Finishing timed out · Verify destination");
        }, output.delay + 60000);
        return;
      }
      if (op === "requestKey" && ["switcher", "engine"].includes(w.role)) {
        const source = phones.get(v);
        if (source && source.high) resync(source);
        return;
      }
      if (op === "decoded" && ["switcher", "engine"].includes(w.role)) {
        let source = phones.get(v);
        if (source?.keySeen && Date.now() - source.lastVideo < 1500)
          w.decoded.set(v, { source, time: Date.now(), face: i === true });
        return;
      }
      if (op === "score" && w.role === "stats") {
        if (
          !/^[a-zA-Z0-9-]{16,64}$/.test(v) ||
          typeof v !== "string" ||
          !Array.isArray(action[3])
        )
          throw Error("Invalid event");
        if (state.recentEvents.includes(v)) {
          send(w, { state, duplicate: true });
          return;
        }
        if (i !== state.revision)
          throw Error("Scores changed. Check the latest table and retry.");
        commit(action[3], w.role, false, v);
        return;
      }
      if (op === "exposure" && w === output?.socket) {
        const exposure = globalThis.metrics.creditExposure(
          state,
          v,
          i,
          action[3],
        );
        if (exposure) {
          for (const o of operators)
            if (o.role === "switcher") send(o, { exposure });
          if (state.started !== v || Date.now() - (state.lastSaved || 0) > 5000)
            save();
        }
        return;
      }
      if (op === "guest" && review && w.role === "switcher") {
        if (v === false) guests.stop();
        else if (v === "local") guests.start();
        else if (v === "internet") guests.publish();
        else if (v === "probe") void guests.testInternet();
        else throw Error("Invalid web link mode");
        return;
      }
      if (op === "networks" && review && w.role === "switcher") {
        send(w, sourceInfo());
        return;
      }
      if (op === "remote" && review && w.role === "switcher") {
        if (v === false) remote.stop();
        else remote.start(v);
        requests();
        return;
      }
      if (op === "wifi" && review && w.role === "switcher") {
        if (v === false) wireless.stop();
        else wireless.start(v);
        requests();
        return;
      }
      if (op === "verifyPhone" && w.role === "switcher") {
        const f = phones.get(v),
          ack = w.decoded.get(v);
        if (
          !f?.observer ||
          state.preview !== v ||
          f.name !== i ||
          !f.needsReview ||
          !f.keySeen ||
          !ack ||
          (f.face && (!ack.face || Date.now() - (f.lastFace || 0) > 1800)) ||
          ack.source !== f ||
          Date.now() - ack.time > 1500 ||
          !f.vitals?.visible ||
          Date.now() - f.telemetryAt > 7500
        )
          throw Error(
            "Select Preview, wait for fresh video and confirm the selected sources.",
          );
        f.needsReview = false;
        requests();
        send(f, { high: f.high, timed: true, slot: v, verified: true });
        resync(f);
        return;
      }
      if (op === "admit" && w.role === "switcher") {
        let f = pending.get(v);
        if (!f || f.readyState !== 1) throw Error("Request expired");
        pending.delete(v);
        if (i === true) admit(f);
        else f.close(4003, "Request declined");
        requests();
        return;
      }
      if (op === "remove" && w.role === "switcher") {
        let f = phones.get(v);
        if (!f || f.demo || f.name !== i) throw Error("Source changed");
        f.revoked = true;
        f.close(4003, "Removed by switcher");
        return;
      }
      if (op === "rotate" && w.role === "switcher") {
        if (
          v !== 0 &&
          (!Number.isInteger(v) ||
            v < 5 ||
            v > 600 ||
            state.slate ||
            state.presets.filter((p) => p.version).length < 2)
        )
          throw Error(
            "Resume Program and save at least two sponsors. Choose 5–600 seconds.",
          );
        rotate(v);
        return;
      }
      if (op === "watch") {
        if (Number.isInteger(v) && v >= -1 && v < 5) w.page = v;
        return;
      }
      if (op === "youtube") {
        if (
          (!youtubeTest && !live) ||
          w.role !== "switcher" ||
          ip !== "127.0.0.1"
        )
          throw Error("Access denied");
        if (output) throw Error("An output is already running");
        if (state.sponsor && state.format === 2)
          throw Error("End the clip before starting the output");
        if (
          i !== (live ? "confirmed-live" : "nonpublic") ||
          typeof v !== "string" ||
          !/^[a-zA-Z0-9_-]{12,128}$/.test(v)
        )
          throw Error("Check stream key and visibility");
        if (!phones.has(state.program) || state.slate)
          throw Error("Select a connected Program source first");
        const seconds = live ? action[3] : 0;
        if (!Number.isInteger(seconds) || seconds < 0 || seconds > 180)
          throw Error("Delay must be 0–180 seconds");
        if (
          !phones.get(state.program)?.lastVideo ||
          Date.now() - phones.get(state.program).lastVideo > 1800
        )
          throw Error("Program video stalled");
        readyForAir(state.program, w);
        if (state.layout) readyForAir(state.secondary, w);
        const quality = action[4] ?? "full";
        if (!["full", "balanced", "limited"].includes(quality))
          throw Error("Invalid output profile");
        if (lane !== "auto" && action[5] === true)
          throw Error("Use a single destination on a paired encoder");
        launch(seconds, v, w, quality, action[5] === true);
        return;
      }
      if (op === "fieldRun" && field && w.role === "switcher") {
        if (
          output ||
          ![4, 6].includes(v) ||
          state.slate ||
          !phones.has(state.program)
        )
          throw Error("Take a connected source and select a field duration");
        readyForAir(state.program, w);
        launch(0, null, w, "full", false, v);
        return;
      }
      if (op === "stream" && w.role === "switcher") {
        if (v && field) throw Error("Use the timed field test");
        if (v && (youtubeTest || live))
          throw Error("Use the YouTube output panel to start");
        if (v && !output && Number.isInteger(i) && i >= 0 && i <= 180)
          launch(i);
        else if (!v) stop("Stopped by director");
        return;
      }
      if (w.role === "engine" && (op !== "hide" || state.format !== 2)) return;
      if (
        op === "commercialEnd" &&
        w.role === "switcher" &&
        !output &&
        state.format === 2
      ) {
        commit(["hide", v], "switcher", true);
        return;
      }
      if (
        w.role === "stats" &&
        [
          "kill",
          "alive",
          "eliminate",
          "archive",
          "undo",
          "reset",
          "roster",
          "rules",
          "team",
          "player",
        ].includes(op)
      )
        throw Error("Refresh Points Table for versioned scoring");
      if (w.role === "switcher") {
        if (op === "take") {
          readyForAir(state.preview, w);
          if (review && v !== state.preview)
            throw Error("Preview changed. Check it before taking.");
        }
        if (op === "layout" && v)
          readyForAir(state.secondary || state.preview, w);
        if (op === "secondary") readyForAir(v, w);
        if (op === "slate" && !v) readyForAir(state.program, w);
      }
      commit(action, w.role);
    } catch (e) {
      if (!w.role) w.close();
      else send(w, { error: e.message });
    }
  });
});
function commit(action, role, auto = false, eventID = null) {
  const [op, v, i] = action;
  if (state.slate && ((op === "playing" && v) || op === "sfx"))
    throw Error("Resume Program before audio cues");
  if (live && op === "slate" && !v && !phones.has(state.program))
    throw Error("Preview a source and Take first");
  if (
    review &&
    op === "take" &&
    (!phones.get(state.preview)?.lastVideo ||
      Date.now() - phones.get(state.preview).lastVideo > 1800)
  )
    throw Error("Preview has no recent video");
  if (
    real &&
    role === "switcher" &&
    ((op === "take" && !phones.has(state.preview)) ||
      (op === "preview" && !phones.has(v)) ||
      (op === "secondary" && v && !phones.has(v)))
  )
    throw Error("Choose a connected source");
  if (op === "show" && state.slate)
    throw Error("Resume Program before showing an ad");
  if (
    op === "show" &&
    (live || youtubeTest || youtubeKey) &&
    i === 2 &&
    (auto || action[4] !== "cleared-program-clip")
  )
    throw Error(
      "Confirm this MP4 is allowed on YouTube. Third-party video ads are local-only.",
    );
  let next = change(structuredClone(state), action, role);
  if (eventID) {
    next.revision++;
    next.recentEvents = [eventID, ...state.recentEvents].slice(0, 256);
  }
  if (op === "preset" && next.presets[i].assets.some((x) => x && !available(x)))
    throw Error("Missing sponsor asset");
  if (op === "show" && next.creative && !available(next.creative))
    throw Error("Sponsor file unavailable");
  if (op === "roster" && next.teams[i].badge && !available(next.teams[i].badge))
    throw Error("Missing team logo");
  let before = state;
  state = next;
  try {
    save();
  } catch (e) {
    if (op === "slate" && v)
      broadcast({ error: "Emergency cover active. Could not save to disk." });
    else {
      state = before;
      throw Error("Could not save to disk");
    }
  }

  if (
    rotation &&
    !auto &&
    role === "switcher" &&
    (["show", "slate"].includes(op) ||
      (op === "hide" && before.started === action[1]))
  )
    rotate(0);
  if (
    // On a clean take, approved incoming PCM follows the same delayed
    // video timeline. Covers and clips must still invalidate queued audio.
    before.slate !== state.slate ||
    (before.started !== state.started &&
      (before.format === 2 || state.format === 2))
  )
    audioEpoch++;
  broadcast({ state, action });
  profile();
}
setInterval(() => attempts.clear(), 60000).unref();
export function stop(reason) {
  let o = output;
  if (!o) return;
  output = null;
  roles.delete(o.token);
  clearInterval(o.flush);
  clearTimeout(o.limit);
  try {
    o.report?.close(!!o.encoded);
  } catch {
    reason += " · Field summary write failed";
  }
  clearTimeout(o.startup);
  if (state.sponsor)
    try {
      save();
    } catch {}
  clearTimeout(o.sealTimeout);
  clearTimeout(o.finishTimeout);
  o.uplink?.close();
  if (!o.backup?.writableEnded) o.backup?.end();
  if (o.uplink && env.PROCAST_NO_LISTEN !== "1")
    console.log("Sender stopped. Check End Stream in Studio.");
  o.browser?.close().catch(() => {});
  o.ff?.stdin.end();
  setTimeout(() => {
    if (o.ff?.exitCode === null) o.ff.kill("SIGKILL");
  }, 5000).unref();
  broadcast({
    ...health(),
    health: reason,
    issue: [
      o.diskWarning,
      /fail|timed out|disconnect|unable|could not|error|queue full/i.test(
        reason,
      )
        ? reason
        : "",
    ]
      .filter(Boolean)
      .join(" · "),
  });
  console.log(reason);
}
function enqueue(o, data) {
  if (o.sealed) return;
  if (!o.queue.enqueue(data)) stop("Delay queue full");
}
function complete(o) {
  if (o !== output || !o.encoded || (o.uplink && !o.delivered)) return;
  if (o.backup && !o.backup.writableFinished) {
    if (!o.backup.writableEnded) {
      o.backup.once("finish", () => complete(o));
      o.backup.once("error", () => complete(o));
      o.backup.end();
    }
    return;
  }
  stop(
    o.uplink
      ? "Delayed output finished · Confirm ending in YouTube Studio"
      : field
        ? "Field test ended · See " +
          o.report.name +
          " · " +
          o.report.fifty +
          "/" +
          o.report.samples +
          " samples with 50 fresh feeds"
        : "Local recording finished",
  );
}
async function launch(
  seconds,
  streamKey,
  owner,
  quality = "full",
  dual = false,
  hours = 0,
) {
  let o = (output = {
    status: "Starting compositor",
    owner: youtubeTest ? owner : null,
    token: randomBytes(32).toString("hex"),
    queue: new DelayQueue(seconds),
    delay: seconds * 1000,
  });
  roles.set(o.token, "engine");
  broadcast(health());
  try {
    let browser = await chromium.launch({
      channel: env.CHROME_CHANNEL || "chrome",
      args: [
        "--autoplay-policy=no-user-gesture-required",
        "--disable-background-timer-throttling",
      ],
    });
    if (o !== output) return browser.close();
    o.browser = browser;
    const remote = live || youtubeTest || !!youtubeKey;
    if (remote) {
      const Sender = dual ? DualUplink : Uplink;
      o.uplink = new Sender({
        key: streamKey || youtubeKey,
        fixedTarget: lane === "auto" ? null : lane === "backup",
        retries: youtubeTest ? 0 : 5,
        notify(event, attempt, seconds) {
          if (o !== output) return;
          if (event === "sending") {
            clearTimeout(o.startup);
            o.sending = true;
            o.warning = dual
              ? o.uplink.warning
              : lane !== "auto"
                ? "Paired encoder · " + lane + " only"
                : o.uplink.backup
                  ? "YouTube backup ingest active"
                  : "";
            o.status = "Sending to YouTube · Confirm in Studio";
            if (youtubeTest && !o.limit)
              o.limit = setTimeout(() => {
                if (output === o)
                  stop("3-minute test finished • End stream in YouTube Studio");
              }, 180000);
          } else {
            o.sending = false;
            o.warning = dual
              ? o.uplink.warning
              : "Uplink lost · " +
                (o.uplink.backup ? "Backup" : "Primary") +
                " retry " +
                attempt +
                "/5 after " +
                seconds +
                "s at next keyframe";
            o.status = "Reconnecting";
          }
          broadcast(health());
        },
        finished(ok) {
          if (output !== o) return;
          if (!ok)
            return stop(
              "YouTube connection failed · Check Studio and restart manually",
            );
          o.delivered = true;
          complete(o);
        },
      });
      streamKey = null;
      o.startup = setTimeout(() => {
        if (o === output) stop("YouTube connection timed out");
      }, 45000 + o.delay);
      if (live) {
        o.backupName = "program-" + Date.now() + ".flv";
        const backup = (o.backup = fs.createWriteStream(o.backupName, {
          flags: "wx",
          mode: 0o600,
        }));
        backup.on("error", () => {
          o.backup = null;
          o.backupName = "";
          o.diskWarning = "Local recording unavailable · Check disk space";
          if (o === output) broadcast(health());
        });
      }
    }
    if (field) o.report = new FieldReport(hours);
    const { rate, args } = encoding(
      remote || field ? quality : "local",
      !!env.NVENC,
    );
    const dest = field
      ? "pipe:3"
      : remote
        ? "pipe:1"
        : "program-" + Date.now() + ".flv";
    let ff = (o.ff = spawn(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-progress",
        remote ? "pipe:3" : "pipe:1",
        ...(remote ? ["-re"] : []),
        "-f",
        "webm",
        "-i",
        "pipe:0",
        ...args,
        ...(remote || field ? ["-flvflags", "no_duration_filesize"] : []),
        "-f",
        "flv",
        dest,
      ],
      { stdio: ["pipe", "pipe", "pipe", "pipe"] },
    ));
    if (field) ff.stdio[3].resume();
    if (remote) {
      ff.stdout.on("data", (data) => {
        if (output !== o) return;
        if (o.backup) {
          if (o.backup.writableLength > 12000000) {
            o.backup.destroy();
            o.backup = null;
            o.backupName = "";
            o.diskWarning = "Disk too slow · Recording incomplete";
            broadcast(health());
          } else o.backup.write(data);
        }
        try {
          o.uplink.push(data);
        } catch {
          stop("Output relay error");
        }
      });
      ff.stdout.on("end", () => {
        if (output === o && o.ending) o.uplink.end();
      });
    }
    let fail = () => {
      if (o === output)
        stop("Output failed • check FFmpeg, encoder and destination");
    };
    ff.on("error", fail);
    ff.on("close", (code) => {
      if (o !== output) return;
      if (!o.ending || code !== 0) return fail();
      o.encoded = true;
      complete(o);
    });
    ff.stdin.on("error", fail);
    ff.stderr.resume();
    (remote ? ff.stdio[3] : ff.stdout).on("data", (d) => {
      if (o !== output) return;
      if (o.finishing) return;
      let values = Object.fromEntries(
        d
          .toString()
          .trim()
          .split("\n")
          .map((x) => x.split("=")),
      );
      o.encodeFps = values.fps || o.encodeFps;
      o.drops = values.drop_frames || o.drops;
      o.status =
        (field
          ? "Local test · " +
            Math.floor((performance.now() - o.report.start) / 60000) +
            " min · peak " +
            o.report.peak +
            " feeds"
          : remote
            ? o.sending
              ? "Sending to YouTube"
              : "Connecting to YouTube"
            : "Local file") +
        " • " +
        (values.bitrate || "…") +
        " • " +
        (values.fps || 0) +
        " fps • dropped " +
        (values.drop_frames || 0) +
        (remote
          ? " · " +
            rate / 1000 +
            " Mbps target" +
            (dual ? " · " + o.uplink.label : "")
          : "");
      broadcast(health());
    });
    o.status = seconds
      ? "Building delay • " + seconds + "s"
      : "Starting encoder";
    broadcast(health());
    o.flush = setInterval(() => {
      if (o.ending) return;
      if (o.sealed && Date.now() - (o.finishTick || 0) > 400) {
        o.finishTick = Date.now();
        const remaining = o.queue.remaining(-1);
        o.status = "Finishing · " + remaining + "s of delayed video left";
        broadcast(health());
      }
      if (
        !o.finishing &&
        o.delay &&
        o.queue.length &&
        !o.sent &&
        Date.now() - (o.lastTick || 0) > 900
      ) {
        o.lastTick = Date.now();
        o.status = "Building delay • " + o.queue.remaining(0) + "s remaining";
        broadcast(health());
      }
      if (o.queue.flush(ff.stdin)) o.sent = true;
      if (o.sealed && !o.queue.length) {
        o.ending = true;
        o.status = "Finishing · flushing encoder";
        broadcast(health());
        ff.stdin.end();
      }
    }, 20);
    let tab = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
    });
    await tab.addInitScript((token) => (window.engineToken = token), o.token);
    await tab.goto("http://127.0.0.1:" + port + "/#engine");
    setTimeout(() => {
      if (o === output && !o.socket) fail();
    }, 10000).unref();
  } catch {
    if (o === output) stop("Unable to start Chrome compositor");
  }
}
if (env.NODE_ENV !== "test" && env.PROCAST_NO_LISTEN !== "1")
  server.listen(port, env.HOST || "127.0.0.1", () =>
    console.log("Studio http://127.0.0.1:" + port),
  );

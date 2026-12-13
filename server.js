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
  dir = env.DIRECTOR_TOKEN || randomBytes(16).toString("hex");
if (real && !/^\d{6}$/.test(room))
  throw Error("ROOM_CODE must have six digits");
if (!env.DIRECTOR_TOKEN) console.log("Local director token", dir);
const roles = new Map([[dir, "director"]]);
for (let r of ["stats", "media"]) {
  let token = env[r.toUpperCase() + "_TOKEN"];
  if (token) {
    if (roles.has(token)) throw Error("Use unique tokens");
    roles.set(token, r);
  }
}
let state =
  !["test", "rehearsal"].includes(env.NODE_ENV) && fs.existsSync("match.json")
    ? JSON.parse(fs.readFileSync("match.json"))
    : initial();
state.playing = false;
state.sponsor = "";
const files = {
    "/": "index.html",
    "/model.js": "model.js",
    "/studio.js": "studio.js",
    "/icons.js": "icons.js",
    "/style.css": "style.css",
    "/scenes.png": "scenes.png",
  },
  assets = {},
  phones = new Map(),
  operators = new Set(),
  attempts = new Map();
let output = null;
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
      "Stopped • " + (env.YOUTUBE_KEY ? "YouTube RTMPS" : "Local FLV"),
    running: !!output,
  };
}
function inventory() {
  return Object.fromEntries([...phones].map(([n, w]) => [n, w.name]));
}
function profile() {
  for (let [n, w] of phones) {
    let high = n === state.program || n === state.preview;
    if (high !== w.high) {
      w.high = high;
      send(w, { high });
    }
  }
}
function save() {
  if (["test", "rehearsal"].includes(env.NODE_ENV)) return;
  fs.writeFileSync("match.tmp", JSON.stringify(state));
  fs.renameSync("match.tmp", "match.json");
}
export const server = http.createServer(async (req, res) => {
  try {
    let path = req.url,
      asset = path.match(/^\/asset\/(music|logo|ad)$/)?.[1];
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method === "POST" && asset) {
      if (
        !["director", "media"].includes(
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
          logo: /^image\/(jpeg|png|webp)$/,
        }[asset].test(type)
      ) {
        res.writeHead(415).end();
        return;
      }
      let chunks = [],
        size = 0;
      for await (let b of req) {
        if ((size += b.length) > 80 * 1024 ** 2) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(b);
      }
      let url = "/media/" + randomBytes(20).toString("hex");
      assets[asset] = { url, type, data: Buffer.concat(chunks) };
      broadcast({ asset, url });
      res.writeHead(204).end();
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
const assigned = new Map();
export const hub = new WebSocketServer({
  server,
  maxPayload: 4 * 1024 * 1024,
  perMessageDeflate: false,
});
hub.on("connection", (w, req) => {
  if (
    req.url !== "/control" ||
    (req.headers.origin &&
      !["http://" + req.headers.host, "https://" + req.headers.host].includes(
        req.headers.origin,
      ))
  )
    return w.close();
  let ip = req.socket.remoteAddress,
    timeout = setTimeout(() => {
      if (!w.role) w.close();
    }, 6000);
  w.on("error", () => w.terminate());
  w.on("close", () => {
    clearTimeout(timeout);
    operators.delete(w);
    if (w.slot && phones.get(w.slot) === w) {
      phones.delete(w.slot);
      broadcast({ names: inventory() });
    }
    if (output?.socket === w) stop("Compositor disconnected");
  });
  w.on("message", (data, binary) => {
    try {
      if (!w.role) {
        if (binary || data.length > 512 || (attempts.get(ip) || 0) > 30)
          return w.close();
        let [op, key, name] = JSON.parse(data);
        if (op === "auth" && roles.has(key)) {
          w.role = roles.get(key);
          operators.add(w);
          w.page = 0;
          send(w, {
            role: w.role,
            rehearsal: env.NODE_ENV === "rehearsal" && !env.YOUTUBE_KEY,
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
          }
          return;
        }
        if (
          op === "join" &&
          real &&
          key === room &&
          typeof name === "string" &&
          /^[a-zA-Z0-9 _-]{1,20}$/.test(name) &&
          phones.size < 50 &&
          !Object.values(inventory()).includes(name)
        ) {
          let n = assigned.get(name);
          if (!n) {
            n = assigned.size + 1;
            if (n > 50) return w.close(4003, "All slots reserved");
            assigned.set(name, n);
          }
          w.slot = n;
          w.name = name;
          w.role = "phone";
          phones.set(n, w);
          profile();
          broadcast({ names: inventory() });
          return;
        }
        attempts.set(ip, (attempts.get(ip) || 0) + 1);
        return w.close(4003, "Invalid access or duplicate observer");
      }
      if (w.role === "phone") {
        if (!binary || data.length < 2 || ![1, 2, 3].includes(data[0]))
          return w.close();
        let n = w.slot,
          packet = Buffer.concat([Buffer.from([n]), data]);
        for (let o of operators) {
          let selected = n === state.program || n === state.preview,
            grid = Math.floor((n - 1) / 10) === o.page;
          if (
            o.bufferedAmount < 2500000 &&
            o.readyState === 1 &&
            (data[0] === 3 ? n === state.program : selected || grid)
          )
            o.send(packet);
        }
        return;
      }
      if (binary) {
        if (w.role === "director" && data.length === 4098) {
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
      let action = JSON.parse(data),
        [op, v, i] = action;
      if (op === "watch") {
        if (Number.isInteger(v) && v >= -1 && v < 5) w.page = v;
        return;
      }
      if (op === "stream" && w.role === "director") {
        if (v && !output && Number.isInteger(i) && i >= 0 && i <= 180)
          launch(i);
        else if (!v) stop("Stopped by director");
        return;
      }
      if (w.role === "engine" && !(op === "ad" && v === "")) return;
      let next = change(
        structuredClone(state),
        action,
        w.role === "engine" ? "director" : w.role,
      );
      state = next;
      save();
      broadcast({ state, action });
      profile();
    } catch (e) {
      if (!w.role) w.close();
      else send(w, { error: e.message });
    }
  });
});
setInterval(() => attempts.clear(), 60000).unref();
export function stop(reason) {
  let o = output;
  if (!o) return;
  output = null;
  roles.delete(o.token);
  clearInterval(o.flush);
  o.browser?.close().catch(() => {});
  o.ff?.stdin.end();
  setTimeout(() => {
    if (o.ff?.exitCode === null) o.ff.kill("SIGKILL");
  }, 5000).unref();
  broadcast({ running: false, health: reason });
  console.log(reason);
}
function enqueue(o, data) {
  o.bytes += data.length;
  if (o.bytes > 320 * 1024 ** 2) return stop("Delay queue full");
  o.queue.push({ data, due: Date.now() + o.delay });
}
async function launch(seconds) {
  let o = (output = {
    status: "Starting compositor",
    token: randomBytes(32).toString("hex"),
    queue: [],
    bytes: 0,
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
    let dest = env.YOUTUBE_KEY
      ? "rtmps://a.rtmps.youtube.com/live2/" + env.YOUTUBE_KEY
      : "program-" + Date.now() + ".flv";
    let ff = (o.ff = spawn("ffmpeg", [
      "-loglevel",
      "error",
      "-progress",
      "pipe:1",
      "-f",
      "webm",
      "-i",
      "pipe:0",
      "-vf",
      "scale=1920:1080,fps=60",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      env.NVENC ? "h264_nvenc" : "libx264",
      "-preset",
      env.NVENC ? "p4" : "veryfast",
      "-g",
      "120",
      "-b:v",
      "7000k",
      "-minrate",
      "7000k",
      "-maxrate",
      "7000k",
      "-bufsize",
      "14000k",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      "-b:a",
      "160k",
      "-f",
      "flv",
      dest,
    ]));
    let fail = () => {
      if (o === output)
        stop("Output failed • check FFmpeg, encoder and destination");
    };
    ff.on("error", fail);
    ff.on("exit", fail);
    ff.stdin.on("error", fail);
    ff.stderr.resume();
    ff.stdout.on("data", (d) => {
      if (o !== output) return;
      let values = Object.fromEntries(
        d
          .toString()
          .trim()
          .split("\n")
          .map((x) => x.split("=")),
      );
      o.status =
        (env.YOUTUBE_KEY ? "RTMPS" : "Local file") +
        " • " +
        (values.bitrate || "…") +
        " • " +
        (values.fps || 0) +
        " fps • dropped " +
        (values.drop_frames || 0);
      broadcast(health());
    });
    o.status = "Encoding • " + seconds + "s delay";
    broadcast(health());
    o.flush = setInterval(() => {
      while (o.queue[0]?.due <= Date.now() && !ff.stdin.writableNeedDrain) {
        let { data } = o.queue.shift();
        o.bytes -= data.length;
        ff.stdin.write(data);
      }
    }, 20);
    let tab = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
    });
    await tab.addInitScript((token) => (window.engineToken = token), o.token);
    await tab.goto("http://127.0.0.1:" + port + "/#engine");
    setTimeout(() => {
      if (o === output && !o.socket) fail();
    }, 10000);
  } catch {
    if (o === output) stop("Unable to start Chrome compositor");
  }
}
if (env.NODE_ENV !== "test")
  server.listen(port, env.HOST || "127.0.0.1", () =>
    console.log("Studio http://127.0.0.1:" + port),
  );

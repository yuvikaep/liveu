// Each relay carries guest packets only. There is no upstream route into the director HTTP server.
import { EventEmitter } from "node:events";
import WebSocket from "ws";

export function checkOrigin(value) {
  if (
    typeof value !== "string" ||
    !/^https:\/\/[a-z0-9.-]+(:8443)?$/.test(value) ||
    !value.includes(".") ||
    new URL(value).origin !== value
  )
    throw Error(
      "Use a dedicated HTTPS hostname with no path for each cloud origin",
    );
  return value;
}
export function watch(socket) {
  let seen = Date.now();
  socket.on("pong", () => {
    seen = Date.now();
  });
  const clock = setInterval(() => {
    if (Date.now() - seen > 7000) socket.terminate();
    else if (socket.readyState === 1) socket.ping();
  }, 2000);
  clock.unref();
  socket.once("close", () => clearInterval(clock));
}
function control(socket, ...args) {
  if (socket.readyState !== 1) return;
  if (socket.bufferedAmount > 6000000) return socket.terminate();
  socket.send(JSON.stringify(args));
}

// Relay side. Accept the first text join before allocating a studio peer.
// Drop delta frames through the next IDR when the studio falls behind.
export class Relay {
  constructor() {
    this.peers = new Map();
    this.serial = 0;
  }
  attach(socket, token) {
    this.link = socket;
    this.token = token;
    watch(socket);
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      if (socket !== this.link) return;
      this.link = this.token = null;
      for (const peer of this.peers.values()) peer.terminate();
      this.peers.clear();
      this.change?.();
    });
    socket.on("message", (data, binary) => {
      if (this.link !== socket) return;
      try {
        if (binary || data.length > 8192) throw Error();
        const [op, id, value, reason] = JSON.parse(data);
        const w = this.peers.get(id);
        if (!w || w.readyState !== 1) return;
        if (op === "close") w.close(value || 1012, reason || "");
        else if (op === "text") {
          const msg = JSON.parse(value);
          if (typeof msg.high === "boolean") w.priority = msg.high;
          w.send(value);
        } else if (op === "ping") w.ping(value);
      } catch {
        socket.terminate();
      }
    });
    control(socket, "ready");
  }
  accept(w, native) {
    const link = this.link;
    if (!link || link.readyState !== 1) return w.terminate();
    const id = ++this.serial;
    let joined = false,
      skip = false,
      bytes = 0,
      start = Date.now();
    const timer = setTimeout(() => w.terminate(), 6000);
    timer.unref();
    w.on("error", () => w.terminate());
    w.on("close", () => {
      clearTimeout(timer);
      if (this.peers.delete(id)) control(link, "gone", id);
    });
    w.on("pong", (data) => {
      if (joined && /^\d{1,16}$/.test(data.toString()))
        control(link, "pong", id, data.toString());
    });
    w.on("message", (data, binary) => {
      if (link !== this.link || w.readyState !== 1) return;
      if (!joined) {
        try {
          if (binary || data.length > 512) throw Error();
          const [op, token] = JSON.parse(data);
          if (op !== "join" || token !== this.token || this.peers.size >= 64)
            throw Error();
        } catch {
          return w.close(4003, "Invalid invite or relay full");
        }
        clearTimeout(timer);
        joined = true;
        this.peers.set(id, w);
        return control(link, "open", id, native, data.toString());
      }
      if (Date.now() - start > 1000) {
        bytes = 0;
        start = Date.now();
      }
      if ((bytes += data.length) > 4000000)
        return w.close(4003, "Feed rate exceeded");
      if (!binary) {
        if (data.length >= 1024) return w.close(4003, "Invalid control");
        return control(link, "message", id, data.toString());
      }
      const kind = data[0] & 127;
      if (
        link.bufferedAmount >
        (w.priority ? 1700000 : kind === 1 || kind === 6 ? 1100000 : 350000)
      ) {
        if (kind === 1 || kind === 2) skip = true;
        return;
      }
      if (skip && kind === 2) {
        if (data[0] & 128 && Date.now() - (w.syncAt || 0) > 500) {
          w.syncAt = Date.now();
          w.send(JSON.stringify({ requestKey: true }));
        }
        return;
      }
      if (kind === 1) skip = false;
      const header = Buffer.allocUnsafe(4);
      header.writeUInt32BE(id);
      if (link.readyState === 1) link.send(Buffer.concat([header, data]));
    });
  }
}
class GuestPeer extends EventEmitter {
  constructor(socket, id, peers) {
    super();
    this.readyState = 1;
    this.bufferedAmount = 0;
    this.send = (value) => control(socket, "text", id, value);
    this.ping = (value) => control(socket, "ping", id, value);
    this.close = (code, reason) => {
      if (this.readyState === 1) control(socket, "close", id, code, reason);
      this.gone();
    };
    this.terminate = () => this.close(1012);
    this.gone = () => {
      if (!peers.delete(id)) return;
      this.readyState = 3;
      this.emit("close");
    };
  }
}
export function receive(socket, hub, ready) {
  const peers = new Map();
  socket.on("close", () => {
    for (const peer of peers.values()) peer.gone();
  });
  socket.on("message", (data, binary) => {
    try {
      if (binary) {
        const peer = peers.get(data.readUInt32BE(0));
        peer?.emit("message", data.subarray(4), true);
        return;
      }
      if (data.length > 8192) throw Error();
      const [op, id, value, hello] = JSON.parse(data);
      if (op === "ready") return ready();
      if (op === "open") {
        if (peers.has(id) || peers.size >= 64 || !Number.isInteger(id))
          throw Error();
        const peer = new GuestPeer(socket, id, peers);
        peers.set(id, peer);
        hub.emit("connection", peer, {
          url: "/control",
          webGuest: true,
          observerOnly: true,
          nativeGuest: value === true,
          headers: {},
          socket: {},
        });
        peer.emit("message", Buffer.from(hello), false);
      } else if (op === "message")
        peers.get(id)?.emit("message", Buffer.from(value), false);
      else if (op === "gone") peers.get(id)?.gone();
      else if (op === "pong") peers.get(id)?.emit("pong", Buffer.from(value));
    } catch {
      socket.terminate();
    }
  });
}

// Maintain two independent outbound TLS links so backup readiness can be probed before a failure.
export class CloudLinks {
  constructor(
    guests,
    config,
    dial = (url, options) => new WebSocket(url, options),
  ) {
    this.guests = guests;
    this.dial = dial;
    this.origin = checkOrigin(config.origin);
    this.nodes = [config.primary, config.backup].map((host) => ({
      origin: checkOrigin(host),
      up: false,
    }));
    if (
      new Set([this.origin, ...this.nodes.map((n) => n.origin)]).size !== 3 ||
      !/^[a-f0-9]{64}$/.test(config.secret)
    )
      throw Error("Check cloud origins and 64-character hex secret");
    this.secret = config.secret;
  }
  start() {
    for (const node of this.nodes) this.connect(node);
  }
  connect(node) {
    if (this.stopped) return;
    const g = this.guests;
    const socket = (node.socket = this.dial(
      node.origin.replace("https:", "wss:") + "/studio",
      {
        headers: {
          Authorization: "Bearer " + this.secret,
          "X-ProCast-Session": g.token,
          "X-ProCast-Code": g.roomCode || "",
        },
        handshakeTimeout: 6000,
        perMessageDeflate: false,
        maxPayload: 4194308,
      },
    ));
    socket.on("error", () => socket.terminate());
    socket.once("open", () => watch(socket));
    const timeout = setTimeout(() => socket.terminate(), 10000);
    receive(socket, g.hub, () => {
      if (this.stopped) return;
      clearTimeout(timeout);
      node.up = true;
      g.origin = this.origin;
      g.changed();
    });
    socket.on("close", () => {
      clearTimeout(timeout);
      node.up = false;
      if (this.stopped) return;
      g.check = "";
      if (!this.nodes.some((n) => n.up)) g.origin = "";
      g.changed();
      node.retry = setTimeout(() => this.connect(node), 2500);
      node.retry.unref();
    });
  }
  stop() {
    this.stopped = true;
    for (const n of this.nodes) {
      clearTimeout(n.retry);
      n.socket?.terminate();
    }
  }
}

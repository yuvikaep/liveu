import { joinCodeHandler } from "./join-code.js";
import { createServer } from "node:https";
import { X509Certificate, randomBytes, timingSafeEqual } from "node:crypto";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { WebSocketServer } from "ws";

export function addresses() {
  return [
    ...new Set(
      Object.values(networkInterfaces())
        .flat()
        .filter(
          (a) =>
            a &&
            !a.internal &&
            a.family === "IPv4" &&
            /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(a.address),
        )
        .map((a) => a.address),
    ),
  ];
}
// A carrier can assign a 100.x address too. Only accept a local tunnel interface.
export function tunnelIP(address) {
  if (typeof address !== "string" || !isIPv4(address)) return false;
  const [a, b] = address.split(".").map(Number);
  return a === 100 && b >= 64 && b <= 127;
}
export function remoteAddresses(interfaces = networkInterfaces()) {
  return [
    ...new Set(
      Object.entries(interfaces)
        .filter(([name]) => /^(?:utun|tun|tailscale)\d+$/.test(name))
        .flatMap(([, items]) => items || [])
        .filter(
          (item) =>
            !item.internal && item.family === "IPv4" && tunnelIP(item.address),
        )
        .map((item) => item.address),
    ),
  ];
}
export function acceptsRemote(req, token) {
  const value = req.headers["x-procast-invite"];
  return (
    tunnelIP(req.socket.remoteAddress) &&
    typeof value === "string" &&
    /^[0-9a-f]{32}$/.test(value) &&
    !!token &&
    timingSafeEqual(Buffer.from(token), Buffer.from(value))
  );
}
export function credentials(root) {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const file = path.join(root, "identity.pem");
  if (!fs.existsSync(file)) {
    const tmp = fs.mkdtempSync(path.join(root, "init-"));
    try {
      const key = path.join(tmp, "key.pem"),
        cert = path.join(tmp, "studio.pem");
      execFileSync(
        "openssl",
        [
          "req",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-nodes",
          "-sha256",
          "-days",
          "365",
          "-subj",
          "/CN=ProCast Observer",
          "-keyout",
          key,
          "-out",
          cert,
        ],
        { stdio: "ignore", timeout: 12000 },
      );
      fs.writeFileSync(
        file,
        Buffer.concat([fs.readFileSync(key), fs.readFileSync(cert)]),
        { mode: 0o600, flag: "wx" },
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  const pem = fs.readFileSync(file, "utf8");
  const cert = pem.slice(pem.indexOf("-----BEGIN CERTIFICATE-----"));
  const x = new X509Certificate(cert);
  if (Date.parse(x.validTo) < Date.now())
    throw Error("Studio certificate expired");
  return {
    cert,
    key: pem.slice(0, pem.indexOf("-----BEGIN CERTIFICATE-----")),
    fingerprint:x.fingerprint256.replaceAll(":", ""),
    pin: x.fingerprint256.replaceAll(":", "").slice(0, 24),
  };
}
// This listener accepts Android publishers only. It has no HTTP assets or operator API.
export class Wireless {
  constructor(hub, port, changed, remote = false) {
    this.remote = remote;
    this.addresses = remote ? remoteAddresses : addresses;
    this.hub = hub;
    this.port = port;
    this.changed = changed;
    this.sockets = new Set();
  }
  info() {
    return {
      choices: this.addresses(),
      ...(this.remote && this.host ? { token: this.token } : {}),
      port: this.port,
      host: this.host || "",
      pin: this.host ? this.pin : "",
      ...(!this.remote&&this.host?{fingerprint:this.fingerprint}:{}),
      starting: !!this.pending,
    };
  }
  start(host) {
    if (this.server || this.pending || !this.addresses().includes(host))
      throw Error(
        this.remote
          ? "Connect Tailscale and refresh the address list."
          : "Choose an available local network address",
      );
    const { cert, key, pin, fingerprint } = credentials(".procast-observer");
    const web = (this.server = createServer(
      { cert, key, minVersion: "TLSv1.2", handshakeTimeout: 6000 },
      (req, res) => { if (!this.joinHandler?.(req,res)) res.writeHead(404).end(); },
    ));
    const ws = (this.ws = new WebSocketServer({
      noServer: true,
      maxPayload: 4 * 1024 * 1024,
      perMessageDeflate: false,
    }));
    if (!this.remote && this.roomCode) {
      this.joinHandler = joinCodeHandler(() => this.host ? {
        code: this.roomCode,
        invite: 'procastios://join?' + new URLSearchParams({host:this.host,port:String(this.port),pin:fingerprint,room:this.roomCode}),
      } : null);
    }
    this.pending = true;
    if (this.remote) this.token = randomBytes(16).toString("hex");
    web.maxConnections = 70;
    web.headersTimeout = 7000;
    web.on("connection", (socket) => {
      this.sockets.add(socket);
      socket.once("close", () => this.sockets.delete(socket));
    });
    web.on("upgrade", (req, socket, head) => {
      if (
        this.server !== web ||
        !this.host ||
        req.url !== "/control" ||
        req.headers.origin !== undefined ||
        (this.remote && !acceptsRemote(req, this.token)) ||
        ws.clients.size >= 55
      )
        return socket.destroy();
      req.observerOnly = true;
      req.remoteObserver = this.remote;
      ws.handleUpgrade(req, socket, head, (w) =>
        this.hub.emit("connection", w, req),
      );
    });
    web.on("error", () => {
      if (this.server === web) {
        this.stop();
        this.changed(
          this.remote
            ? "Remote input unavailable. Check Tailscale and the port."
            : "Wi-Fi listener unavailable. Check the network and port.",
        );
      }
    });
    web.listen(this.port, host, () => {
      if (this.server !== web) return;
      this.host = host;
      this.pin = pin;
      this.fingerprint=fingerprint;
      this.pending = false;
      if (this.remote) {
        this.checkNetwork = setInterval(() => {
          if (this.server === web && !this.addresses().includes(host)) {
            this.stop();
            this.changed(
              "Private network lost. Reconnect Tailscale and enable remote input again.",
            );
          }
        }, 3000);
        this.checkNetwork.unref();
      } else if (process.platform === "darwin") {
        this.advert = spawn(
          "/usr/bin/dns-sd",
          [
            "-R",
            "ProCast-" + pin.slice(0, 6) + "-" + this.port,
            "_procast._tcp",
            "local",
            String(this.port),
            "ip=" + host,
          ],
          { stdio: "ignore" },
        );
        this.advert.on("error", () => {});
      }
      this.changed();
    });
  }
  stop() {
    clearInterval(this.checkNetwork);
    this.token = "";
    this.host = "";
    this.pin = "";
    this.pending = false;
    this.advert?.kill();
    this.advert = null;
    this.server?.close();
    this.server = null;
    for (const c of this.ws?.clients || []) {
      if (this.remote) c.revoked = true;
      c.terminate();
    }
    for (const c of this.sockets) c.destroy();
    this.ws?.close();
    this.ws = null;
    this.changed();
  }
}
export function parseVitals(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.visible !== "boolean")
    throw Error("Invalid phone telemetry");
  const val = (n, min, max) =>
    Number.isInteger(n) && n >= min && n <= max ? n : null;
  return {
    battery: val(raw.battery, 0, 100),
    temp: val(raw.temp, -100, 900),
    charging: raw.charging === true,
    visible: raw.visible,
    network: ["Wi-Fi", "Mobile", "Ethernet", "USB"].includes(raw.network)
      ? raw.network
      : "Unknown",
    profile: [
      "360p15",
      "360p30",
      "270p20",
      "720p30",
      "480p15",
      "360p12",
      "480p24",
      "360p15",
      "360p30",
      "270p20",
      "270p12",
      "1080p60",
      "1080p30",
      "360p6",
      "540p12",
      "720p12",
      "Camera 12fps",
      "Camera 5fps",
    ].includes(raw.profile)
      ? raw.profile
      : "Starting",
    audio: raw.audio === true,
    audioWanted: raw.audioWanted === true,
    queue: val(raw.queue, 0, 32000000),
  };
}

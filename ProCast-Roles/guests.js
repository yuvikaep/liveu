import { probe } from "./cloud/probe.js";
import { CloudLinks } from "./cloud/bridge.js";
import http from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { WebSocketServer } from "ws";

const apkFile = new URL("./ProCast-Observer-V5.6.apk", import.meta.url);
// Standalone publisher origin. Never proxy the director server or any of its routes.
const files = new Map(
  [
    ["/", "guest.html"],
    ["/guest.js", "guest.js"],
    ["/guest.css", "guest.css"],
    ["/publisher.js", "publisher.js"],
  ].map(([route, file]) => [
    route,
    readFileSync(new URL("./public/" + file, import.meta.url)),
  ]),
);
export function funnelOrigin(output) {
  return (
    output
      .match(/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net:8443(?=\/|\s)/i)?.[0]
      ?.toLowerCase() || ""
  );
}
export class Guests {
  constructor(hub, port, changed) {
    this.hub = hub;
    this.port = port;
    this.changed = changed;
    this.local = "http://127.0.0.1:" + port;
  }
  info() {
    return {
      local: this.ready ? this.local + "/#" + this.token : "",
      url: this.ready && this.origin ? this.origin + "/#" + this.token : "",
      starting: !!this.server && !this.ready,
      connecting: !!(this.cloud || this.tunnel) && !this.origin,
      relays: this.cloud?.nodes.map((n) => n.up),
      check: this.check || "",
      approval: this.approval || "",
      port: this.port,
    };
  }
  valid(token) {
    return (
      this.ready === true &&
      !!this.token &&
      typeof token === "string" &&
      /^[a-f0-9]{48}$/.test(token) &&
      timingSafeEqual(Buffer.from(token), Buffer.from(this.token))
    );
  }
  start() {
    if (this.server) throw Error("Web link already enabled");
    this.token = randomBytes(24).toString("hex");
    const server = (this.server = http.createServer((req, res) => {
      if (this.joinHandler?.(req, res)) return;
      if (this.cloudOnly) {
        if (req.url === "/ready")
          return res
            .writeHead(this.relayReady() ? 200 : 503, {
              "Cache-Control": "no-store",
            })
            .end();
        if (!this.relayReady()) return res.writeHead(503).end();
      }
      if (req.url === "/observer.apk" && req.method === "POST") {
        if (
          this.server !== server ||
          !this.origin ||
          req.headers.origin !== this.origin ||
          !this.valid(
            req.headers.authorization?.match(/^Bearer ([a-f0-9]{48})$/)?.[1],
          )
        )
          return res.writeHead(403).end();
        let apk;
        try {
          apk = readFileSync(apkFile);
        } catch {
          return res.writeHead(404).end();
        }
        return res
          .writeHead(200, {
            "Content-Type": "application/vnd.android.package-archive",
            "Content-Disposition":
              'attachment; filename="ProCast-Observer-V5.6.apk"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          })
          .end(apk);
      }
      const data = files.get(req.url);
      if (req.method !== "GET" || !data || this.server !== server)
        return res.writeHead(404).end();
      res
        .writeHead(200, {
          "Content-Type":
            req.url === "/"
              ? "text/html; charset=utf-8"
              : req.url.endsWith(".js")
                ? "text/javascript; charset=utf-8"
                : "text/css",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy":
            "default-src 'none'; script-src 'self'; style-src 'self'; media-src 'self' blob:; connect-src 'self' " +
            this.local.replace("http:", "ws:") +
            (this.origin ? " " + this.origin.replace("https:", "wss:") : "") +
            "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
          "Permissions-Policy":
            "microphone=(self), camera=(self), display-capture=(self), geolocation=()",
        })
        .end(data);
    }));
    const ws = (this.ws = new WebSocketServer({
      noServer: true,
      maxPayload: 4 * 1024 * 1024,
      perMessageDeflate: false,
    }));
    server.maxConnections = 90;
    server.headersTimeout = 6000;
    server.on("upgrade", (req, socket, head) => {
      if (this.cloudOnly) {
        if (req.url === "/studio") return this.handleStudio(req, socket, head);
        if (!this.relayReady()) return socket.destroy();
      }
      const origin = req.headers.origin;
      const native =
        origin === undefined &&
        !!this.origin &&
        this.valid(req.headers["x-procast-invite"]);
      if (
        this.server !== server ||
        !this.ready ||
        req.url !== "/control" ||
        (!native &&
          (!origin ||
            ((this.cloudOnly || origin !== this.local) &&
              origin !== this.origin))) ||
        ws.clients.size >= 64
      )
        return socket.destroy();
      req.observerOnly = true;
      req.webGuest = true;
      req.nativeGuest = native;
      ws.handleUpgrade(req, socket, head, (w) =>
        this.hub.emit("connection", w, req),
      );
    });
    server.on("error", () => {
      if (this.server === server)
        this.stop(
          "Web link port unavailable. Close any other session and retry.",
        );
    });
    server.listen(this.port, this.cloudOnly ? "0.0.0.0" : "127.0.0.1", () => {
      if (this.server !== server) return;
      this.ready = true;
      this.changed();
    });
    this.changed();
  }
  // Foreground Funnel is opt-in and terminates with this session. No stored credentials.
  publish() {
    if (!this.ready || this.tunnel || this.cloud || this.origin)
      throw Error("Enable a local link first or close the existing link");
    if (existsSync("cloud.local.json")) {
      const config = JSON.parse(readFileSync("cloud.local.json", "utf8"));
      this.cloud = new CloudLinks(this, config);
      this.cloud.start();
      this.changed();
      return;
    }
    const override = process.env.PROCAST_WEB_ORIGIN;
    if (override) {
      const u = new URL(override);
      if (
        u.protocol !== "https:" ||
        u.origin !== override ||
        u.username ||
        u.password
      )
        throw Error(
          "Use a dedicated https:// host without a path for PROCAST_WEB_ORIGIN",
        );
      this.origin = u.origin;
      this.changed();
      return;
    }
    const cli =
      [
        "/opt/homebrew/bin/tailscale",
        "/usr/local/bin/tailscale",
        "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
      ].find(existsSync) || "tailscale";
    const child = (this.tunnel = spawn(
      cli,
      ["funnel", "--https=8443", this.local],
      {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          USER: process.env.USER,
        },
      },
    ));
    let output = "";
    const log = (chunk) => {
      if (this.tunnel !== child || this.origin) return;
      output = (output + chunk).slice(-8192);
      const grant = output.match(
        /https:\/\/login\.tailscale\.com\/[^\s"'<>]+/,
      )?.[0];
      if (grant) this.approval = grant;
      const origin = funnelOrigin(output);
      if (origin) {
        this.origin = origin;
        this.approval = "";
        clearTimeout(this.timer);
      }
      this.changed();
    };
    child.stdout.on("data", log);
    child.stderr.on("data", log);
    const fail = () => {
      if (this.tunnel === child)
        this.stop(
          "Internet link unavailable. Check Tailscale sign-in, Funnel access and port 8443. Enable a new link to retry.",
        );
    };
    child.on("error", fail);
    child.on("exit", fail);
    this.timer = setTimeout(fail, 120000);
    this.timer.unref();
    this.changed();
  }
  async testInternet() {
    if (!this.origin || this.check === "Testing…") return;
    const { origin, token } = this;
    this.check = "Testing…";
    this.changed();
    let result;
    try {
      await probe(origin, token);
      result =
        "From Mac: HTTPS, APK hash and both WSS upgrades passed. Test outside Wi-Fi too.";
    } catch {
      result =
        "Public check failed. Verify DNS, TLS, guest origin, APK and WebSocket proxy.";
    }
    if (this.token === token && this.origin === origin) {
      this.check = result;
      this.changed();
    }
  }
  stop(message) {
    this.check = "";
    clearTimeout(this.timer);
    this.cloud?.stop();
    this.cloud = null;
    this.ready = false;
    this.token = "";
    this.origin = "";
    this.approval = "";
    const child = this.tunnel;
    this.tunnel = null;
    child?.kill("SIGINT");
    const server = this.server;
    this.server = null;
    server?.close();
    server?.closeAllConnections();
    for (const w of this.ws?.clients || []) {
      w.revoked = true;
      w.terminate();
    }
    this.ws?.close();
    this.ws = null;
    this.changed(message);
  }
}

// [type, clockwise quarter turns, JPEG]. Bound dimensions before decoding a guest image.
export function validJpeg(b) {
  if (
    b.length < 16 ||
    b.length > 400000 ||
    b[1] > 3 ||
    b.readUInt16BE(2) !== 0xffd8
  )
    return false;
  for (let i = 4; i + 10 < b.length;) {
    if (b[i] !== 255) return false;
    const tag = b[i + 1],
      size = b.readUInt16BE(i + 2);
    if (size < 2 || i + 2 + size > b.length) return false;
    if (tag === 192 || tag === 194) {
      const h = b.readUInt16BE(i + 5),
        w = b.readUInt16BE(i + 7);
      return w > 0 && h > 0 && w <= 1280 && h <= 1280 && w * h <= 1280 * 720;
    }
    if (tag === 218) return false;
    i += 2 + size;
  }
  return false;
}

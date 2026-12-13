import { spawn } from "node:child_process";

// FFmpeg keeps running during an uplink interruption. Rejoin at the next IDR
// with the FLV file header and current AVC and AAC sequence headers.
function connectSender(key, backup) {
  const child = spawn("./youtube-output", backup ? ["--backup"] : [], {
    stdio: ["pipe", "ignore", "pipe", "pipe"],
  });
  child.stdio[3].on("error", () => child.kill());
  child.stdio[3].end(key + "\n");
  return child;
}
export class Uplink {
  constructor({
    key,
    notify,
    finished,
    connect = connectSender,
    retries = 5,
    fixedTarget = null,
    clock = Date.now,
  }) {
    Object.assign(this, { key, notify, finished, connect, retries, clock });
    this.fixedTarget = fixedTarget;
    this.backup = fixedTarget === true;
    this.cache = new Map();
    this.buffer = Buffer.alloc(0);
    this.failures = 0;
    this.nextAt = 0;
    this.dead = false;
    this.ending = false;
  }
  push(chunk) {
    if (this.dead || this.ending) return;
    let data = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    if (!this.header) {
      if (data.length < 13) {
        this.buffer = data;
        return;
      }
      if (data.toString("ascii", 0, 3) !== "FLV" || data.readUInt32BE(5) !== 9)
        throw Error("Invalid encoder header");
      this.header = Buffer.from(data.subarray(0, 13));
      data = data.subarray(13);
    }
    while (data.length >= 11) {
      const n = data.readUIntBE(1, 3) + 15;
      if (n > 8 * 1024 * 1024) throw Error("Oversized encoder tag");
      if (data.length < n) break;
      if (data.readUInt32BE(n - 4) !== n - 4)
        throw Error("Invalid encoder tag");
      this.tag(data.subarray(0, n));
      data = data.subarray(n);
      if (this.dead) return;
    }
    this.buffer = data;
  }
  timed(tag, ts) {
    const out = Buffer.from(tag);
    out.writeUIntBE(ts & 0xffffff, 4, 3);
    out[7] = ts >>> 24;
    return out;
  }
  tag(tag) {
    const type = tag[0],
      config = type === 18 || ((type === 8 || type === 9) && tag[12] === 0);
    if (config) this.cache.set(type, this.timed(tag, 0));
    const ts = tag.readUIntBE(4, 3) + tag[7] * 16777216;
    if (!this.child) {
      if (
        type !== 9 ||
        tag[11] !== 0x17 ||
        tag[12] !== 1 ||
        !this.cache.has(9) ||
        !this.cache.has(8) ||
        this.clock() < this.nextAt
      )
        return;
      this.base = ts;
      const c = (this.child = this.connect(this.key, this.backup === true));
      const fail = () => this.fail(c);
      c.on("error", fail);
      c.stdin.on("error", fail);
      c.on("close", (code) => {
        if (c !== this.child || this.dead) return;
        if (this.ending && code === 0 && this.sending) {
          this.close();
          this.finished(true);
        } else fail();
      });
      c.stderr.on("data", (msg) => {
        if (
          this.dead ||
          this.child !== c ||
          this.sending ||
          !msg.toString().includes("sending")
        )
          return;
        this.sending = true;
        this.connectedAt = this.clock();
        this.notify("sending");
      });
      c.stdin.write(Buffer.concat([this.header, ...this.cache.values()]));
    }
    if (this.child.stdin.writableLength > 3000000) {
      this.fail(this.child);
      return;
    }
    if (ts >= this.base || config)
      this.child.stdin.write(this.timed(tag, Math.max(0, ts - this.base)));
  }
  fail(c) {
    if (this.dead || this.child !== c) return;
    this.child = null;
    c.stdin.destroy();
    c.kill("SIGTERM");
    if (this.sending && this.clock() - this.connectedAt >= 30000)
      this.failures = 0;
    this.sending = false;
    if (this.ending || ++this.failures > this.retries) {
      this.close();
      this.finished(false);
      return;
    }
    if (this.fixedTarget === null) this.backup = !this.backup;
    const seconds = Math.min(8, 2 ** (this.failures - 1));
    this.nextAt = this.clock() + seconds * 1000;
    this.notify("retry", this.failures, seconds);
  }
  end() {
    if (this.dead) return;
    this.ending = true;
    if (!this.child || this.buffer.length) {
      this.close();
      this.finished(false);
      return;
    }
    this.child.stdin.end();
  }
  close() {
    this.dead = true;
    this.key = null;
    const c = this.child;
    this.child = null;
    if (c) {
      c.stdin.destroy();
      if (c.exitCode == null) c.kill("SIGTERM");
    }
  }
}

// Each sender owns its FLV parser, independent retry clock and bounded pipe.
// A failed leg must never interrupt the healthy leg or make it switch destinations.
export class DualUplink {
  constructor({ notify, finished, ...options }) {
    this.notify = notify;
    this.finished = finished;
    this.status = ["connecting", "connecting"];
    this.results = [null, null];
    this.legs = [false, true].map(
      (backup, i) =>
        new Uplink({
          ...options,
          fixedTarget: backup,
          notify: (event, attempt, delay) => {
            this.status[i] =
              event === "sending" ? "sending" : "retry " + attempt;
            this.change(attempt, delay);
          },
          finished: (ok) => {
            if (this.closed) return;
            this.results[i] = ok;
            this.status[i] = ok ? "finished" : "failed";
            if (this.results.every((r) => r !== null)) return this.finish();
            if (!this.ending) this.change();
            else if (ok && !this.timer)
              this.timer = setTimeout(() => this.finish(), 5000);
          },
        }),
    );
  }
  get label() {
    return "Primary " + this.status[0] + " · Backup " + this.status[1];
  }
  get warning() {
    return this.status.every((s) => s === "sending") ? "" : this.label;
  }
  change(attempt, delay) {
    if (!this.closed && !this.ending)
      this.notify(
        this.status.includes("sending") ? "sending" : "retry",
        attempt,
        delay,
      );
  }
  push(chunk) {
    if (this.closed || this.ending) return;
    for (const leg of this.legs) leg.push(chunk);
  }
  end() {
    if (this.closed) return;
    this.ending = true;
    for (const leg of this.legs) leg.end();
  }
  finish() {
    if (this.closed) return;
    this.close();
    this.finished(this.results.includes(true));
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    for (const leg of this.legs) leg.close();
  }
}

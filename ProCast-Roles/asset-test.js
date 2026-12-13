import { EventEmitter, once } from "node:events";
import { Readable } from "node:stream";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "procast-preset-"));
const root = process.cwd();
Object.assign(process.env, {
  SWITCHER_TOKEN: "switchTest",
  STATS_TOKEN: "statsTest",
  NODE_ENV: "test",
  PROCAST_NO_LISTEN: "1",
});
let { server, hub } = await import("./server.js");
async function api(url, token, body, type = "image/png", range) {
  const req = Readable.from(body ? [body] : []);
  Object.assign(req, {
    url,
    method: body ? "POST" : "GET",
    headers: { authorization: "Bearer " + token, "content-type": type, range },
  });
  const output = [];
  const res = new EventEmitter();
  const result = new Promise((resolve, reject) => {
    res.writeHead = (status, headers) => {
      res.status = status;
      res.headers = headers;
      return res;
    };
    res.write = (b) => {
      output.push(b);
      return true;
    };
    res.end = (b) => {
      if (b) output.push(Buffer.from(b));
      resolve({
        status: res.status,
        data: Buffer.concat(output),
        headers: res.headers,
      });
    };
    res.setHeader = () => {};
    res.destroy = reject;
  });
  server.emit("request", req, res);
  return result;
}
function login(hub) {
  const w = Object.assign(new EventEmitter(), {
    readyState: 1,
    send(data) {
      this.msg = JSON.parse(data);
    },
    action(...args) {
      this.emit("message", JSON.stringify(args), false);
    },
  });
  hub.emit("connection", w, {
    url: "/control",
    headers: {},
    socket: { remoteAddress: "test" },
  });
  w.action("auth", "switchTest");
  return w;
}
try {
  const data = fs.readFileSync("public/scenes.png");
  process.chdir(tmp);
  assert.equal((await api("/asset/logo", "statsTest", data)).status, 403);
  assert.equal((await api("/asset/ad", "switchTest", data)).status, 415);
  assert.equal((await api("/asset/team", "switchTest", data)).status, 403);
  assert.equal((await api("/asset/team", "statsTest", data)).status, 201);
  assert.equal(
    (await api("/report.pdf", "statsTest", Buffer.alloc(0))).status,
    403,
  );
  let r = await api("/asset/logo", "switchTest", data);
  assert.equal(r.status, 201);
  const id = JSON.parse(r.data).id;
  assert.deepEqual((await api("/creative/" + id)).data, data);
  const bytes = await api("/creative/" + id, null, null, null, "bytes=10-79");
  assert.equal(bytes.status, 206);
  assert.deepEqual(bytes.data, data.subarray(10, 80));
  const start = login(hub);
  process.env.NODE_ENV = "rehearsal";
  start.action(
    "preset",
    { name: "Team One", format: 0, assets: [id, "", ""], version: 0 },
    4,
  );
  start.action("show", 4, 0, 1);
  assert.equal(start.msg.state.creative, id);
  start.emit("close");
  process.env.NODE_ENV = "test";
  // Inspect the snapshot and bytes before reloading the server.
  const restored = JSON.parse(fs.readFileSync("match.json"));
  assert.equal(restored.presets[4].assets[0], id);
  assert.equal(restored.presets[4].name, "Team One");
  assert.deepEqual(fs.readFileSync(path.join("sponsor-assets", id)), data);
  process.env.NODE_ENV = "rehearsal";
  const restarted = await import("./server.js?restore");
  const second = login(restarted.hub);
  assert.equal(second.msg.state.sponsor, "");
  assert.equal(second.msg.state.presets[4].name, "Team One");
  second.action("show", 4, 0, 1);
  assert.equal(second.msg.state.creative, id);
  second.emit("close");
  console.log(
    "Restart, upload permissions, content type, byte ranges and persisted sponsor file passed",
  );
} finally {
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
}

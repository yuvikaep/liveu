import vm from "node:vm";
import fs from "node:fs";
import assert from "node:assert/strict";
const code = fs.readFileSync("public/publisher.js", "utf8");
async function test(mode, surface = "browser", deny = false) {
  const tracks = [],
    draws = [],
    messages = [],
    timers = new Map();
  let socket, join, result, processor, retry;
  const usingCard = surface === "card" || surface === "wrongDevice";
  const media = (kind) => {
    const t = {
      kind,
      stopped: false,
      stop() {
        this.stopped = true;
      },
      label: kind === "gameAudio" ? "HDMI USB Audio" : "Camera",
      getSettings: () => ({
        displaySurface: surface,
        deviceId:
          surface === "wrongDevice" && kind === "gameAudio" ? "default" : kind,
      }),
    };
    tracks.push(t);
    return {
      getTracks: () => [t],
      getVideoTracks: () => [t],
      getAudioTracks: () => (kind === "gameAudio" ? [t] : []),
    };
  };
  const g = new Proxy(
    {
      drawImage(...args) {
        draws.push(args);
      },
    },
    { get: (o, k) => o[k] || (() => {}) },
  );
  const ctx = vm.createContext({
    document: {
      createElement: () => ({
        videoWidth: 1280,
        videoHeight: 720,
        readyState: 4,
        async play() {},
        pause() {},
        load() {},
        removeAttribute() {},
      }),
    },
    location: { origin: "https://studio.example" },
    performance,
    Uint8Array,
    navigator: {
      mediaDevices: {
        async getDisplayMedia() {
          return media("screen");
        },
        async getUserMedia(options) {
          if (usingCard) {
            if (options.audio) {
              assert.equal(options.video, false);
              assert.equal(options.audio.deviceId.exact, "gameAudio");
              return media("gameAudio");
            }
            assert.equal(options.audio, false);
            return media(options.video.deviceId.exact);
          }
          assert.equal(options.audio, false);
          if (deny) throw Object.assign(Error(), { name: "NotAllowedError" });
          return media("camera");
        },
      },
    },
    AudioContext: class {
      createMediaStreamSource() {
        return { connect() {} };
      }
      createScriptProcessor() {
        return (processor = { connect() {}, disconnect() {} });
      }
      async resume() {}
      async close() {}
    },
    VideoFrame: class {
      close() {}
    },
    VideoEncoder: class {
      constructor(o) {
        this.o = o;
      }
      configure() {
        this.state = "configured";
      }
      close() {
        this.state = "closed";
      }
      encode() {
        this.o.output({
          type: "key",
          byteLength: 3,
          copyTo(b) {
            b.set([0, 1, 2]);
          },
        });
      }
    },
    WebSocket: class {
      constructor(url) {
        assert.equal(url, "wss://studio.example/control");
        socket = this;
        this.readyState = 1;
        this.bufferedAmount = 0;
      }
      send(m) {
        messages.push(m);
      }
      close() {}
    },
    clearTimeout() {
      retry = null;
    },
    setTimeout(fn) {
      retry = fn;
      return fn;
    },
    setInterval(fn, delay) {
      timers.set(fn, delay);
      return fn;
    },
    clearInterval(fn) {
      timers.delete(fn);
    },
  });
  ctx.window = ctx;
  vm.runInContext(code, ctx);
  const stop = ctx.startPublisher({
    mode,
    card: usingCard
      ? { video: "screen", face: "camera", audio: "gameAudio" }
      : null,
    guest: true,
    canvas: { getContext: () => g },
    ready: (fn) => (join = fn),
    hello: ["join", "test", "guest", "id", 5, mode],
    notice() {},
    ended: (m) => (result = m),
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert(!socket);
  if (surface === "monitor" || surface === "wrongDevice" || deny) {
    assert(!join);
    assert(result);
    assert(tracks.every((t) => t.stopped));
    return;
  }
  assert.deepEqual(
    tracks.filter((t) => t.kind !== "gameAudio").map((t) => t.kind),
    mode === "both" ? ["screen", "camera"] : [mode],
  );
  assert.equal(draws.length, tracks.length - (usingCard ? 1 : 0));
  const audio = () =>
    processor.onaudioprocess({
      inputBuffer: { getChannelData: () => new Float32Array([0, 0.5, -0.5]) },
    });
  if (usingCard) {
    audio();
    assert.equal(messages.length, 0);
  }
  join();
  socket.onopen();
  socket.onmessage({ data: '{"pending":true}' });
  for (const fn of timers.keys()) fn();
  assert.equal(messages.length, 1);
  socket.onmessage({ data: '{"high":true,"slot":3,"verified":false}' });
  for (const fn of [...timers.keys()]) fn();
  assert(messages.some((x) => x instanceof Uint8Array && x[0] === 1));
  if (usingCard) {
    audio();
    assert(!messages.some((x) => x[0] === 3));
    socket.onmessage({ data: '{"high":true,"slot":3,"verified":true}' });
    audio();
    assert(messages.some((x) => x[0] === 3 && x.length === 7));
  }
  socket.onmessage({
    data: '{"high":true,"slot":3,"timed":true,"verified":true}',
  });
  socket.onmessage({ data: '{"requestKey":true}' });
  for (const fn of [...timers.keys()]) fn();
  assert(
    messages.some(
      (x) => x instanceof Uint8Array && x[0] === 129 && x.length === 8,
    ),
  );
  if (usingCard) {
    audio();
    assert(
      messages.some(
        (x) => x instanceof Uint8Array && x[0] === 131 && x.length === 11,
      ),
    );
  }
  const old = socket;
  socket.onclose({ code: 1006 });
  assert(retry);
  const before = messages.length;
  for (const fn of timers.keys()) fn();
  if (usingCard) audio();
  assert.equal(messages.length, before);
  retry();
  assert.notEqual(socket, old);
  socket.onopen();
  socket.onmessage({ data: '{"pending":true}' });
  for (const fn of timers.keys()) fn();
  assert.equal(messages.length, before + 1);
  socket.onmessage({ data: '{"high":true,"slot":4,"verified":false}' });
  for (const fn of [...timers.keys()]) fn();
  assert(
    messages.at(-1) instanceof Uint8Array || messages.at(-1).includes("health"),
  );
  if (mode === "both") tracks.at(-1).onended();
  else stop();
  assert.equal(timers.size, 0);
  assert(tracks.every((t) => t.stopped));
}
for (const mode of ["camera", "screen", "both"]) await test(mode);
await test("screen", "card");
await test("both", "card");
await test("both", "wrongDevice");
console.log(
  "USB capture, facecam + audio, wrong device rejection and private preview isolation passed",
);
await test("screen", "monitor");
await test("both", "browser", true);
console.log(
  "Private preview, tab and camera composition, media approval, cancellation and hardware cleanup passed",
);

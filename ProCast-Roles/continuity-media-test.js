// Real media and wall clock. Delays are injected on this Mac, without any internet traffic.
import { Playout, studioReserve } from "./playout.js";
import "./public/continuity.js";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
const ff = (args, input) =>
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", ...args, "pipe:1"], {
    input,
    maxBuffer: 24 * 1024 ** 2,
  });
const src = ff([
  "-f",
  "lavfi",
  "-i",
  "testsrc2=size=640x360:rate=60",
  "-frames:v",
  "360",
  "-an",
  "-c:v",
  "libx264",
  "-preset",
  "ultrafast",
  "-tune",
  "zerolatency",
  "-x264-params",
  "aud=1:repeat-headers=1:keyint=60:scenecut=0",
  "-f",
  "h264",
]);
const pcm = ff([
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=440:sample_rate=48000",
  "-t",
  "6",
  "-f",
  "s16le",
]);
const marker = Buffer.from([0, 0, 0, 1, 9]),
  starts = [];
for (let i = src.indexOf(marker); i >= 0; i = src.indexOf(marker, i + 5))
  starts.push(i);
assert.equal(starts.length, 360);
const packets = starts.map((i, n) => ({
  t: Math.round((1000 * n) / 60),
  type: n % 60 === 0 ? 1 : 2,
  data: src.subarray(i, starts[n + 1]),
}));
for (let i = 0; i < 300; i++)
  packets.push({
    t: 20 * i,
    type: 3,
    data: pcm.subarray(i * 1920, i * 1920 + 1920),
  });
packets.sort((a, b) => a.t - b.t);
let prev = 0;
for (const p of packets) {
  const delay =
    p.t === 1000 || p.t === 3000 || p.t === 5000
      ? 850
      : p.t % 2000 >= 940 && p.t % 2000 < 1000
        ? 0
        : (p.t * 37) % 31;
  p.at = prev = Math.max(prev, p.t + delay);
  p.frame = Buffer.concat([Buffer.from([p.type]), p.data]);
}
const cadence = new DrawCadence();
for (const t of [0, 17, 33, 50, 180, 196]) cadence.draw(t);
assert.deepEqual(cadence.snapshot(), [6, 1, 130]);
const state = { program: 1, slate: false },
  blocked = new Set();
let tick = 0,
  peak = 0,
  holds = 0;
const video = [],
  audio = [],
  vt = [],
  at = [];
const guard = new ProgramContinuity();
const play = new Playout(
  (p) => {
    if (p[0] === 3) {
      audio.push(p.subarray(1));
      at.push(tick);
    } else {
      video.push(p.subarray(1));
      vt.push(tick);
      guard.frame(1, tick);
    }
  },
  () => assert.fail("unplanned resync"),
  () => tick,
  studioReserve,
);
const started = performance.now();
let next = 0;
while (tick < 8200) {
  tick = performance.now() - started;
  while (next < packets.length && packets[next].at <= tick) {
    const p = packets[next++];
    play.push(p.t, p.frame, false, 1);
    peak = Math.max(peak, play.bytes);
  }
  play.flush();
  if (vt.length && guard.update(state, blocked, tick)) holds++;
  if (vt.length === 360 && at.length === 300) break;
  await wait(4);
}
assert.equal(holds, 0);
assert.equal(play.dropped + play.resets + play.late, 0);
assert.deepEqual(Buffer.concat(audio), pcm);
assert.deepEqual(Buffer.concat(video), src);
const decoded = ff(
  ["-f", "h264", "-i", "pipe:0", "-f", "framemd5"],
  Buffer.concat(video),
)
  .toString()
  .trim()
  .split("\n")
  .filter((s) => !s.startsWith("#"));
assert.equal(decoded.length, 360);
const gap = (t) => Math.max(...t.slice(1).map((v, i) => v - t[i]));
const raw = packets.filter((p) => p.type !== 3).map((p) => p.at);
assert(gap(raw) >= 850);
console.log(
  "6 s moving H.264 + PCM, three injected 850 ms delays on local clock. 360 frames decoded, 300 audio packets, no missing payloads. Peak queue " +
    peak +
    " bytes. Max input gap " +
    gap(raw) +
    " ms. Maximum video/audio delivery gaps " +
    gap(vt).toFixed(1) +
    "/" +
    gap(at).toFixed(1) +
    " ms. Automatic holds " +
    holds +
    ".",
);
assert(gap(vt) <= 50 && gap(at) <= 50, "Local scheduling gap exceeded 50 ms");
const last = vt.at(-1);
assert.equal(guard.update(state, blocked, last + 850), false, "Brief jitter must not flash the recovery slate");
assert.equal(guard.update(state, blocked, last + 1199), false);
assert.equal(guard.update(state, blocked, last + 1200), true);
guard.frame(1, last + 2100);
assert.equal(guard.update(state, blocked, last + 2100), true);
guard.frame(1, last + 2117);
assert.equal(guard.update(state, blocked, last + 2117), false);
guard.release(1);
assert(guard.update(state, blocked, last + 2118));
for (const [change, expected] of [
  [{ slate: true }, "covered"],
  [{ sponsor: "Approved", format: 2 }, "clip"],
]) {
  assert.equal(
    guard.update({ ...state, ...change }, blocked, last + 2200),
    false,
  );
  assert.equal(guard.status, expected);
}
guard.update(state, new Set([1]), last + 2201);
assert.equal(guard.status, "covered");
const draw = (t) => {
  const parts = [];
  signalCover(
    {
      save() {},
      restore() {},
      fillText() {},
      fillRect(...args) {
        parts.push(args);
      },
    },
    t,
  );
  assert.deepEqual(parts[0], [0, 0, 1920, 1080]);
  return parts;
};
assert.notDeepEqual(draw(0), draw(100));
console.log(
  "Loss at 1200 ms switches to animated cover, two fresh frames recover, emergency cover, review and MP4 retain priority. Render commands tested without Chrome.",
);

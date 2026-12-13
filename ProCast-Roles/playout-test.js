import { Playout } from "./playout.js";
import assert from "node:assert/strict";

// 10 minutes at 60 video + 50 PCM packets per second on a deterministic
// virtual clock. TCP head-of-line blocking produces bursts after jitter spikes.
let now = 0,
  asked = 0;
const sent = [],
  video = [],
  audio = [];
const playout = new Playout(
  (packet) => {
    (packet[0] === 3 ? audio : video).push([packet[1], now]);
  },
  () => asked++,
  () => now,
);
for (let i = 0; i < 36000; i++)
  sent.push([Math.round((i * 1000) / 60), i % 60 === 0 ? 1 : 2, i]);
for (let i = 0; i < 30000; i++) sent.push([i * 20, 3, i]);
sent.sort((a, b) => a[0] - b[0]);
let next = 0,
  last = 0,
  peak = 0;
const raw = [];
for (const [time, type, i] of sent) {
  const jitter = i === 0 ? 0 : i % 97 === 12 ? 150 : (i * 71 + 13) % 36;
  const arrival = Math.max(last, time + 20 + jitter);
  last = arrival;
  if (type !== 3) raw.push(arrival);
  while (next <= arrival) {
    now = next;
    playout.flush();
    next += 5;
  }
  now = arrival;
  playout.push((time + 0xfffffe00) >>> 0, [type, i], false, 0);
  peak = Math.max(peak, playout.bytes);
}
while (next <= last + 300) {
  now = next;
  playout.flush();
  next += 5;
}
function gaps(t) {
  const intervals = t.slice(1).map((v, i) => v - t[i]);
  return [intervals.filter((x) => x > 50).length, Math.max(...intervals)];
}
const before = gaps(raw),
  after = gaps(video.map((x) => x[1])),
  sound = gaps(audio.map((x) => x[1]));
assert.equal(video.length, 36000);
assert.equal(audio.length, 30000);
for (const list of [video, audio]) list.forEach(([n], i) => assert.equal(i, n));
assert(before[0] > 0);
assert.equal(after[0], 0);
assert.equal(sound[0], 0);
assert.equal(playout.resets, 0);
assert.equal(playout.late, 0);
assert.equal(playout.dropped, 0);
assert.equal(playout.bytes, 0);
console.log(
  "10 min simulated · 36,000 video + 30,000 audio packets · jitter up to 150 ms · video gaps >50 ms",
  before[0],
  "→",
  after[0],
  "· max video gap",
  before[1],
  "→",
  after[1],
  "ms · max PCM gap",
  sound[1],
  "ms",
);
now += 50;
playout.push(600000, [2, 36000], false, 0);
now += 1200;
playout.flush();
assert(asked > 0);
const count = video.length;
playout.push(601300, [2, 36001], false, 0);
now += 200;
playout.flush();
assert.equal(video.length, count);
playout.push(601500, [1, 36002], false, 0);
now += 180;
playout.flush();
assert.equal(video.at(-1)[0], 36002);
playout.push(601520, [2, 36003], false, 0);
playout.clear();
now += 300;
playout.flush();
assert.equal(video.at(-1)[0], 36002);
playout.push(700000, [1, 0], false, 1);
for (let i = 0; i < 300; i++) playout.push(700000, [2, i], false, 1);
assert(playout.awaitKey && playout.items.length === 0);
playout.push(700100, Buffer.alloc(3100000, 1), false, 1);
assert.equal(playout.bytes, 0);
console.log(
  "Outage recovery, keyframe gating, stale frame purge, clock wrap and queue bounds passed",
);

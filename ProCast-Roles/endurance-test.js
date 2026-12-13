// Accelerated queue exercise. No assertion here describes a wall-clock broadcast.
import { Playout, studioReserve } from "./playout.js";
import { DelayQueue } from "./delay.js";
import assert from "node:assert/strict";
const duration = 6 * 3600 * 1000;
let spikes = 0,
  now = 0,
  highWater = 0,
  maxGap = 0,
  programPackets = 0,
  switches = 0,
  inputs = 0;
const channels = Array.from({ length: 50 }, (_, id) => {
  const ch = { id, received: 0, sent: 0, previous: 0, seq: 0, ready: 0 };
  ch.playout = new Playout(
    (packet) => {
      ch.received++;
      assert.equal(packet.readUInt32LE(1), ch.received);
      if (ch.previous) maxGap = Math.max(maxGap, now - ch.previous);
      ch.previous = now;
      if (ch.id === Math.floor(now / 60000) % 50) programPackets++;
    },
    () => {
      throw Error("Unplanned resync");
    },
    () => now,
    studioReserve,
  );
  return ch;
});
const queue = new DelayQueue(180, () => now);
let expected = 0;
const sink = {
  write(b) {
    const sent = b.readUInt32LE();
    assert.equal(sent, expected);
    assert(now >= sent + 180000);
    expected += 250;
    return true;
  },
};
const start = performance.now();
for (now = 0; now < duration; now += 5) {
  if (now % 60000 === 0) switches++;
  if (now % 250 === 0) {
    const data = Buffer.alloc(4);
    data.writeUInt32LE(now);
    assert(queue.enqueue(data));
  }
  queue.flush(sink);
  if (now % 1000 === 0) assert(queue.length <= 721);
  for (const ch of channels) {
    const next = ch.ready;
    if (now >= next) {
      const time = ch.seq;
      const packet = Buffer.allocUnsafe(5);
      packet[0] = ch.sent % 15 === 0 ? 1 : 2;
      packet.writeUInt32LE(++ch.sent, 1);
      ch.playout.push((time + 0xfff00000) >>> 0, packet, false, 0);
      inputs++;
      const active = (ch.id + 50 - (Math.floor(time / 60000) % 50)) % 50 < 2;
      ch.seq += active
        ? ch.sent % 3 === 0
          ? 16
          : 17
        : ch.sent % 3 === 0
          ? 66
          : 67;
      // Delay a packet on every feed once a minute. Later packets queue behind it.
      const spike = time % 60000 < 10000 && ch.seq % 60000 >= 10000;
      if (spike) spikes++;
      ch.ready = Math.max(
        next,
        ch.seq + (spike ? 850 : (ch.sent * 17 + ch.id * 31) % 91),
      );
      highWater = Math.max(highWater, ch.playout.items.length);
    }
    if (ch.playout.items[0]?.due <= now) ch.playout.flush();
  }
}
for (; now < duration + 181000; now += 5) {
  queue.flush(sink);
  for (const ch of channels) ch.playout.flush();
}
for (const ch of channels) {
  assert.equal(ch.playout.bytes, 0);
  assert.equal(ch.playout.resets, 0);
  assert.equal(ch.playout.dropped, 0);
  assert.equal(ch.playout.late, 0);
  assert.equal(ch.received, ch.sent);
}
assert.equal(expected, duration);
assert.equal(queue.length, 0);
assert(highWater < 100);
assert.equal(spikes, 18000);
assert(maxGap <= 75);
console.log(
  JSON.stringify({
    mode: "virtual clock, synthetic packet headers",
    hours: 6,
    channels: 50,
    inputs,
    programPackets,
    switches,
    injected850msDelays: spikes,
    peakQueue: highWater,
    maxGapAllRatesMs: maxGap,
    delayedMarkers: expected / 250,
    elapsedSeconds: (performance.now() - start) / 1000,
  }),
);

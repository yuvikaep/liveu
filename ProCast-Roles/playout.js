// Align sender monotonic milliseconds with the studio clock. WebSocket ordering
// is preserved, including across uint32 wrap. There is no need for synced clocks.
export const studioReserve = 1000;
export class Playout {
  constructor(
    deliver,
    requestKey,
    clock = () => performance.now(),
    reserve = 180,
  ) {
    this.deliver = deliver;
    this.requestKey = requestKey;
    this.clock = clock;
    this.reserve = reserve;
    this.late = 0;
    this.dropped = 0;
    this.resets = 0;
    this.clear();
  }
  clear() {
    this.items = [];
    this.bytes = 0;
    this.base = null;
    this.lastDue = 0;
    this.awaitKey = true;
    this.asked = -Infinity;
  }
  reset() {
    this.dropped += this.items.length;
    this.resets++;
    const asked = this.asked;
    this.clear();
    this.asked = asked;
    this.ask();
  }
  ask() {
    const t = this.clock();
    if (t - this.asked < 500) return;
    this.asked = t;
    this.requestKey();
  }
  push(stamp, packet, review, epoch) {
    const now = this.clock(),
      type = packet[0],
      key = type === 1 || type === 6;
    if (this.base !== null) {
      const delta = (stamp - this.prev) | 0;
      // Two Android capture threads can stamp adjacent packets in either order.
      if (delta < -100 || delta > 2500) this.reset();
      else {
        this.elapsed += delta;
        this.prev = stamp;
        const offset = now - this.elapsed;
        // The earliest observed arrival approximates the network path delay.
        // Follow a faster path gradually, without compressing a burst into one tick.
        this.base = Math.min(
          this.base + Math.max(0, delta) * 0.00015,
          Math.max(this.base - 1, offset),
        );
        const skew = offset - this.base;
        if (
          skew > this.reserve + 150 ||
          skew < -this.reserve ||
          this.items.length >= (this.reserve >= 1000 ? 256 : 160) ||
          this.bytes + packet.length > 3000000
        )
          this.reset();
      }
    }
    if (this.awaitKey) {
      if (!key) {
        this.dropped++;
        if (type === 2) this.ask();
        return;
      }
      this.awaitKey = false;
      this.base = now;
      this.elapsed = 0;
      this.prev = stamp;
    }
    if (packet.length > 3000000) {
      this.dropped++;
      this.reset();
      return;
    }
    let due = this.base + this.elapsed + this.reserve;
    if (due < now - 8) this.late++;
    due = Math.max(due, this.lastDue);
    this.lastDue = due;
    this.items.push({ due, packet, review, epoch });
    this.bytes += packet.length;
  }
  flush() {
    const now = this.clock();
    if (this.items.length && now - this.items[0].due > 180) {
      this.reset();
      return;
    }
    while (this.items.length && this.items[0].due <= now) {
      const { packet, review, epoch } = this.items.shift();
      this.bytes -= packet.length;
      this.deliver(packet, review, epoch);
    }
  }
  stats() {
    return {
      late: this.late,
      skipped: this.dropped,
      resets: this.resets,
      reserveMs: this.reserve,
      bufferedMs: Math.max(0, Math.round(this.lastDue - this.clock())),
    };
  }
}

// A wall-clock correction must never release protected video early.
export class DelayQueue {
  constructor(
    seconds,
    clock = () => performance.now(),
    capacity = 320 * 1024 ** 2,
  ) {
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 180)
      throw RangeError("Invalid delay");
    this.ms = seconds * 1000;
    this.now = clock;
    this.capacity = capacity;
    this.items = [];
    this.bytes = 0;
  }
  enqueue(data) {
    if (this.bytes + data.length > this.capacity) return false;
    this.bytes += data.length;
    this.items.push({ data, due: this.now() + this.ms });
    return true;
  }
  get length() {
    return this.items.length;
  }
  remaining(index) {
    if (!this.length) return 0;
    return Math.max(
      0,
      Math.ceil((this.items.at(index).due - this.now()) / 1000),
    );
  }
  flush(stream) {
    let count = 0;
    while (this.items[0]?.due <= this.now() && !stream.writableNeedDrain) {
      const { data } = this.items.shift();
      this.bytes -= data.length;
      count++;
      if (!stream.write(data)) break;
    }
    return count;
  }
}

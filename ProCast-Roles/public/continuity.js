// Presentation decisions use the compositor clock. A source must already have
// passed the server's approval and visibility checks to reach this layer.
class ProgramContinuity {
  constructor() {
    this.held = false;
    this.status = "";
    this.inputs = new Map();
  }
  frame(n, time) {
    const old = this.inputs.get(Number(n));
    this.inputs.set(Number(n), {
      time,
      stable: !!old && time - old.time < 400,
    });
  }
  release(n) {
    this.inputs.delete(Number(n));
  }
  // Hold the last decoded image through brief jitter; explicit cover/review still wins.
  fresh(n, time) {
    const item = this.inputs.get(Number(n));
    return !!item && time - item.time < 1200;
  }
  update(state, blocked, time) {
    const n = state.program;
    const alreadyCovered = state.slate || blocked.has(n);
    const playingClip = state.sponsor && state.format === 2;
    const item = this.inputs.get(n);
    const missing = !this.fresh(n, time);
    const waiting = this.held && this.program === n && !item?.stable;
    this.program = n;
    this.held = !!(!alreadyCovered && !playingClip && (missing || waiting));
    this.status = this.held
      ? "recovering"
      : alreadyCovered
        ? "covered"
        : playingClip
          ? "clip"
          : "video";
    return this.held;
  }
}
// Fully local canvas animation. No additional asset, decoder or network request.
function signalCover(c, time) {
  c.save();
  c.fillStyle = "#0c1623";
  c.fillRect(0, 0, 1920, 1080);
  c.fillStyle = "#bbf66a";
  c.font = "bold 31px Arial";
  c.fillText("PROCAST    /    LIVE", 144, 228);
  c.fillStyle = "#f8fafc";
  c.font = "bold 103px Arial";
  c.fillText("Coverage will", 138, 512);
  c.fillText("resume shortly.", 138, 630);
  c.fillStyle = "#acbfd1";
  c.font = "40px Arial";
  c.fillText("Thanks for staying with us.", 142, 748);
  c.fillStyle = "#bbf66a";
  for (let i = -13; i <= 13; i++) {
    const h =
      22 + (1 + Math.sin(time / 260 + i * 0.53)) * 114 * (1 - Math.abs(i) / 14);
    c.fillRect(1475 + 18 * i, 530 - h / 2, 10, h);
  }
  c.restore();
}
globalThis.ProgramContinuity = ProgramContinuity;
globalThis.signalCover = signalCover;

// Track actual observed drawing cadence, independent of the encoded FPS label.
class DrawCadence {
  constructor() {
    this.previous = null;
    this.sent = 0;
    this.frames = 0;
    this.longGaps = 0;
    this.maxMs = 0;
  }
  draw(t) {
    if (this.previous !== null) {
      const gap = t - this.previous;
      if (gap > 100) this.longGaps++;
      this.maxMs = Math.max(this.maxMs, gap);
    }
    this.previous = t;
    this.frames++;
    if (t - this.sent < 2000) return false;
    this.sent = t;
    return true;
  }
  snapshot() {
    return [this.frames, this.longGaps, Math.round(this.maxMs * 10) / 10];
  }
}
globalThis.DrawCadence = DrawCadence;

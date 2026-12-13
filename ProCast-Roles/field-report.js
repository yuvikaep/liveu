import { openSync, writeSync, closeSync, writeFileSync } from "node:fs";
// Aggregate observations only. No identities, invitation links, media or keys.
export class FieldReport {
  constructor(hours, clock = () => performance.now()) {
    if (![4, 6].includes(hours)) throw Error("Select four or six hours");
    this.hours = hours;
    this.clock = clock;
    this.start = clock();
    this.name = "field-" + Date.now() + ".csv";
    this.fd = openSync(this.name, "wx", 0o600);
    this.peak = 0;
    this.samples = 0;
    this.fifty = 0;
    this.reviewed = 0;
    this.cover = 0;
    this.recoveries = 0;
    this.heldMs = 0;
    this.holdStart = null;
    this.audio = 0;
    this.last = 0;
    this.longestGap = 0;
    this.loss = [0, 0, 0];
    this.previous = new WeakMap();
    try {
      this.line([
        "elapsed_s",
        "connected",
        "fresh_video",
        "verified",
        "facecams",
        "program_audio_signal",
        "cover",
        "mp4_on_program",
        "relay_primary",
        "relay_backup",
        "encoder_fps",
        "dropped",
        "queue_bytes",
        "input_late_delta",
        "input_skipped_delta",
        "input_resync_delta",
        "uptime_target_h",
      ]);
    } catch (e) {
      closeSync(this.fd);
      throw e;
    }
  }
  line(values) {
    writeSync(this.fd, values.join(",") + "\n");
  }
  sample(phones, state, relay, output) {
    const now = Date.now(),
      elapsed = (this.clock() - this.start) / 1000;
    const active = [...phones.values()].filter(
      (w) => w.observer && w.readyState === 1,
    );
    const fresh = active.filter(
      (w) =>
        w.vitals?.visible &&
        now - w.telemetryAt < 7500 &&
        now - w.lastVideo < 1800,
    );
    const face = fresh.filter((w) => w.face && now - w.lastFace < 1800);
    const game = phones.get(state.program);
    const clip = !!state.sponsor && state.format === 2;
    const heard = Number(
      !state.slate && !clip && !!game?.lastSound && now - game.lastSound < 2600,
    );
    const verified = fresh.filter(
      (w) => !w.needsReview && (!w.face || now - w.lastFace < 1800),
    ).length;
    const delta = [0, 0, 0];
    for (const w of active) {
      if (!w.playout) continue;
      const { late, skipped, resets } = w.playout.stats(),
        counters = [late, skipped, resets];
      const before = this.previous.get(w.playout);
      if (before)
        counters.forEach((v, i) => (delta[i] += Math.max(0, v - before[i])));
      this.previous.set(w.playout, counters);
    }
    delta.forEach((v, i) => (this.loss[i] += v));
    this.peak = Math.max(this.peak, fresh.length);
    if (fresh.length === 50) this.fifty++;
    if (verified === 50) this.reviewed++;
    this.cover += Number(state.slate);
    this.audio += heard;
    this.samples++;
    this.longestGap = Math.max(this.longestGap, elapsed - this.last);
    this.last = elapsed;
    this.line([
      Math.floor(elapsed),
      active.length,
      fresh.length,
      verified,
      face.length,
      heard,
      Number(state.slate),
      Number(clip),
      ...(relay || [false, false]).map(Number),
      Number(output.encodeFps || 0),
      Number(output.drops || 0),
      output.queue.bytes,
      ...delta,
      this.hours,
    ]);
  }
  picture(mode) {
    if (mode === "recovering") {
      if (this.holdStart === null) {
        this.holdStart = this.clock();
        this.recoveries++;
      }
    } else if (this.holdStart !== null) {
      this.heldMs += this.clock() - this.holdStart;
      this.holdStart = null;
    }
  }
  close(completed = false) {
    this.picture("stopped");
    if (this.fd == null) return;
    closeSync(this.fd);
    this.fd = null;
    const elapsed = (this.clock() - this.start) / 1000;
    writeFileSync(
      this.name.replace(/csv$/, "json"),
      JSON.stringify(
        {
          targetHours: this.hours,
          elapsedSeconds: Math.floor(elapsed),
          finishedCleanly: completed,
          reachedDuration: completed && elapsed >= this.hours * 3600,
          samples: this.samples,
          peakFresh: this.peak,
          all50FreshSamples: this.fifty,
          all50ReviewedSamples: this.reviewed,
          coverSamples: this.cover,
          compositor: this.cadence ?? null,
          automaticHolds: this.recoveries,
          automaticHoldMs: Math.round(this.heldMs),
          sourceSoundSamples: this.audio,
          maxSampleGapSeconds: Number(
            Math.max(this.longestGap, elapsed - this.last).toFixed(2),
          ),
          late: this.loss[0],
          skipped: this.loss[1],
          resyncs: this.loss[2],
          scope:
            "Sampled studio inputs, draw intervals and local encode only. Packet deltas start at each connection's first sample. No viewer playback measurement.",
        },
        null,
        2,
      ) + "\n",
      { flag: "wx", mode: 0o600 },
    );
  }
}

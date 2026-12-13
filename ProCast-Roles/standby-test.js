import { encoder } from "./standby/encoder.js";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";

function run(seconds) {
  const worker = encoder("full", seconds),
    data = [];
  let size = 0;
  worker.stdout.on("data", (chunk) => {
    data.push(chunk);
    size += chunk.length;
  });
  return {
    worker,
    done: once(worker, "close"),
    bytes: () => size,
    buffer: () => Buffer.concat(data),
  };
}
const primary = run(15),
  backup = run(7);
try {
  for (
    let n = 0;
    n < 100 && Math.min(primary.bytes(), backup.bytes()) < 20000;
    n++
  )
    await wait(100);
  assert(
    Math.min(primary.bytes(), backup.bytes()) > 10000,
    "both must be encoding",
  );
  const before = backup.bytes();
  assert.equal(primary.worker.kill("SIGKILL"), true);
  assert.equal((await primary.done)[1], "SIGKILL");
  assert.equal((await backup.done)[0], 0);
  assert(backup.bytes() > before + 20000);
  const probe = JSON.parse(
    execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-count_frames",
        "-show_streams",
        "-of",
        "json",
        "pipe:0",
      ],
      { input: backup.buffer() },
    ),
  );
  const [v, a] = probe.streams;
  assert.deepEqual(
    [
      v.codec_name,
      v.width,
      v.height,
      v.r_frame_rate,
      a.codec_name,
      a.channels,
      a.sample_rate,
    ],
    ["h264", 1920, 1080, "60/1", "aac", 2, "48000"],
  );
  assert(Number(v.nb_read_frames) >= 419 && Number(a.nb_read_frames) >= 320);
  console.log(
    "Local primary encoder killed. Standby continued across loop, " +
      v.nb_read_frames +
      " frames at 1080p60 + AAC. No network or YouTube switch tested.",
  );
} finally {
  for (const { worker } of [primary, backup])
    if (worker.exitCode === null && !worker.signalCode) worker.kill("SIGKILL");
}

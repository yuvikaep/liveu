import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FieldReport } from "./field-report.js";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "field-")),
  root = process.cwd();
try {
  process.chdir(dir);
  let t = 0,
    late = 0;
  const r = new FieldReport(4, () => t);
  const phones = new Map(
    Array.from({ length: 50 }, (_, i) => [
      i + 1,
      {
        observer: true,
        readyState: 1,
        face: true,
        lastFace: Date.now(),
        vitals: { visible: true },
        telemetryAt: Date.now(),
        lastVideo: Date.now(),
        lastSound: Date.now(),
        playout: { stats: () => ({ late, skipped: 1, resets: 0 }) },
      },
    ]),
  );
  const sample = () =>
    r.sample(phones, { program: 1, slate: false }, [true, false], {
      queue: { bytes: 2 },
    });
  t = 2000;
  sample();
  phones.get(1).lastFace = 0;
  late = 2;
  t = 4000;
  sample();
  phones.get(2).lastVideo = 0;
  t = 6000;
  sample();
  r.close(false);
  const report = JSON.parse(fs.readFileSync(r.name.replace(/csv$/, "json")));
  assert.equal(report.samples, 3);
  assert.equal(report.all50FreshSamples, 2);
  assert.equal(report.all50ReviewedSamples, 1);
  assert.equal(report.late, 100);
  assert.equal(report.skipped, 0);
  assert.equal(report.finishedCleanly, false);
  assert.equal(report.reachedDuration, false);
  console.log(
    "Aggregate field report detects stale face, stale main video, packet counter changes and early stop in 50 mocked inputs.",
  );
} finally {
  process.chdir(root);
  fs.rmSync(dir, { recursive: true, force: true });
}

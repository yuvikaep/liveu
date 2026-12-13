import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Uplink } from "../uplink.js";
import { encoding } from "../encoder-profile.js";

export function encoder(profile, seconds = 0) {
  if (!["full", "balanced", "limited"].includes(profile))
    throw Error("Choose full, balanced or limited");
  return spawn(
    "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-re",
      "-stream_loop",
      "-1",
      "-i",
      fileURLToPath(new URL("./Hold.mp4", import.meta.url)),
      "-f",
      "lavfi",
      "-i",
      "anullsrc=channel_layout=stereo:sample_rate=48000",
      "-map",
      "0:v",
      "-map",
      "1:a",
      ...encoding(profile).args,
      ...(seconds ? ["-t", String(seconds)] : []),
      "-flvflags",
      "no_duration_filesize",
      "-f",
      "flv",
      "pipe:1",
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== "--send-backup" || process.stdin.isTTY)
    throw Error("Use Start-Standby-Clip.command");
  let key = readFileSync(0, "utf8").trim();
  if (!/^[a-zA-Z0-9_-]{12,128}$/.test(key)) throw Error("Invalid stream key");
  const worker = encoder(process.argv[3]);
  let stopping = false;
  function stop(code) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    uplink.close();
    worker.kill("SIGTERM");
    setTimeout(() => {
      if (worker.exitCode === null) worker.kill("SIGKILL");
    }, 3000).unref();
    console.log(
      "Standby stopped. Check the primary and End stream in YouTube Studio.",
    );
  }
  const uplink = new Uplink({
    key,
    fixedTarget: true,
    notify: (status, n, delay) =>
      console.log(
        status === "sending"
          ? "Sending standby to backup only. Check YouTube Studio. Ctrl+C stops this process."
          : "Backup retry " + n + " in " + delay + "s",
      ),
    finished: () => stop(1),
  });
  key = null;
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.once(sig, () => stop(0));
  worker.once("error", () => stop(1));
  worker.once("close", () => stop(1));
  worker.stdout.on("data", (chunk) => {
    try {
      uplink.push(chunk);
    } catch {
      stop(1);
    }
  });
}

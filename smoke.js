// Run from project root. This test cannot use a real output key.
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "procast-"));
fs.cpSync("public", dir + "/public", { recursive: true });
let key = randomBytes(24).toString("hex");
let port = Number(process.env.SMOKE_PORT || 3187);
let host = spawn(process.execPath, [path.resolve("server.js")], {
  cwd: dir,
  env: {
    ...process.env,
    YOUTUBE_KEY: "",
    HOST: "127.0.0.1",
    ROOM_CODE: "",
    DIRECTOR_TOKEN: key,
    PORT: String(port),
    NODE_ENV: "smoke",
    STATS_TOKEN: "",
    MEDIA_TOKEN: "",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let b, tab;
try {
  await new Promise((ok, no) => {
    host.stdout.on("data", (d) => {
      if (String(d).includes("Studio http")) ok();
    });
    host.on("exit", () => no(Error("Server stopped")));
  });
  b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
  });
  tab = await b.newPage();
  tab.on("pageerror", console.error);
  await tab.goto("http://127.0.0.1:" + port);
  await tab.fill("#secret", key);
  await tab.click("#content button");
  await tab.waitForSelector("dialog", { state: "hidden" });
  await tab.click("#grid button:nth-child(3)");
  await tab.waitForFunction(
    () => document.querySelector("#pn").textContent === "Observer 03",
  );
  await tab.click("#take");
  await tab.waitForFunction(
    () => document.querySelector("#gn").textContent === "Observer 03",
  );
  await tab.evaluate(() => act("stream", true, 0));
  await tab.waitForFunction(() => health.includes("Local file •"), null, {
    timeout: 45000,
  });
  await tab.waitForTimeout(4000);
  await tab.evaluate(() => act("stream", false, 0));
  await tab.waitForTimeout(2500);
  let file = dir + "/" + fs.readdirSync(dir).find((f) => f.endsWith(".flv"));
  let streams = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-of",
      "json",
      file,
    ]),
  ).streams;
  assert(
    streams.some(
      (s) =>
        s.codec_name === "h264" &&
        s.width === 1920 &&
        s.height === 1080 &&
        s.r_frame_rate === "60/1",
    ),
  );
  assert(streams.some((s) => s.codec_name === "aac"));
  console.log("Program file verified", file);
} finally {
  await tab?.evaluate(() => act("stream", false, 0)).catch(() => {});
  await b?.close();
  host.kill();
}

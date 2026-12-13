import { WebSocket } from "ws";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
export async function probe(origin, token) {
  const request = (path, options = {}) =>
    fetch(origin + path, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
  const page = await request("/");
  if (!page.ok || !(await page.text()).includes("/guest.js"))
    throw Error("Guest page");
  const apk = await request("/observer.apk", {
    method: "POST",
    headers: { Origin: origin, Authorization: "Bearer " + token },
  });
  const local = readFileSync(
    new URL("../ProCast-Observer-V5.6.apk", import.meta.url),
  );
  if (
    !apk.ok ||
    Number(apk.headers.get("content-length")) > 20000000 ||
    digest(Buffer.from(await apk.arrayBuffer())) !== digest(local)
  )
    throw Error("APK mismatch");
  for (const headers of [{ Origin: origin }, { "X-ProCast-Invite": token }]) {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(origin.replace("https:", "wss:") + "/control", {
        headers,
        handshakeTimeout: 7000,
        perMessageDeflate: false,
      });
      ws.once("error", reject);
      ws.once("open", () => {
        ws.close();
        resolve();
      });
    });
  }
}

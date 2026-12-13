// Local generation only. Keep the Mac configuration and node .env files private.
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync, existsSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
const [join, primary, backup] = process.argv.slice(2);
const hosts = [join, primary, backup];
if (
  hosts.some(
    (h) =>
      !h ||
      h.length > 253 ||
      !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h),
  ) ||
  new Set(hosts).size !== 3
)
  throw Error(
    "Use three distinct DNS hostnames: node cloud/configure.js join.example.com a.example.com b.example.com",
  );
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
if (existsSync("cloud.local.json") || existsSync("deploy-private"))
  throw Error(
    "Configuration exists. Preserve existing credentials before configuring a new deployment.",
  );
process.umask(0o077);
const secret = randomBytes(32).toString("hex");
const write = (p, s) => writeFileSync(p, s, { mode: 0o600, flag: "wx" });
for (const [name, host] of [
  ["primary", primary],
  ["backup", backup],
]) {
  const dst = "deploy-private/" + name + "/";
  mkdirSync(dst + "cloud", { recursive: true });
  for (const f of [
    ".dockerignore",
    "package.json",
    "guests.js",
    "node_modules/ws",
    "ProCast-Observer-V5.6.apk",
    "public/guest.html",
    "public/guest.css",
    "public/guest.js",
    "public/publisher.js",
    "cloud/Dockerfile",
    "cloud/probe.js",
    "cloud/compose.yaml",
    "cloud/Caddyfile.relay",
    "cloud/server.js",
    "cloud/bridge.js",
    "cloud/start.js",
  ])
    cpSync(f, dst + f, { recursive: true });
  write(
    dst + "cloud/.env",
    `JOIN_HOST=${join}\nNODE_HOST=${host}\nPROCAST_RELAY_SECRET=${secret}\n`,
  );
}
const edge = "deploy-private/edge/";
mkdirSync(edge, { recursive: true });
cpSync("cloud/Caddyfile.edge", edge + "Caddyfile.edge");
cpSync("cloud/edge.yaml", edge + "compose.yaml");
write(
  edge + ".env",
  `JOIN_HOST=${join}\nPRIMARY_HOST=${primary}\nBACKUP_HOST=${backup}\n`,
);
write(
  "cloud.local.json",
  JSON.stringify(
    {
      origin: "https://" + join,
      primary: "https://" + primary,
      backup: "https://" + backup,
      secret,
    },
    null,
    2,
  ),
);
console.log(
  "Created private per-host folders and Mac settings. Follow CLOUD.md. No connection or deployment was made.",
);

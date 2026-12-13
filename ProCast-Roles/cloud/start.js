import { createRelay } from "./server.js";
const service = createRelay(
  process.env.PROCAST_RELAY_SECRET,
  process.env.PROCAST_PUBLIC_ORIGIN,
);
service.server.on("error", () => process.exit(1));

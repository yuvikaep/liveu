import { joinCodeHandler } from "../join-code.js";
import { timingSafeEqual } from "node:crypto";
import { EventEmitter } from "node:events";
import { WebSocketServer } from "ws";
import { Guests } from "../guests.js";
import { Relay, checkOrigin } from "./bridge.js";

export function createRelay(secret, publicOrigin) {
  if (!/^[a-f0-9]{64}$/.test(secret))
    throw Error("Provide a random 32-byte hex relay secret");
  const origin = checkOrigin(publicOrigin);
  const hub = new EventEmitter();
  const relay = new Relay();
  const admin = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    perMessageDeflate: false,
  });
  const guests = new Guests(hub, 8080, () => {});
  guests.origin = origin;
  guests.cloudOnly = true;
  guests.handleStudio = (req, socket, head) => {
    const auth = Buffer.from(req.headers.authorization || "");
    const expected = Buffer.from("Bearer " + secret);
    const token = req.headers["x-procast-session"];
    if (
      req.headers.origin ||
      auth.length !== expected.length ||
      !timingSafeEqual(auth, expected) ||
      !/^[a-f0-9]{48}$/.test(token) ||
      relay.link
    )
      return socket.destroy();
    admin.handleUpgrade(req, socket, head, (ws) => {
      guests.token = token;
      guests.roomCode = /^\d{6}$/.test(req.headers["x-procast-code"] || "") ? req.headers["x-procast-code"] : "";
      relay.attach(ws, token);
    });
  };
  guests.joinHandler = joinCodeHandler(() => relay.link?.readyState === 1 && guests.roomCode ? {code:guests.roomCode,invite:origin + "/#" + guests.token} : null);
  guests.relayReady = () => relay.link?.readyState === 1;
  relay.change = () => {
    guests.token = "";
  };
  hub.on("connection", (w, req) => relay.accept(w, req.nativeGuest));
  guests.start();
  guests.token = "";
  return guests;
}

import http from "node:http";
import { attachHub } from "../games/aegis-island/server/hub.mjs";

/** Hosted entry point for the multiplayer hub. Plain requests only report that it is awake. */
const server = http.createServer((_req, res) => {
  res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
  res.end('{"ok":true}');
});
attachHub(server);

export default server;

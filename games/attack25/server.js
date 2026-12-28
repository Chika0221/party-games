/* eslint-disable @typescript-eslint/no-require-imports -- Node が直接実行する CommonJS のため */
const { createServer } = require("http");
const next = require("next");
const { Server } = require("socket.io");

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);
const app = next({ dev, hostname, port });
const handler = app.getRequestHandler();

async function main() {
  const { attachGame } = await import("./server/sockets.mjs");
  const { MediaStore } = await import("./server/media.mjs");
  await app.prepare();

  const media = new MediaStore({ basePath: process.env.BASE_PATH });
  const httpServer = createServer((req, res) => {
    if (!media.handle(req, res)) handler(req, res);
  });
  attachGame(new Server(httpServer, { path: `${process.env.BASE_PATH ?? ""}/socket.io` }), { media });

  httpServer
    .once("error", (err) => {
      console.error(err);
      process.exit(1);
    })
    .listen(port, process.env.HOST, () => {
      console.log(`> Ready on http://${hostname}:${port}`);
    });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

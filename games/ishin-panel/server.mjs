import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import next from "next";
import { Server } from "socket.io";
import { attachGame } from "./server/sockets.mjs";

const dev = process.env.NODE_ENV !== "production";
const port = Number.parseInt(process.env.PORT || "3000", 10);
const app = next({ dev, hostname: "localhost", port });
const handler = app.getRequestHandler();

await app.prepare();

const httpServer = createServer(handler);
attachGame(new Server(httpServer, { path: `${process.env.BASE_PATH ?? ""}/socket.io`, maxHttpBufferSize: 16 * 1024 }));


httpServer
  .once("error", (error) => {
    console.error(error);
    process.exit(1);
  })
  .listen(port, process.env.HOST, () => {
    console.log(`> このパソコン: http://localhost:${port}`);
    for (const { address, family, internal } of Object.values(networkInterfaces()).flat()) {
      if (family === "IPv4" && !internal) console.log(`> 同じ Wi-Fi から: http://${address}:${port}`);
    }
  });

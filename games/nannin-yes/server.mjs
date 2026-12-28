import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import next from "next";
import { Server } from "socket.io";
import { attachGame } from "./server/sockets.mjs";
import { createFileStore } from "./server/store.mjs";

const dev = process.env.NODE_ENV !== "production";
const port = Number.parseInt(process.env.PORT || "3000", 10);
const store = createFileStore({ dir: process.env.DATA_DIR || join(import.meta.dirname, "data") });
const app = next({ dev, hostname: "localhost", port });
const handler = app.getRequestHandler();

await app.prepare();

const httpServer = createServer(handler);
attachGame(new Server(httpServer, { path: `${process.env.BASE_PATH ?? ""}/socket.io`, maxHttpBufferSize: 16 * 1024 }), {
  rooms: await store.load(),
  onChange: store.save,
});

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    // 保存先が応答しなくても、終了はできるようにする。
    setTimeout(() => process.exit(1), 5000).unref();
    await store.flush();
    process.exit(0);
  });
}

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

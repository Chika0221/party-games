import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { networkInterfaces } from "node:os";
import { Server } from "socket.io";
import { attachRooms } from "./rooms.mjs";

/** 1回に受け取る大きさの上限。 */
const MAX_MESSAGE_BYTES = 16 * 1024;

/**
 * Next.js と Socket.IO を同じポートで動かす。
 * 環境変数: NODE_ENV、PORT、SSL_KEY_FILE と SSL_CERT_FILE（両方あれば https）。
 * ハブから動かすときは、BASE_PATH（/ゲーム名）と HOST（待ち受けるアドレス）も入る。
 *
 * @template State
 * @param {object} options
 * @param {(options: { dev: boolean, hostname: string, port: number }) => {
 *   prepare: () => Promise<void>,
 *   getRequestHandler: () => (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => Promise<void>,
 * }} options.next ゲームが使っている版の next。ここで import すると別の版になることがある
 * @param {import("./rooms.mjs").Game<State>} options.game
 */
export async function startServer({ next, game }) {
  const dev = process.env.NODE_ENV !== "production";
  const port = Number.parseInt(process.env.PORT || "3000", 10);
  const { SSL_KEY_FILE: keyFile, SSL_CERT_FILE: certFile } = process.env;
  const https = keyFile && certFile ? { key: readFileSync(keyFile), cert: readFileSync(certFile) } : null;

  const app = next({ dev, hostname: "localhost", port });
  await app.prepare();
  const handler = app.getRequestHandler();
  const httpServer = https ? createHttpsServer(https, handler) : createHttpServer(handler);
  const io = new Server(httpServer, {
    path: `${process.env.BASE_PATH ?? ""}/socket.io`,
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
  });
  attachRooms(io, game);

  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, async () => {
      if (stopping) return;
      stopping = true;
      // 閉じきれない接続が残っても、終了はできるようにする。
      setTimeout(() => process.exit(0), 5000).unref();
      await io.close();
      process.exit(0);
    });
  }

  httpServer
    .once("error", (error) => {
      console.error(error);
      process.exit(1);
    })
    .listen(port, process.env.HOST, () => {
      const scheme = https ? "https" : "http";
      console.log(`> このパソコン: ${scheme}://localhost:${port}`);
      for (const net of Object.values(networkInterfaces()).flat()) {
        if (net?.family === "IPv4" && !net.internal) {
          console.log(`> 同じ Wi-Fi から: ${scheme}://${net.address}:${port}`);
        }
      }
    });
}

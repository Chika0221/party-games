import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { Server } from "socket.io";
import { attachRooms } from "./rooms.mjs";
import { serveBuilt, serveDev } from "./screens.mjs";
import { createFileStore } from "./store.mjs";

/** 1回に受け取る大きさの上限。 */
const MAX_MESSAGE_BYTES = 16 * 1024;

/**
 * 画面と Socket.IO を同じポートで動かす。
 * 環境変数: NODE_ENV（production ならビルド済みの画面を使う）、PORT、SSL_KEY_FILE と SSL_CERT_FILE（両方あれば https）。
 * ハブから動かすときは、BASE_PATH（/ゲーム名）と HOST（待ち受けるアドレス）も入る。
 * DATA_DIR は部屋の保存先。dataDir より優先し、ハブからなら、その中をゲーム名で分ける。
 *
 * @template State
 * @param {object} options
 * @param {string} options.root ゲームのフォルダ。ビルド済みの画面は、その中の dist（ハブからなら dist-hub）
 * @param {import("./rooms.mjs").Game<State>} options.game
 * @param {string} [options.dataDir] 部屋の保存先。これも DATA_DIR もなければ、部屋はメモリだけに置く
 * @param {(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, rooms: import("./rooms.mjs").Rooms) => boolean} [options.handleRequest]
 *   画面より先に要求を受ける。自分で返事をするなら true を返す。req.url には BASE_PATH が付いたままになっている
 */
export async function startServer({ root, game, dataDir, handleRequest }) {
  const dev = process.env.NODE_ENV !== "production";
  const port = Number.parseInt(process.env.PORT || "3000", 10);
  const { SSL_KEY_FILE: keyFile, SSL_CERT_FILE: certFile, BASE_PATH: basePath = "", DATA_DIR } = process.env;
  const https = keyFile && certFile ? { key: readFileSync(keyFile), cert: readFileSync(certFile) } : null;

  /** @type {import("node:http").RequestListener} */
  const handler = (req, res) => {
    try {
      if (!handleRequest?.(req, res, rooms)) screens.handler(req, res);
    } catch (error) {
      console.error("[request]", error);
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    }
  };
  const httpServer = https ? createHttpsServer(https, handler) : createHttpServer(handler);
  const screens = dev
    ? await serveDev({ root, server: httpServer })
    : { handler: serveBuilt({ dir: join(root, basePath ? "dist-hub" : "dist"), basePath }), close: async () => {} };
  const io = new Server(httpServer, {
    path: `${basePath}/socket.io`,
    serveClient: false,
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
  });

  const dir = DATA_DIR ? join(DATA_DIR, basePath) : dataDir;
  const store = dir ? createFileStore({ dir, saveState: game.saveState, restoreState: game.restoreState }) : null;
  const rooms = attachRooms(io, game, { rooms: await store?.load(), onChange: store?.save });

  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, async () => {
      if (stopping) return;
      stopping = true;
      // 閉じきれない接続が残っても、保存先が応答しなくても、終了はできるようにする。
      setTimeout(() => process.exit(0), 5000).unref();
      rooms.stop();
      await store?.flush();
      await screens.close();
      const closed = io.close();
      httpServer.closeAllConnections();
      // ブラウザが先回りして開いただけの https の接続は、上の命令では閉じないので、長くは待たない。
      await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 500))]);
      // 閉じる間に届いた操作と、切断による変化も残す。
      await store?.flush();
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
      console.log(`> このパソコン: ${scheme}://localhost:${port}${basePath}`);
      for (const net of Object.values(networkInterfaces()).flat()) {
        if (net?.family === "IPv4" && !net.internal) {
          console.log(`> 同じ Wi-Fi から: ${scheme}://${net.address}:${port}${basePath}`);
        }
      }
    });
}

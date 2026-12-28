/** party-kit とゲームをつないだサーバーと、つなぐ端末を用意する。 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { attachRooms } from "party-kit/server";
import { game } from "../server/game.mjs";

// Socket.IO はゲームの依存ではないので、party-kit が使う版を借りる。
const fromKit = createRequire(import.meta.resolve("party-kit/server"));
const { Server } = fromKit("socket.io");
const { io: connect } = fromKit("socket.io-client");

export async function boot(options) {
  const server = createServer();
  const io = new Server(server);
  const rooms = attachRooms(io, game, options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const clients = [];
  return {
    rooms,
    /** 端末を1台つなぐ。received に、届いたものが順にたまる。 */
    open() {
      const client = connect(url, { transports: ["websocket"], forceNew: true });
      const received = [];
      client.onAny((event, data) => received.push({ event, data }));
      clients.push(client);
      const send = (event, payload) => client.timeout(2000).emitWithAck(event, payload);
      return {
        received,
        send,
        enter: (role, room, token) => send("enter", { role, room, token }),
        act: (type, payload) => send("action", { type, payload }),
        lastView: () => received.filter(({ event }) => event === "state").at(-1)?.data,
        close: () => client.close(),
      };
    },
    async stop() {
      clients.forEach((client) => client.close());
      rooms.stop();
      await io.close();
    },
  };
}

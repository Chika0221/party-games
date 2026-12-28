import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { parseRooms, serializeRooms } from "party-kit/server";
import { attachRooms } from "party-kit/server";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { MediaStore } from "../server/media.mjs";
import { createRoomGame } from "../server/room.mjs";

/**
 * 本番と同じ組み合わせのサーバーを、画面なしで動かす。
 * @param {import("node:test").TestContext} t
 */
export async function start(t, { limits, flipIntervalMs, saved } = {}) {
  const media = new MediaStore(limits);
  const game = createRoomGame({ media, flipIntervalMs });
  let rooms;
  const http = createServer((req, res) => {
    if (!media.handle(req, res, rooms)) res.writeHead(299).end();
  });
  const io = new Server(http);
  let latest = () => [];
  rooms = attachRooms(io, game, {
    rooms: saved && parseRooms(saved, game),
    onChange: (getRooms) => (latest = getRooms),
  });
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${http.address().port}`;
  const clients = [];
  const stop = async () => {
    rooms.stop();
    clients.forEach((c) => c.close());
    http.closeAllConnections();
    await io.close();
  };
  t.after(stop);

  /** 接続だけして、部屋には入らない */
  const open = async () => {
    const socket = connect(base, { forceNew: true, reconnection: false });
    clients.push(socket);
    socket.states = [];
    socket.notices = [];
    socket.on("state", (state) => socket.states.push(state));
    socket.on("notice", (notice) => socket.notices.push(notice));
    socket.ask = (event, payload) => socket.timeout(1000).emitWithAck(event, payload);
    socket.act = (type, payload = {}) => socket.ask("action", { type, payload });
    socket.last = () => socket.states.at(-1);
    await new Promise((resolve) => socket.once("connect", resolve));
    return socket;
  };
  const enter = async (role, room, token) => {
    const socket = await open();
    const reply = await socket.ask("enter", { role, room, token });
    if (!reply.ok) throw new Error(reply.code);
    socket.states.push(reply.view);
    socket.token = reply.token;
    return socket;
  };
  /** 部屋を作り、司会者として入る */
  const createRoom = async () => {
    const reply = await (await open()).ask("create_room", {});
    if (!reply.ok) throw new Error(reply.code);
    const host = await enter("host", reply.room, reply.token);
    return { code: reply.room, token: reply.token, host };
  };
  const upload = async (room, body, headers = {}) => {
    const auth = room && { "x-room-code": room.code, "x-host-token": room.token };
    const response = await fetch(`${base}/media`, { method: "POST", body, headers: { origin: base, ...auth, ...headers } });
    return { status: response.status, ...(await response.json()) };
  };
  return { media, rooms, http, base, open, enter, createRoom, upload, stop, save: () => serializeRooms(latest(), game) };
}

export { sleep };

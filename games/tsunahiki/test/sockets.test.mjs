/** 連打のまとめが、部屋の全員への配信を起こさないことを、party-kit を通して確かめる。 */
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { attachRooms } from "party-kit/server";
import { game } from "../server/game.mjs";
import { COUNTDOWN_MS } from "../shared/constants.mjs";

/** Socket.IO の代わり。サーバーが使う分だけを持つ。 */
class FakeSocket {
  id = Math.random().toString(36);
  states = 0;
  handlers = new EventEmitter();
  on(event, handler) {
    this.handlers.on(event, handler);
  }
  emit(event) {
    if (event === "state") this.states++;
  }
  ask(event, payload) {
    return new Promise((resolve) => this.handlers.emit(event, payload, resolve));
  }
}

test("連打のまとめは受け取るが、そのたびには配信しない", async (t) => {
  let time = 1_000_000;
  const io = new EventEmitter();
  let getRooms = () => [];
  const rooms = attachRooms(io, game, { now: () => time, onChange: (get) => (getRooms = get) });
  t.after(() => rooms.stop());
  const connect = () => {
    const socket = new FakeSocket();
    io.emit("connection", socket);
    return socket;
  };
  const [host, red, white] = [connect(), connect(), connect()];
  const { room, token } = await host.ask("create_room", {});
  await host.ask("enter", { room, role: "host", token });
  for (const [socket, name] of [[red, "あか"], [white, "しろ"]]) {
    await socket.ask("enter", { room, role: "player" });
    await socket.ask("action", { type: "join", payload: { name } });
  }
  await host.ask("action", { type: "start", payload: {} });
  time += COUNTDOWN_MS + 1000;
  const [{ state }] = getRooms();
  const before = white.states;
  const reply = await red.ask("action", { type: "pull", payload: { legId: state.leg.id, t: 1000, n: 5, b: 0, g: 0, h: 0 } });
  assert.equal(reply.code, "received");
  assert.equal(state.leg.members.size, 1);
  assert.equal(white.states, before);
});

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { ROOM_TTL_MS } from "../server/game.mjs";
import { attachGame } from "../server/sockets.mjs";

let server, io, game, url;
let time = 0;
const clients = [];

before(async () => {
  server = createServer();
  io = new Server(server);
  game = attachGame(io, { now: () => time });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  clients.forEach((client) => client.close());
  game.stop();
  await io.close();
});

function open() {
  const client = connect(url, { transports: ["websocket"], forceNew: true });
  client.received = [];
  client.onAny((event, data) => client.received.push({ event, data }));
  clients.push(client);
  return client;
}
const send = (client, event, payload) => client.timeout(2000).emitWithAck(event, payload);

test("認証・復帰・秘密・期限切れ", async () => {
  const host = open();
  const { room, token } = await send(host, "create_room", { totalRounds: 3 });
  assert.match(room, /^[A-Z0-9]{4}$/);
  const act = (action, using = token) => send(host, "host_action", { room, token: using, action });
  await send(host, "enter_host", { room, token });

  const phone = open();
  const { deviceToken } = await send(phone, "enter_player", { room: room.toLowerCase() });
  assert.equal((await send(phone, "join", { name: "あき", generation: "teen" })).ok, true);

  // 司会者トークンがなければ、参加者からも操作できない
  for (const bad of ["x", "", null, deviceToken, undefined]) {
    assert.equal((await send(phone, "host_action", { room, token: bad, action: { type: "start_topic", topicId: "b1" } })).code, "not_host");
    assert.equal((await send(phone, "enter_host", { room, token: bad })).code, "not_host");
  }
  // 壊れた入力でもサーバーは落ちない
  for (const event of ["create_room", "enter_player", "enter_projector", "join", "answer", "host_action"]) {
    for (const payload of [null, 1, "x", [], {}]) await send(open(), event, payload);
    phone.emit(event);
  }

  await act({ type: "start_topic", topicId: "b1" });
  const view = host.received.at(-1).data;
  assert.equal(view.phase, "answering");
  const playerId = view.players[0].id;

  // 公開IDを知っていても、別の端末からは回答できない
  const other = open();
  await send(other, "enter_player", { room });
  assert.equal((await send(other, "answer", { playerId, roundId: view.round.id, yes: true, guess: 1 })).code, "not_your_player");
  assert.equal((await send(phone, "answer", { playerId, roundId: view.round.id, yes: true, guess: 1 })).ok, true);

  // 切断しても残り、同じトークンで復帰する
  phone.close();
  while (host.received.at(-1).data.players[0].connected) await new Promise((r) => setTimeout(r, 10));
  const back = open();
  const again = await send(back, "enter_player", { room, deviceToken });
  assert.equal(again.deviceToken, deviceToken);
  assert.deepEqual(again.view.me.map((p) => [p.id, p.answered]), [[playerId, true]]);
  assert.equal(host.received.at(-1).data.players[0].connected, true);

  for (const client of [host, other, back]) {
    const text = JSON.stringify(client.received);
    assert.ok(!text.includes(token) && !text.includes(deviceToken));
  }

  assert.equal((await send(open(), "enter_projector", { room: "ZZZZ" })).code, "room_not_found");
  time = ROOM_TTL_MS * 2;
  game.sweep();
  assert.equal((await send(back, "enter_player", { room, deviceToken })).code, "room_not_found");
  assert.equal(back.received.at(-1).event, "room_gone");
});

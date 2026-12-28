import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ROOM_TTL_MS } from "party-kit/server";
import { boot } from "./server.mjs";

let server;
let time = 0;
before(async () => (server = await boot({ now: () => time })));
after(() => server.stop());

test("認証・復帰・秘密・期限切れ", async () => {
  const { open } = server;
  const host = open();
  const { room, token } = await host.send("create_room", { totalRounds: 3 });
  assert.match(room, /^[A-Z0-9]{4}$/);
  assert.equal((await host.enter("host", room, token)).view.totalRounds, 3);

  const phone = open();
  const { token: deviceToken } = await phone.enter("player", room.toLowerCase());
  assert.equal((await phone.act("join", { name: "あき", generation: "teen" })).ok, true);

  // 司会者トークンがなければ、参加者からも操作できない
  for (const bad of ["x", "", null, deviceToken, undefined]) {
    assert.equal((await phone.enter("host", room, bad)).code, "not_host");
    assert.equal((await phone.act("start_topic", { topicId: "b1", token: bad })).code, "forbidden");
  }
  // 壊れた入力でもサーバーは落ちない
  for (const event of ["create_room", "enter", "action"]) {
    for (const payload of [null, 1, "x", [], {}]) await open().send(event, payload);
  }
  for (const type of ["join", "answer"]) {
    for (const payload of [null, 1, "x", [], {}]) assert.equal((await phone.act(type, payload)).ok, false);
  }
  for (const type of [null, {}, "constructor", "__proto__"]) assert.equal((await host.act(type)).code, "forbidden");

  await host.act("start_topic", { topicId: "b1" });
  const view = host.lastView();
  assert.equal(view.phase, "answering");
  const playerId = view.players[0].id;

  // 公開IDを知っていても、別の端末からは回答できない
  const other = open();
  await other.enter("player", room);
  const answer = { playerId, roundId: view.round.id, yes: true, guess: 1 };
  assert.equal((await other.act("answer", answer)).code, "not_your_player");
  assert.equal((await phone.act("answer", answer)).ok, true);

  // 切断しても残り、同じトークンで復帰する
  phone.close();
  while (host.lastView().players[0].connected) await new Promise((r) => setTimeout(r, 10));
  const back = open();
  const again = await back.enter("player", room, deviceToken);
  assert.equal(again.token, deviceToken);
  assert.deepEqual(again.view.me.map((p) => [p.id, p.answered]), [[playerId, true]]);
  assert.equal(host.lastView().players[0].connected, true);

  for (const client of [host, other, back]) {
    const text = JSON.stringify(client.received);
    assert.ok(!text.includes(token) && !text.includes(deviceToken));
  }

  assert.equal((await open().enter("projector", "ZZZZ")).code, "room_not_found");
  time = ROOM_TTL_MS * 2;
  server.rooms.sweep();
  assert.equal((await back.enter("player", room, deviceToken)).code, "room_not_found");
  assert.equal(back.received.at(-1).event, "room_gone");
});

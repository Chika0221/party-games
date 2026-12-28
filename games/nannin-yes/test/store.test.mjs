/** 保存のしくみそのものは party-kit のテストで確かめている。ここでは、このゲームの状態が正しく残るかを見る。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ROOM_TTL_MS, parseRooms, serializeRooms } from "party-kit/server";
import { game } from "../server/game.mjs";
import { addPlayer, applyHostAction, createRoom, submitAnswer } from "./helper.mjs";
import { boot } from "./server.mjs";

const wrap = (state) => ({ code: "TEAM", hostToken: "H".repeat(32), lastActivity: 0, state });
const save = (state) => serializeRooms([wrap(state)], game);
const restore = (text) => parseRooms(text, game)[0].state;

function makeRoom() {
  const room = createRoom();
  for (const id of ["a", "b"]) addPlayer(room, { id, deviceId: `DEVICE-${id}`, name: id, generation: "teen" });
  applyHostAction(room, { type: "add_topic", text: "追加のお題" });
  return room;
}

test("どの場面でも、保存して戻すと元と同じ", () => {
  const room = makeRoom();
  const check = () => assert.deepEqual(restore(save(room)), room);
  check();
  applyHostAction(room, { type: "start_topic", topicId: "c1" });
  submitAnswer(room, "DEVICE-a", { playerId: "a", roundId: 1, yes: true, guess: 1 });
  check();
  applyHostAction(room, { type: "close", roundId: 1 });
  check();
  while (room.phase !== "ranking") {
    applyHostAction(room, { type: "advance", from: room.phase });
    check();
  }
  applyHostAction(room, { type: "finish" });
  check();
});

test("締め切った問題の YES/NO は、ファイルに残さない", () => {
  const room = makeRoom();
  applyHostAction(room, { type: "start_topic", topicId: "c1" });
  submitAnswer(room, "DEVICE-a", { playerId: "a", roundId: 1, yes: true, guess: 1 });
  assert.match(save(room), /"yes":true/);
  applyHostAction(room, { type: "close", roundId: 1 });
  while (room.phase !== "ranking") {
    assert.doesNotMatch(save(room), /"yes":(true|false)/, room.phase);
    applyHostAction(room, { type: "advance", from: room.phase });
  }
});

test("続きから遊べない形なら、復元を断る", () => {
  const broken = [
    { ...makeRoom(), phase: "unknown" },
    { ...makeRoom(), phase: "answering" },
    { ...makeRoom(), phase: "closed" },
    { ...makeRoom(), players: [null] },
    { ...makeRoom(), usedTopicIds: [] },
    { ...makeRoom(), totalRounds: "10" },
  ];
  for (const state of broken) assert.throws(() => restore(save(state)), /状態の形/);
  // party-kit に移る前の形式
  const { usedTopicIds, ...old } = makeRoom();
  const room = { ...old, code: "TEAM", hostToken: "H".repeat(32), lastActivity: 0, usedTopicIds: [...usedTopicIds] };
  assert.throws(() => parseRooms(JSON.stringify({ version: 1, rooms: [room] }), game));
});

test("再起動しても、同じトークンで司会者・大画面・参加者が復帰する", async () => {
  let time = 0;
  let file = serializeRooms([], game);
  const start = () =>
    boot({
      now: () => time,
      rooms: parseRooms(file, game),
      onChange: (getRooms) => (file = serializeRooms(getRooms(), game)),
    });

  let server = await start();
  let [host, phone] = [server.open(), server.open()];
  const { room, token } = await host.send("create_room", { totalRounds: 3 });
  await host.enter("host", room, token);
  const { token: deviceToken } = await phone.enter("player", room);
  await phone.act("join", { name: "あき", generation: "teen" });
  await host.act("start_topic", { topicId: "b1" });
  const { view } = await phone.enter("player", room, deviceToken);
  await phone.act("answer", { playerId: view.me[0].id, roundId: view.round.id, yes: true, guess: 1 });
  await server.stop();

  server = await start();
  [host, phone] = [server.open(), server.open()];
  assert.equal((await server.open().enter("projector", room)).view.phase, "answering");
  assert.equal((await host.enter("host", room, "x")).code, "not_host");
  assert.equal((await host.enter("host", room, token)).view.players[0].answered, true);
  assert.equal((await phone.enter("player", room, deviceToken)).view.me[0].answered, true);
  assert.equal((await host.act("close", { roundId: view.round.id })).ok, true);
  for (const from of ["closed", "reveal_count"]) await host.act("advance", { from });
  assert.equal((await phone.enter("player", room, deviceToken)).view.me[0].result.points, 5);
  await server.stop();

  // 止まっている間に期限が切れた部屋は戻らず、ファイルからも消える
  time = ROOM_TTL_MS;
  server = await start();
  assert.equal((await server.open().enter("projector", room)).code, "room_not_found");
  await server.stop();
  assert.deepEqual(JSON.parse(file).rooms, []);
});

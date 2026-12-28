import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { ROOM_TTL_MS, addPlayer, applyHostAction, createRoom, submitAnswer } from "../server/game.mjs";
import { attachGame } from "../server/sockets.mjs";
import { createFileStore, parseRooms, serializeRooms } from "../server/store.mjs";

let dir, logs;
const open = () => createFileStore({ dir, delayMs: 5, log: (message) => logs.push(message) });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "nannin-yes-"));
  logs = [];
});
afterEach(() => rm(dir, { recursive: true, force: true }));

function makeRoom() {
  const room = createRoom({ code: "TEST", hostToken: "HOST-SECRET", now: 0 });
  for (const id of ["a", "b"]) addPlayer(room, { id, deviceToken: `DEVICE-SECRET-${id}`, name: id, generation: "teen" });
  applyHostAction(room, { type: "add_topic", text: "追加のお題" });
  return room;
}

test("どの場面でも、保存して戻すと元と同じ", () => {
  const room = makeRoom();
  const check = () => assert.deepEqual(parseRooms(serializeRooms([room])), [room]);
  check();
  applyHostAction(room, { type: "start_topic", topicId: "c1" });
  submitAnswer(room, "DEVICE-SECRET-a", { playerId: "a", roundId: 1, yes: true, guess: 1 });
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

test("続けて保存しても最新が残り、本人だけが読める", async () => {
  const store = open();
  assert.deepEqual(await store.load(), []);
  const room = makeRoom();
  await writeFile(join(dir, "rooms.json.tmp"), "書きかけ", { mode: 0o644 });
  for (let i = 1; i <= 20; i++) {
    room.players[0].score = i;
    store.save(() => [room]);
    if (i % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 4));
  }
  await store.flush();
  assert.equal((await open().load())[0].players[0].score, 20);
  assert.equal((await stat(join(dir, "rooms.json"))).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(dir), ["rooms.json"]);
  assert.deepEqual(logs, []);
});

test("壊れたファイルは別名で残し、空で始める。中身はログに出さない", async () => {
  const good = JSON.parse(serializeRooms([makeRoom()]));
  const broken = [
    "SECRET{",
    "null",
    JSON.stringify({ ...good, version: 99 }),
    JSON.stringify({ ...good, rooms: [{ ...good.rooms[0], phase: "answering", hostToken: "SECRET" }] }),
    JSON.stringify({ ...good, rooms: [{ ...good.rooms[0], players: [null] }] }),
  ];
  for (const text of broken) {
    await writeFile(join(dir, "rooms.json"), text);
    assert.deepEqual(await open().load(), []);
    const [kept, ...rest] = await readdir(dir);
    assert.match(kept, /^rooms\.broken-\d+\.json$/);
    assert.deepEqual(rest, []);
    assert.equal(await readFile(join(dir, kept), "utf8"), text);
    await rm(join(dir, kept));
  }
  assert.equal(logs.length, broken.length);
  assert.ok(!logs.join().includes("SECRET"));
});

test("書き込めなくても例外を出さず、直ったら保存する", { skip: process.getuid?.() === 0 }, async () => {
  const store = open();
  const room = makeRoom();
  await chmod(dir, 0o500);
  store.save(() => [room]);
  await store.flush();
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes("SECRET"));
  await chmod(dir, 0o700);
  await store.flush();
  assert.equal((await open().load()).length, 1);
});

test("再起動しても、同じトークンで司会者・大画面・参加者が復帰する", async () => {
  let time = 0;
  const clients = [];
  async function boot() {
    const store = open();
    const server = createServer();
    const io = new Server(server);
    const game = attachGame(io, { now: () => time, rooms: await store.load(), onChange: store.save });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const client = connect(`http://127.0.0.1:${server.address().port}`, { transports: ["websocket"], forceNew: true });
    clients.push(client);
    return {
      send: (event, payload) => client.timeout(2000).emitWithAck(event, payload),
      async stop() {
        await store.flush();
        client.close();
        game.stop();
        await io.close();
      },
    };
  }

  let { send, stop } = await boot();
  const { room, token } = await send("create_room", { totalRounds: 3 });
  const { deviceToken } = await send("enter_player", { room });
  await send("join", { name: "あき", generation: "teen" });
  await send("host_action", { room, token, action: { type: "start_topic", topicId: "b1" } });
  const { view } = await send("enter_player", { room, deviceToken });
  await send("answer", { playerId: view.me[0].id, roundId: view.round.id, yes: true, guess: 1 });
  await stop();

  ({ send, stop } = await boot());
  assert.equal((await send("enter_projector", { room })).view.phase, "answering");
  assert.equal((await send("enter_host", { room, token: "x" })).code, "not_host");
  assert.equal((await send("enter_host", { room, token })).view.players[0].answered, true);
  assert.equal((await send("enter_player", { room, deviceToken })).view.me[0].answered, true);
  const act = (action) => send("host_action", { room, token, action });
  assert.equal((await act({ type: "close", roundId: view.round.id })).ok, true);
  for (const from of ["closed", "reveal_count"]) await act({ type: "advance", from });
  assert.equal((await send("enter_player", { room, deviceToken })).view.me[0].result.points, 5);
  await stop();

  // 止まっている間に期限が切れた部屋は戻らず、ファイルからも消える
  time = ROOM_TTL_MS;
  ({ send, stop } = await boot());
  assert.equal((await send("enter_projector", { room })).code, "room_not_found");
  await stop();
  assert.deepEqual(JSON.parse(await readFile(join(dir, "rooms.json"), "utf8")).rooms, []);
  clients.forEach((client) => client.close());
});

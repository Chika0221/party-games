import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { GameError, ROOM_TTL_MS, attachRooms } from "../server/index.mjs";

/** 押した回数を数えるだけのゲーム。 */
const game = {
  createState: ({ max = 3 }) => ({ max, counts: new Map() }),
  playerActions: {
    press(state, _payload, deviceId) {
      const count = (state.counts.get(deviceId) ?? 0) + 1;
      if (count > state.max) throw new GameError("押しすぎです");
      state.counts.set(deviceId, count);
    },
    crash() {
      throw new TypeError("内部の事情");
    },
  },
  hostActions: {
    clear: (state) => state.counts.clear(),
  },
  views: {
    host: (state, connected) => ({ counts: [...state.counts], connected: [...connected] }),
    projector: (state) => ({ total: state.counts.size }),
    player: (state, deviceId) => ({ mine: state.counts.get(deviceId) ?? 0 }),
  },
};

let io, rooms, url;
let time = 0;
const clients = [];

before(async () => {
  const server = createServer();
  io = new Server(server);
  rooms = attachRooms(io, game, { now: () => time });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  clients.forEach((client) => client.close());
  rooms.stop();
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
const act = (client, type, payload) => send(client, "action", { type, payload });
const lastView = (client) => client.received.filter(({ event }) => event === "state").at(-1)?.data;
async function until(check) {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail("待っても条件を満たしませんでした");
}

async function setup(options = {}) {
  const host = open();
  const { room, token } = await send(host, "create_room", options);
  assert.match(room, /^[A-Z0-9]{4}$/);
  await send(host, "enter", { room, role: "host", token });
  return { host, room, token };
}

test("司会者トークンがなければ、司会者の席にも操作にも届かない", async () => {
  const { host, room } = await setup();
  const phone = open();
  const { token: deviceToken } = await send(phone, "enter", { room, role: "player" });

  assert.equal((await act(open(), "clear")).code, "no_seat");
  for (const token of ["x", "", null, undefined, deviceToken]) {
    assert.equal((await send(phone, "enter", { room, role: "host", token })).code, "not_host");
  }
  assert.equal((await act(phone, "press")).ok, true, "断られても元の席は残る");
  assert.equal((await act(phone, "clear")).code, "forbidden");
  assert.equal((await act(host, "press")).code, "forbidden");
  assert.equal(lastView(host).counts.length, 1);
  assert.equal((await act(host, "clear")).ok, true);

  const screen = open();
  await send(screen, "enter", { room, role: "projector" });
  assert.equal((await act(screen, "clear")).code, "forbidden");
});

test("切断しても状態が残り、同じトークンで復帰する", async () => {
  const { host, room } = await setup();
  const phone = open();
  const { token } = await send(phone, "enter", { room: ` ${room.toLowerCase()} `, role: "player" });
  await act(phone, "press");
  assert.equal(lastView(host).connected.length, 1);
  phone.close();
  await until(() => lastView(host).connected.length === 0);

  const back = open();
  const again = await send(back, "enter", { room, role: "player", token });
  assert.deepEqual(again.view, { mine: 1 });
  assert.equal(again.token, token);
  assert.equal(lastView(host).connected.length, 1);

  const other = open();
  assert.deepEqual((await send(other, "enter", { room, role: "player" })).view, { mine: 0 });
});

test("部屋を作り直した知らせは、司会者の画面が残っていない部屋の、参加者と大画面にだけ届く", async () => {
  const { host, room, token } = await setup();
  const phone = open();
  const screen = open();
  await send(phone, "enter", { room, role: "player" });
  await send(screen, "enter", { room, role: "projector" });
  const moved = (client) => client.received.filter(({ event }) => event === "room_moved").length;
  const next = open();
  assert.equal((await send(next, "move_room", { room, token: "x" })).code, "not_host");
  assert.equal((await send(next, "move_room", { room, token })).ok, true);
  await act(phone, "press");
  assert.deepEqual([moved(phone), moved(screen)], [0, 0], "司会者がまだいる");
  host.close();
  await until(async () => (await send(next, "move_room", { room, token })).ok && moved(phone) > 0);
  await until(() => moved(screen) > 0);
});

test("トークンはほかの端末へ送らず、公開IDでは復帰できない", async () => {
  const { host, room, token } = await setup();
  const phone = open();
  const { token: deviceToken } = await send(phone, "enter", { room, role: "player" });
  const screen = open();
  await send(screen, "enter", { room, role: "projector" });
  await act(phone, "press");
  await until(() => lastView(screen)?.total === 1);

  for (const client of [host, phone, screen]) {
    const text = JSON.stringify(client.received);
    assert.ok(!text.includes(token) && !text.includes(deviceToken));
  }
  const [publicId] = lastView(host).connected;
  const thief = open();
  assert.deepEqual((await send(thief, "enter", { room, role: "player", token: publicId })).view, { mine: 0 });
});

test("壊れた入力でも落ちず、想定外のエラーは中身を見せない", async (t) => {
  const { room } = await setup();
  const phone = open();
  await send(phone, "enter", { room, role: "player" });
  for (const event of ["create_room", "enter", "action"]) {
    for (const payload of [null, 1, "x", [], {}]) await send(phone, event, payload);
    phone.emit(event);
  }
  for (const type of ["constructor", "__proto__", null, {}]) {
    assert.equal((await act(phone, type)).code, "forbidden");
  }
  const log = t.mock.method(console, "error", () => {});
  assert.deepEqual(await act(phone, "crash"), { ok: false, code: "internal", message: "処理できませんでした" });
  assert.equal(log.mock.callCount(), 1);
  assert.equal((await act(phone, "press")).ok, true);
});

test("部屋を作るときの設定がゲームに届き、GameError の文が返る", async () => {
  const { room } = await setup({ max: 1 });
  const phone = open();
  await send(phone, "enter", { room, role: "player" });
  await act(phone, "press");
  assert.deepEqual(await act(phone, "press"), { ok: false, code: "bad_request", message: "押しすぎです" });
});

test("放置された部屋は消え、見ている端末に知らせる", async () => {
  const { host, room, token } = await setup();
  time += ROOM_TTL_MS;
  rooms.sweep();
  await until(() => host.received.at(-1)?.event === "room_gone");
  assert.equal((await send(host, "enter", { room, role: "host", token })).code, "room_not_found");
  assert.equal((await act(host, "clear")).code, "no_seat");
});

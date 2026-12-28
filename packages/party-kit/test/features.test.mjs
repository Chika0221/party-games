import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { EMPTY_ROOM_MS, ROOM_TTL_MS, attachRooms } from "../server/index.mjs";
import { createFileStore } from "../server/store.mjs";

const cleanups = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** 秒読みと、音を出す大画面を持つゲーム。 */
function makeGame(options) {
  const game = {
    closed: [],
    createState: () => ({ count: 0, nextAt: null, seen: [], sound: null }),
    hostActions: {
      start: (state, { count }, { now }) => Object.assign(state, { count, nextAt: now() + 20 }),
      stick: (state, _payload, { now }) => Object.assign(state, { count: 100, nextAt: now(), stuck: true }),
      cheer: (_state, _payload, { notify }) => notify("cheer", { loud: true }),
      fail(_state, _payload, { notify }) {
        notify("cheer");
        throw new TypeError("内部の事情");
      },
    },
    playerActions: {},
    projectorActions: {
      sound: (state, _payload, connectionId) => (state.sound = connectionId),
    },
    timers: {
      countdown: {
        at: (state) => state.nextAt,
        run(state, { now, notify }) {
          state.count--;
          if (state.stuck) return;
          state.nextAt = state.count > 0 ? now() + 20 : null;
          if (state.count === 0) notify("finished");
        },
      },
    },
    onConnectionChange(state, { role, id, connected }) {
      state.seen.push([role, connected]);
      if (state.sound === id && !connected) state.sound = null;
    },
    onClose: (_state, { code }) => game.closed.push(code),
    views: {
      host: (state, connected, { projectors }) => ({ ...state, online: connected.size, screens: projectors.size }),
      projector: (state, connectionId) => ({ count: state.count, mine: state.sound === connectionId }),
      player: (_state, _deviceId, { connected }) => ({ online: connected.size }),
    },
    ...options,
  };
  return game;
}

async function boot(game, options) {
  const server = createServer();
  const io = new Server(server);
  const rooms = attachRooms(io, game, options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  let running = true;
  const stop = async () => {
    if (!running) return;
    running = false;
    rooms.stop();
    await io.close();
  };
  cleanups.push(stop);
  return {
    rooms,
    stop,
    open() {
      const socket = connect(url, { transports: ["websocket"], forceNew: true });
      cleanups.push(() => socket.close());
      const received = [];
      socket.onAny((event, data) => received.push({ event, data }));
      const send = (event, payload = {}) => socket.timeout(2000).emitWithAck(event, payload);
      return {
        received,
        send,
        act: (type, payload) => send("action", { type, payload }),
        view: () => received.findLast(({ event }) => event === "state")?.data,
        count: (event) => received.filter((item) => item.event === event).length,
        close: () => socket.close(),
      };
    },
  };
}

async function until(check) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail("待っても条件を満たしませんでした");
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup(app) {
  const host = app.open();
  const { room, token } = await host.send("create_room");
  assert.equal((await host.send("enter", { room, role: "host", token })).ok, true);
  const join = async (role) => {
    const client = app.open();
    assert.equal((await client.send("enter", { room, role })).ok, true);
    return client;
  };
  return { host, room, token, join };
}

test("タイマーが状態を進めて全員に届き、部屋が消えたら止まる", async () => {
  const app = await boot(makeGame());
  const { host, join } = await setup(app);
  const screen = await join("projector");
  await host.act("start", { count: 3 });
  await until(() => screen.count("notice") === 1);
  assert.deepEqual(screen.received.at(-1), { event: "notice", data: { type: "finished", payload: {} } });
  assert.equal(screen.view().count, 0);

  await host.act("start", { count: 1000 });
  assert.equal((await host.send("close_room")).ok, true);
  await until(() => screen.received.at(-1).event === "room_gone");
  const before = screen.received.length;
  await pause(60);
  assert.equal(screen.received.length, before);
});

test("run が時刻を進めなくても、鳴り続けない", async () => {
  const app = await boot(makeGame());
  const { host } = await setup(app);
  await host.act("stick");
  await until(() => host.view().count === 99);
  await pause(50);
  assert.equal(host.view().count, 99);
});

test("合図は全員に届き、失敗した操作の合図は送らない", async (t) => {
  t.mock.method(console, "error", () => {});
  const app = await boot(makeGame());
  const { host, join } = await setup(app);
  const [screen, phone] = [await join("projector"), await join("player")];
  assert.equal((await host.act("fail")).code, "internal");
  await host.act("cheer");
  for (const client of [host, screen, phone]) {
    await until(() => client.count("notice") > 0);
    assert.equal(client.count("notice"), 1);
    assert.deepEqual(client.received.at(-1).data, { type: "cheer", payload: { loud: true } });
  }
});

test("大画面は接続ごとに区別され、切断が分かる", async () => {
  const app = await boot(makeGame());
  const { host, join } = await setup(app);
  const [first, second] = [await join("projector"), await join("projector")];
  await until(() => host.view().screens === 2);
  assert.equal((await first.act("start", { count: 1 })).code, "forbidden");
  assert.equal((await first.act("constructor")).code, "forbidden");
  assert.equal((await first.act("sound")).ok, true);
  await until(() => first.view().mine && second.view());
  assert.equal(second.view().mine, false);
  first.close();
  await until(() => host.view().sound === null && host.view().screens === 1);
});

test("同じ端末で画面を2つ開いても、参加者としては1人", async () => {
  const app = await boot(makeGame());
  const { host, room } = await setup(app);
  const [phone, tab] = [app.open(), app.open()];
  const { token } = await phone.send("enter", { room, role: "player" });
  await tab.send("enter", { room, role: "player", token });
  tab.close();
  await pause(50);
  assert.deepEqual(host.view().seen, [["player", true]]);
  phone.close();
  await until(() => host.view().online === 0);
  assert.deepEqual(host.view().seen, [["player", true], ["player", false]]);
});

test("部屋を閉じられるのは司会者だけ", async () => {
  const game = makeGame();
  const app = await boot(game);
  const { host, room, token, join } = await setup(app);
  const phone = await join("player");
  assert.equal((await app.open().send("close_room")).code, "no_seat");
  assert.equal((await phone.send("close_room")).code, "forbidden");
  assert.equal((await host.send("close_room")).ok, true);
  await until(() => phone.count("room_gone") === 1);
  assert.deepEqual(game.closed, [room]);
  assert.equal((await host.send("enter", { room, role: "host", token })).code, "room_not_found");
});

test("maxRooms に達したら断り、誰もいない部屋は10分後に譲る", async () => {
  let time = 0;
  const game = makeGame({ maxRooms: 1 });
  const app = await boot(game, { now: () => time });
  const { host, room } = await setup(app);
  const other = app.open();
  time += EMPTY_ROOM_MS * 2;
  assert.equal((await other.send("create_room")).code, "busy", "人がいる間は片付けない");
  host.close();
  await pause(100);
  time += EMPTY_ROOM_MS - 1;
  assert.equal((await other.send("create_room")).code, "busy");
  time += 1;
  assert.equal((await other.send("create_room")).ok, true);
  assert.deepEqual(game.closed, [room]);
});

test("Socket.IO を通らない処理でも、司会者を確かめて状態を変えられる", async () => {
  const app = await boot(makeGame());
  const { host, room, token } = await setup(app);
  assert.equal(app.rooms.isHost(room.toLowerCase(), token), true);
  for (const [code, given] of [[room, "x"], [room, undefined], ["XXXX", token], [null, token]]) {
    assert.equal(app.rooms.isHost(code, given), false);
  }
  assert.equal(app.rooms.update(room, (state) => (state.count = 7)), true);
  await until(() => host.view()?.count === 7);
  await host.send("close_room");
  assert.equal(app.rooms.isHost(room, token), false);
  assert.equal(app.rooms.update(room, () => assert.fail()), false);
});

test("起動し直しても、同じトークンで復帰し、タイマーも続く。期限切れの部屋は戻さない", async () => {
  const dir = await mkdtemp(join(tmpdir(), "party-kit-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true }));
  let offset = 0;
  const now = () => Date.now() + offset;
  const start = async () => {
    const store = createFileStore({ dir, delayMs: 5 });
    const app = await boot(makeGame(), { now, rooms: await store.load(), onChange: store.save });
    const stop = async () => {
      await app.stop();
      await store.flush();
    };
    return { ...app, stop };
  };

  let app = await start();
  const { host, room, token } = await setup(app);
  const { token: deviceToken } = await app.open().send("enter", { room, role: "player" });
  await host.act("start", { count: 1000 });
  await app.stop();

  app = await start();
  const back = app.open();
  const { view } = await back.send("enter", { room, role: "host", token });
  assert.ok(view.count > 0);
  await until(() => back.view()?.count < view.count);
  const phone = await app.open().send("enter", { room, role: "player", token: deviceToken });
  assert.equal(phone.token, deviceToken);
  await app.stop();

  offset = ROOM_TTL_MS;
  app = await start();
  assert.equal((await app.open().send("enter", { room, role: "host", token })).code, "room_not_found");
  await app.stop();
});

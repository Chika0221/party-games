import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { createFileStore, parseRooms, serializeRooms } from "../server/store.mjs";

const HOST_TOKEN = "SECRET".padEnd(32, "x");
const makeRoom = (state = { count: 0 }, code = "ACDE") => ({ code, hostToken: HOST_TOKEN, lastActivity: 0, state });

let dir, logs;
const open = (options) => createFileStore({ dir, delayMs: 5, log: (message) => logs.push(message), ...options });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "party-kit-"));
  logs = [];
});
afterEach(() => rm(dir, { recursive: true, force: true }));

test("Map や Set を含む状態も、保存して戻すと元と同じ", () => {
  const state = {
    answers: new Map([["a", { tags: new Set([1, 2]), text: "x" }]]),
    empty: [new Map(), new Set(), [], {}, null, undefined],
    numbers: [0, 1.5, Infinity, -Infinity, NaN],
    // 保存の印と同じ形を利用者が入力しても、別の値に化けない。
    typed: [{ $: "map", v: [] }, { $: "x" }, "$", JSON.parse('{"__proto__":{"admin":true}}')],
  };
  const [restored] = parseRooms(serializeRooms([makeRoom(state)]));
  assert.deepEqual(restored, makeRoom(state));
  assert.equal(restored.state.typed[3].admin, undefined);
});

test("saveState と restoreState で、残す形を変えられる", () => {
  const conversion = {
    saveState: ({ secret, ...state }) => ({ ...state, hadSecret: Boolean(secret) }),
    restoreState: (saved) => ({ ...saved, secret: null }),
  };
  const text = serializeRooms([makeRoom({ count: 1, secret: "ひみつ" })], conversion);
  assert.ok(!text.includes("ひみつ"));
  assert.deepEqual(parseRooms(text, conversion)[0].state, { count: 1, hadSecret: true, secret: null });
});

test("続けて保存しても最新が残り、本人だけが読める", async () => {
  const store = open();
  assert.deepEqual(await store.load(), []);
  const room = makeRoom();
  await writeFile(join(dir, "rooms.json.tmp"), "書きかけ", { mode: 0o644 });
  for (let i = 1; i <= 20; i++) {
    room.state.count = i;
    store.save(() => [room]);
    if (i % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 4));
  }
  await store.flush();
  assert.equal((await open().load())[0].state.count, 20);
  assert.equal((await stat(join(dir, "rooms.json"))).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(dir), ["rooms.json"]);
  assert.deepEqual(logs, []);
});

test("壊れたファイルは別名で残し、空で始める。中身はログに出さない", async () => {
  const good = JSON.parse(serializeRooms([makeRoom()]));
  const [room] = good.rooms;
  const restoreState = (saved) => {
    if (typeof saved.count !== "number") throw new Error("SECRET");
    return saved;
  };
  const broken = [
    "SECRET{",
    "null",
    { ...good, version: 99 },
    { ...good, rooms: [null] },
    { ...good, rooms: [{ ...room, code: "SECRET" }] },
    { ...good, rooms: [{ ...room, hostToken: "SECRET" }] },
    { ...good, rooms: [{ ...room, lastActivity: null }] },
    { ...good, rooms: [room, room] },
    { ...good, rooms: [{ ...room, state: { $: "SECRET" } }] },
    { ...good, rooms: [{ ...room, state: { count: "SECRET" } }] },
  ].map((value) => (typeof value === "string" ? value : JSON.stringify(value)));
  for (const text of broken) {
    await writeFile(join(dir, "rooms.json"), text);
    assert.deepEqual(await open({ restoreState }).load(), [], text);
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
  await chmod(dir, 0o500);
  store.save(() => [makeRoom()]);
  await store.flush();
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes("SECRET"));
  await chmod(dir, 0o700);
  await store.flush();
  assert.equal((await open().load()).length, 1);
});

test("保存できない値は、型の名前だけを知らせる", async () => {
  class Board {
    secret = "SECRET";
  }
  for (const [state, name] of [[{ board: new Board() }, "Board"], [{ run() {} }, "function"]]) {
    const store = open();
    store.save(() => [makeRoom(state)]);
    await store.flush();
    assert.match(logs.at(-1), new RegExp(`${name} は保存できません`));
  }
  assert.ok(!logs.join().includes("SECRET"));
  assert.deepEqual(await readdir(dir), []);
});

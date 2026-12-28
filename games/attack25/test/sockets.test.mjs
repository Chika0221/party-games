import assert from "node:assert/strict";
import test from "node:test";
import { sleep, start } from "./helper.mjs";

const FLIP_MS = 40;
const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(92, 7)]);

test("解答は、表示するまで司会者以外に一度も届かない", async (t) => {
  const { createRoom, enter } = await start(t);
  const { code, host } = await createRoom();
  const [player, board] = [await enter("player", code), await enter("projector", code)];
  await host.act("updateQuestion", { questionText: "Q", answerText: "秘密" });
  const late = await enter("player", code);
  await sleep(50);
  assert.equal(host.last().answerText, "秘密");
  for (const c of [player, board, late]) assert.ok(!JSON.stringify(c.states).includes("秘密"));
  await host.act("updateQuestion", { showAnswer: true });
  await sleep(50);
  assert.equal(player.last().answerText, "秘密");
});

test("司会の操作は、部屋を作った端末だけができる", async (t) => {
  const { createRoom, enter, open } = await start(t);
  const { code, host } = await createRoom();
  await assert.rejects(enter("host", code), /not_host/);
  await assert.rejects(enter("host", code, "x".repeat(32)), /not_host/);

  const [player, board, stranger] = [await enter("player", code), await enter("projector", code), await open()];
  for (const c of [player, board]) {
    for (const type of ["updateQuestion", "placePanel", "correctAnswer", "resetPlayers", "deleteAsset", "undo"]) {
      assert.equal((await c.act(type, { questionText: "乗っ取り", index: 12, color: 1 })).code, "forbidden");
    }
    assert.equal((await c.ask("close_room", {})).code, "forbidden");
  }
  assert.equal((await stranger.act("placePanel", { index: 12, color: 1 })).code, "no_seat");
  assert.equal(host.last().questionText, "");
});

test("再接続で同じ席に戻り、トークンは誰にも配信されない", async (t) => {
  const { createRoom, enter } = await start(t);
  const { code, host } = await createRoom();
  const player = await enter("player", code);
  assert.equal((await player.act("join", { name: "A" })).ok, true);
  const seat = player.last().me;
  assert.deepEqual([seat.name, seat.color], ["A", 1]);

  // 同じブラウザの別のタブは、同じ参加者になる。片方を閉じても、つながったまま
  const tab = await enter("player", code, player.token);
  assert.deepEqual(tab.last().me, seat);
  player.close();
  await sleep(50);
  assert.equal(host.last().players[0].connected, true);
  tab.close();
  await sleep(50);
  assert.equal(host.last().players[0].connected, false);

  const back = await enter("player", code, player.token);
  await sleep(50);
  assert.deepEqual(back.last().me, seat);
  assert.equal(host.last().players[0].connected, true);
  assert.equal((await enter("player", code)).last().me, null);
  assert.ok(!JSON.stringify(host.states).includes(player.token));
});

test("4人まで参加でき、早押しは先に届いた1人だけが取る", async (t) => {
  const { createRoom, enter } = await start(t);
  const { code, host } = await createRoom();
  const players = [];
  for (let i = 1; i <= 5; i++) players.push(await enter("player", code));
  const joins = [];
  for (const [i, p] of players.entries()) joins.push((await p.act("join", { name: `P${i + 1}` })).ok);
  assert.deepEqual(joins, [true, true, true, true, false]);
  assert.deepEqual(host.last().players.map((p) => p.color), [1, 2, 3, 4]);

  const buzzes = await Promise.all(players.map((p) => p.act("buzz")));
  assert.equal(buzzes.filter((r) => r.ok).length, 1);
  await host.act("wrongAnswer");
  await sleep(50);
  assert.deepEqual(players[1].notices.map((n) => n.type), ["wrongAnswer"]);
  await host.act("resetPlayers");
  await sleep(50);
  assert.equal(players[0].last().me, null);
});

test("反転は1枚ずつ進み、途中のリセットの後に復活しない", async (t) => {
  const { createRoom } = await start(t, { flipIntervalMs: FLIP_MS });
  const { host } = await createRoom();
  for (const [index, color] of [[12, 1], [13, 2]]) {
    assert.equal((await host.act("placePanel", { index, color })).ok, true);
  }
  await host.act("placePanel", { index: 14, color: 1 });
  await sleep(FLIP_MS * 3);
  assert.equal(host.last().board[13], 1);
  assert.equal(host.last().flipping, false);

  await host.act("undo");
  await host.act("placePanel", { index: 14, color: 1 });
  await host.act("resetBoard");
  await sleep(FLIP_MS * 3);
  assert.ok(host.last().board.every((c) => c === 0));
});

test("反転と隠し絵の途中で起動し直しても、続きから進み、同じ端末で戻れる", async (t) => {
  const first = await start(t, { flipIntervalMs: 300 });
  const room = await first.createRoom();
  const player = await first.enter("player", room.code);
  await player.act("join", { name: "A" });
  const { id } = await first.upload(room, PNG);
  await room.host.act("updateQuestion", { questionText: "Q", answerText: "A", format: "hidden", media: `upload:${id}` });
  await room.host.act("setRevealSeconds", { seconds: 1 });
  await room.host.act("playMedia");
  // 11:赤 12:緑 13:緑 の横に赤を置き、2枚がひっくり返る途中で止める
  for (const [index, color, force] of [[10, 1, true], [11, 2, true], [12, 2, true]]) {
    await room.host.act("placePanel", { index, color, force });
  }
  await room.host.act("placePanel", { index: 13, color: 1 });
  assert.equal(room.host.last().flipping, true);
  const saved = first.save();
  assert.ok(!saved.includes(PNG.toString("base64").slice(0, 20)));
  await first.stop();

  const second = await start(t, { flipIntervalMs: 50, saved });
  const host = await second.enter("host", room.code, room.token);
  assert.equal(host.last().players[0].connected, false);
  const back = await second.enter("player", room.code, player.token);
  assert.equal(back.last().me.name, "A");
  await sleep(1300);
  assert.deepEqual(host.last().board.slice(10, 14), [1, 1, 1, 1]);
  assert.ok(host.last().media.opened.length >= 1);
  // 素材は残らない。それでも解答を出して、先へ進める
  assert.deepEqual(host.last().assets, []);
  assert.equal((await host.act("updateQuestion", { showAnswer: true })).ok, true);
  assert.equal((await host.act("updateQuestion", { questionText: "", answerText: "", showAnswer: false })).ok, true);
});

test("部屋は同時に1つ。閉じると、素材を捨てて次を作れる", async (t) => {
  const { createRoom, enter, upload, media } = await start(t);
  const room = await createRoom();
  const player = await enter("player", room.code);
  await player.act("join", { name: "A" });
  assert.equal((await upload(room, PNG)).status, 201);
  await assert.rejects(createRoom(), /busy/);

  const gone = new Promise((resolve) => player.once("room_gone", resolve));
  assert.equal((await room.host.ask("close_room", {})).ok, true);
  await gone;
  assert.deepEqual([media.list().length, media.usedBytes], [0, 0]);
  assert.equal((await upload(room, PNG)).status, 403);

  const next = await createRoom();
  assert.notEqual(next.token, room.token);
  assert.deepEqual([next.host.last().players, next.host.last().assets], [[], []]);
});

test("callbackの欠落や不正な引数でも落ちない", async (t) => {
  const { createRoom, enter } = await start(t);
  const { code, host } = await createRoom();
  const [player, board] = [await enter("player", code), await enter("projector", code)];
  const bads = [undefined, null, 1, "x", [], { __proto__: null }, { index: {}, name: [], id: {}, seq: {}, status: {}, duration: "x" }];
  const types = {
    host: ["resetPlayers", "resetBuzzer", "nextQuestion", "correctAnswer", "wrongAnswer", "updateQuestion", "playMedia",
      "pauseMedia", "seekMedia", "revealAll", "setRevealSeconds", "deleteAsset", "placePanel", "erasePanel", "resetBoard",
      "undo", "startAttackChance", "cancelAttackChance"],
    player: ["join", "leave", "buzz"],
    board: ["enableSound", "mediaStatus"],
  };
  for (const [c, list] of [[host, types.host], [player, types.player], [board, types.board]]) {
    c.emit("action");
    for (const type of [...list, "constructor", "__proto__", null]) {
      c.emit("action", { type });
      for (const payload of bads) {
        assert.notEqual((await c.ask("action", { type, payload })).code, "internal", `${type}`);
      }
    }
  }
  assert.equal((await player.act("join", { name: "まだ動く" })).ok, true);
});

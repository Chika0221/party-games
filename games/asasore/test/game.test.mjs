import assert from "node:assert/strict";
import { test } from "node:test";
import { game } from "../server/game.mjs";
import { ANSWER_MAX, MAX_PLAYERS, NAME_MAX, TOPIC_MAX } from "../shared/constants.mjs";

const { createState, hostActions, playerActions, views, restoreState } = game;
const none = new Set();

function setup(...names) {
  const state = createState();
  for (const name of names) playerActions.join(state, { name }, `id-${name}`);
  return state;
}
const answer = (state, name, text) => playerActions.answer(state, { roundId: state.roundId, text }, `id-${name}`);
const statuses = (state) => state.players.map((p) => p.status);

test("お題から正解の決定、次のお題まで進む", () => {
  const state = setup("あき", "はる", "なつ");
  hostActions.setTopic(state, { topic: " 「あ」から始まる\n言葉 " });
  assert.equal(state.topic, "「あ」から始まる 言葉");
  answer(state, "あき", "朝日");
  answer(state, "はる", "雨");
  playerActions.open(state, {}, "id-あき");
  assert.deepEqual(statuses(state), ["opened", "answered", "thinking"]);
  hostActions.openAll(state);
  assert.deepEqual(statuses(state), ["opened", "opened", "thinking"]);
  hostActions.setCorrect(state, { playerId: "id-はる" });
  assert.equal(views.projector(state).correctAnswer, "雨");
  hostActions.clearCorrect(state);
  assert.equal(views.projector(state).correctAnswer, null);
  hostActions.setCorrect(state, { playerId: "id-あき" });
  hostActions.setTopic(state, { topic: "次" });
  assert.equal(state.correctAnswer, null);
  assert.deepEqual(statuses(state), ["thinking", "thinking", "thinking"]);
});

test("オープンするまで、回答の本文は本人にしか届かない", () => {
  const state = setup("あき", "はる");
  hostActions.setTopic(state, { topic: "お題" });
  answer(state, "あき", "ひみつの答え");
  const others = () => [views.host(state, none), views.projector(state), views.player(state, "id-はる"), views.player(state, "未登録")];
  for (const view of others()) assert.ok(!JSON.stringify(view).includes("ひみつの答え"));
  assert.equal(views.projector(state).players[0].status, "answered");
  assert.equal(views.player(state, "id-あき").me.answer, "ひみつの答え");
  playerActions.open(state, {}, "id-あき");
  assert.equal(views.host(state, none).players[0].answer, "ひみつの答え");
  assert.equal(views.projector(state).players[0].answer, "ひみつの答え");
});

test("全体と1人だけのリセット", () => {
  const state = setup("あき", "はる");
  answer(state, "あき", "a");
  answer(state, "はる", "b");
  hostActions.openAll(state);
  hostActions.setCorrect(state, { playerId: "id-あき" });
  hostActions.resetPlayer(state, { playerId: "id-はる" });
  assert.deepEqual(statuses(state), ["opened", "thinking"]);
  assert.equal(state.players[1].answer, "");
  hostActions.resetAll(state);
  assert.deepEqual(statuses(state), ["thinking", "thinking"]);
  assert.equal(state.correctAnswer, null);
});

test("退出させると番号が詰まり、その端末は登録し直せる。切断では変わらない", () => {
  const state = setup("あき", "はる", "なつ");
  const numbers = () => views.host(state, new Set(["id-はる"])).players.map((p) => [p.name, p.number, p.online]);
  assert.deepEqual(numbers(), [["あき", 1, false], ["はる", 2, true], ["なつ", 3, false]]);
  hostActions.kick(state, { playerId: "id-あき" });
  assert.deepEqual(numbers(), [["はる", 1, true], ["なつ", 2, false]]);
  assert.equal(views.player(state, "id-あき").me, null);
  playerActions.join(state, { name: "あき" }, "id-あき");
  assert.equal(views.player(state, "id-あき").me.number, 3);
});

test("参加と名前変更の決まり", () => {
  const state = setup("あき", "はる");
  assert.throws(() => playerActions.join(state, { name: "べつ" }, "id-あき"), /参加済み/);
  assert.throws(() => playerActions.join(state, { name: "あき" }, "x"), /同じ名前/);
  for (const name of ["", "  ", null, 1, {}, "あ".repeat(NAME_MAX + 1)]) {
    assert.throws(() => playerActions.join(state, { name }, "x"), { name: "Error" });
    assert.throws(() => hostActions.rename(state, { playerId: "id-あき", name }));
  }
  assert.throws(() => hostActions.rename(state, { playerId: "id-あき", name: "はる" }), /同じ名前/);
  hostActions.rename(state, { playerId: "id-あき", name: "ふゆ" });
  assert.equal(state.players[0].name, "ふゆ");
  const full = setup(...Array.from({ length: MAX_PLAYERS }, (_, i) => `n${i}`));
  assert.throws(() => playerActions.join(full, { name: "最後" }, "x"), /いっぱい/);
});

test("場面に合わない操作と、おかしな入力は断る", () => {
  const state = setup("あき");
  hostActions.setTopic(state, { topic: "お題" });
  for (const topic of ["", " ", undefined, 3, "あ".repeat(TOPIC_MAX + 1)]) assert.throws(() => hostActions.setTopic(state, { topic }));
  assert.equal(state.roundId, 1);
  assert.throws(() => playerActions.open(state, {}, "id-あき"), { code: "bad_phase" });
  assert.throws(() => playerActions.answer(state, { roundId: 0, text: "a" }, "id-あき"), { code: "bad_phase" });
  assert.throws(() => playerActions.answer(state, { roundId: 1, text: "a" }, "未登録"), /参加登録/);
  for (const text of ["", null, [], "a".repeat(ANSWER_MAX + 1)]) assert.throws(() => answer(state, "あき", text));
  assert.deepEqual(statuses(state), ["thinking"]);
  answer(state, "あき", "a");
  assert.throws(() => answer(state, "あき", "b"), { code: "bad_phase" });
  assert.throws(() => hostActions.setCorrect(state, { playerId: "id-あき" }), { code: "bad_phase" });
  for (const type of ["resetPlayer", "setCorrect", "rename", "kick"]) {
    assert.throws(() => hostActions[type](state, { playerId: "いない", name: "x" }), /見つかりません/);
  }
});

test("保存した状態から続きを遊べる。形がおかしければ復元しない", () => {
  const state = setup("あき", "はる");
  hostActions.setTopic(state, { topic: "お題" });
  answer(state, "あき", "朝日");
  const saved = JSON.parse(JSON.stringify(state));
  const restored = restoreState(structuredClone(saved));
  assert.deepEqual(restored, state);
  assert.equal(views.player(restored, "id-あき").me.answer, "朝日");
  hostActions.openAll(restored);
  assert.equal(views.projector(restored).players[0].answer, "朝日");
  const broken = [null, {}, { ...saved, roundId: "1" }, { ...saved, players: [{ id: "a" }] }, { ...saved, players: [{ ...saved.players[0], status: "x" }] }];
  for (const value of broken) assert.throws(() => restoreState(value));
});

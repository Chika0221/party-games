import assert from "node:assert/strict";
import { test } from "node:test";
import { game } from "../server/game.mjs";
import { ANSWER_MAX, MAX_PLAYERS } from "../shared/constants.mjs";

const { createState, hostActions, playerActions, views } = game;

function setup(...names) {
  const state = createState();
  for (const name of names) playerActions.join(state, { name }, `id-${name}`);
  return state;
}

test("参加から発表、次のお題まで進む", () => {
  const state = setup("あき", "はる");
  hostActions.start(state, { topic: " 好きな\n季節 " });
  assert.equal(state.round.topic, "好きな 季節");
  playerActions.answer(state, { roundId: 1, text: "秋" }, "id-あき");
  playerActions.answer(state, { roundId: 1, text: "夏" }, "id-あき");
  hostActions.reveal(state);
  assert.deepEqual(views.projector(state).round.answers, [{ playerId: "id-あき", name: "あき", text: "夏" }]);
  hostActions.start(state, { topic: "次" });
  assert.equal(state.round.id, 2);
  assert.equal(views.player(state, "id-あき").me.answer, null);
});

test("発表するまで、回答は本人にしか届かない", () => {
  const state = setup("あき", "はる");
  hostActions.start(state, { topic: "お題" });
  playerActions.answer(state, { roundId: 1, text: "ひみつの答え" }, "id-あき");
  const others = [views.host(state, new Set()), views.projector(state), views.player(state, "id-はる"), views.player(state, "未登録")];
  for (const view of others) assert.ok(!JSON.stringify(view).includes("ひみつの答え"));
  assert.equal(views.player(state, "id-あき").me.answer, "ひみつの答え");
  assert.equal(views.projector(state).round.answeredCount, 1);
});

test("参加の決まり", () => {
  const state = setup("あき");
  assert.throws(() => playerActions.join(state, { name: "べつ" }, "id-あき"), /参加済み/);
  assert.throws(() => playerActions.join(state, { name: "あき" }, "x"), /同じ名前/);
  for (const name of ["", "  ", null, 1, "あ".repeat(13)]) assert.throws(() => playerActions.join(state, { name }, "x"));
  const full = setup(...Array.from({ length: MAX_PLAYERS }, (_, i) => `n${i}`));
  assert.throws(() => playerActions.join(full, { name: "最後" }, "x"), /いっぱい/);
});

test("場面に合わない操作と、前の回への回答は断る", () => {
  assert.throws(() => hostActions.start(createState(), { topic: "お題" }), /参加していません/);
  const state = setup("あき");
  assert.throws(() => hostActions.reveal(state), { code: "bad_phase" });
  hostActions.start(state, { topic: "お題" });
  assert.throws(() => hostActions.start(state, { topic: "お題" }), { code: "bad_phase" });
  assert.throws(() => hostActions.reveal(state), /回答していません/);
  assert.throws(() => playerActions.answer(state, { roundId: 0, text: "a" }, "id-あき"), { code: "bad_phase" });
  assert.throws(() => playerActions.answer(state, { roundId: 1, text: "a" }, "未登録"), /参加登録/);
  assert.throws(() => playerActions.answer(state, { roundId: 1, text: "a".repeat(ANSWER_MAX + 1) }, "id-あき"), /文字まで/);
});

test("外した参加者の回答は残らず、司会者には接続の有無が見える", () => {
  const state = setup("あき", "はる");
  hostActions.start(state, { topic: "お題" });
  playerActions.answer(state, { roundId: 1, text: "a" }, "id-あき");
  assert.deepEqual(views.host(state, new Set(["id-はる"])).players.map((p) => [p.online, p.answered]), [[false, true], [true, false]]);
  hostActions.remove(state, { playerId: "id-あき" });
  assert.equal(views.projector(state).round.answeredCount, 0);
  assert.throws(() => hostActions.remove(state, { playerId: "id-あき" }), /見つかりません/);
});

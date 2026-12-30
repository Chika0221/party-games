import assert from "node:assert/strict";
import { test } from "node:test";
import { game } from "../server/game.mjs";
import { QUESTIONS } from "../server/questions.mjs";
import { ANSWER_MS, CATEGORIES, HURRY_MS, MAX_PLAYERS, NEEDLE_MS, POLL_MS, TOPIC_MAX, UNIT_MAX } from "../shared/constants.mjs";

const { createState, hostActions, playerActions, timers, onConnectionChange, views } = game;
const CUSTOM = { text: "ひみつの数は？", unit: "個", answer: 4321, measure: "diff" };

/** 参加者と時計を持つ部屋。 */
function setup(...names) {
  const state = createState();
  const room = {
    state,
    time: 1000,
    connected: new Set(),
    get info() { return { now: () => room.time, connected: room.connected, projectors: new Set() }; },
    host: (type, payload = {}) => hostActions[type](state, payload, room.info),
    player: (name, type, payload = {}) => playerActions[type](state, { roundId: state.round?.id, ...payload }, `id-${name}`, room.info),
    join(name) { room.connected.add(`id-${name}`); room.player(name, "join", { name }); },
    leave(name) { room.connected.delete(`id-${name}`); onConnectionChange(state, { role: "player", id: `id-${name}`, connected: false }, room.info); },
    /** 締め切りの時刻まで進める。 */
    expire() { room.time = timers.deadline.at(state); timers.deadline.run(state, room.info); },
    view: (name) => views.player(state, `id-${name}`, room.info),
    projector: () => views.projector(state, "x", room.info),
    hostView: () => views.host(state, room.connected, room.info),
  };
  names.forEach(room.join);
  return room;
}

test("始めから総合結果、もう一度遊ぶまで。最終問題は2倍", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("set_total", { total: 5 });
  room.host("set_categories", { categories: ["body"] });
  for (let i = 1; i <= 5; i++) {
    room.host("next", { custom: CUSTOM });
    assert.equal(room.state.round.isFinal, i === 5);
    room.player("あき", "guess", { value: 4321 });
    room.player("はる", "guess", { value: 4000 });
    room.expire();
    assert.equal(room.state.phase, "spread");
    room.host("reveal");
    assert.equal(room.projector().round.answer.value, 4321);
    assert.equal(room.projector().round.answer.needleMs, NEEDLE_MS);
    room.host("ranking");
    assert.equal(room.state.phase, i === 5 ? "final" : "ranking");
  }
  assert.deepEqual(room.projector().ranking.map((r) => [r.name, r.score, r.rank]), [["あき", 48, 1], ["はる", 18, 2], ["なつ", 0, 3]]);
  room.host("restart");
  assert.equal(room.state.phase, "lobby");
  assert.equal(room.state.players.length, 3);
  assert.equal(room.view("あき").me.score, 0);
});

test("正解は、発表まで司会者のほかには届かない", () => {
  const room = setup("あき", "はる");
  room.host("next", { custom: CUSTOM });
  const outside = () => [room.projector(), room.view("あき"), room.view("知らない人")].map((v) => JSON.stringify(v));
  assert.equal(room.hostView().secret, 4321);
  for (const text of outside()) assert.ok(!text.includes("4321"));
  room.player("はる", "guess", { value: 77 });
  assert.equal(room.projector().round.doneCount, 1);
  for (const text of outside()) assert.ok(!text.includes("77"), "締め切るまで、ほかの人の答えは届かない");
  assert.ok(!JSON.stringify(room.hostView()).includes("77"), "司会者にも届かない");
  assert.equal(room.view("はる").me.guess, 77);
  room.host("close");
  for (const text of outside()) assert.ok(!text.includes("4321"));
  assert.deepEqual(room.projector().guesses, [{ id: "id-はる", name: "はる", value: 77, place: null, points: null }]);
  room.host("reveal");
  for (const text of outside()) assert.ok(text.includes("4321"));
});

test("内蔵の問題の一覧と正解は、司会者にだけ届く", () => {
  const room = setup("あき", "はる", "なつ");
  assert.equal(room.hostView().list.length, QUESTIONS.length);
  assert.ok(!("list" in room.projector()) && !("list" in room.view("あき")));
  room.host("next", { questionId: "n-kitadake" });
  assert.equal(room.hostView().list, null);
  assert.ok(!JSON.stringify([room.projector(), room.view("あき")]).includes("3193"));
});

test("ここだけの問題は集計が正解になり、だれが何と答えたかはどこにも出ない", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("next", { questionId: "h-breakfast" });
  assert.equal(room.state.phase, "poll");
  assert.match(room.view("あき").round.question.text, /食べた？$/);
  const everyone = () => [room.hostView(), room.projector(), room.view("ふゆ")].map((v) => JSON.stringify(v)).join();
  const before = everyone();
  room.player("あき", "poll", { yes: true });
  const withYes = everyone();
  room.player("あき", "poll", { yes: false });
  assert.notEqual(before, withYes);
  assert.equal(everyone(), withYes, "はい と いいえ で、ほかの人に届く内容が変わらない");
  assert.equal(room.view("あき").me.yes, false);
  room.player("はる", "poll", { yes: true });
  room.player("なつ", "poll", { yes: true });
  assert.equal(timers.deadline.at(room.state), room.time + HURRY_MS);
  room.expire();
  assert.equal(room.state.phase, "answering");
  assert.equal(room.state.round.poll, null, "集計が済んだら捨てる");
  assert.equal(room.state.round.question.answer, 67);
  assert.ok(!JSON.stringify([room.projector(), room.view("あき")]).includes("67"));
  assert.equal(timers.deadline.at(room.state), room.time + ANSWER_MS);
  assert.throws(() => room.player("あき", "guess", { value: 101 }), /0〜100/);
  room.player("あき", "guess", { value: 67 });
  room.host("close");
  room.host("reveal");
  assert.equal(room.view("あき").me.result.points, 8);
});

test("答えた人が3人未満なら無効にして、同じ番号の問題をやり直す", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("next", { questionId: "h-pet" });
  room.player("あき", "poll", { yes: true });
  room.player("はる", "poll", { yes: true });
  assert.equal(timers.deadline.at(room.state), room.time + POLL_MS);
  room.expire();
  assert.equal(room.state.phase, "void");
  assert.equal(room.projector().voidReason, "few");
  assert.equal(timers.deadline.at(room.state), null);
  assert.throws(() => room.host("finish"), /1問も/);
  room.host("next");
  assert.equal(room.state.round.number, 1);
  assert.throws(() => setup("あき", "はる").host("next", { questionId: "h-pet" }), /3人以上/);
});

test("全員が答えたら残り3秒。切断した人は待たない", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("next", { custom: CUSTOM });
  assert.equal(room.view("あき").round.remainingMs, ANSWER_MS);
  room.player("あき", "guess", { value: 1 });
  room.player("はる", "guess", { value: 2 });
  assert.equal(room.view("あき").round.remainingMs, ANSWER_MS);
  room.leave("なつ");
  assert.equal(room.view("あき").round.remainingMs, HURRY_MS);
  room.time += 1000;
  room.player("あき", "guess", { value: 3 });
  assert.equal(room.view("あき").round.remainingMs, HURRY_MS - 1000, "変えても、のびない");
  room.expire();
  assert.throws(() => room.player("あき", "guess", { value: 4 }), { code: "bad_phase" });
});

test("途中参加、延長、飛ばす、だれも答えない、早く終わる", () => {
  const room = setup("あき", "はる");
  room.host("next", { custom: CUSTOM });
  room.join("ふゆ");
  room.player("ふゆ", "guess", { value: 5 });
  room.host("extend");
  assert.equal(room.view("ふゆ").round.remainingMs, ANSWER_MS + 15_000);
  room.host("skip");
  assert.equal(room.state.voidReason, "skipped");
  room.host("next", { custom: CUSTOM });
  assert.equal(room.state.round.number, 1);
  room.expire();
  room.host("reveal");
  assert.deepEqual(room.state.players.map((p) => p.score), [0, 0, 0]);
  room.host("ranking");
  room.host("finish");
  assert.equal(room.state.phase, "final");
});

test("外した人の答えは残らず、残りが全員答えていれば締め切りが早まる", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("next", { custom: CUSTOM });
  room.player("あき", "guess", { value: 1 });
  room.player("はる", "guess", { value: 2 });
  room.host("remove", { playerId: "id-なつ" });
  assert.equal(room.view("あき").round.remainingMs, HURRY_MS);
  room.host("close");
  room.host("remove", { playerId: "id-はる" });
  assert.equal(room.projector().guesses.length, 1);
  room.host("reveal");
  room.host("remove", { playerId: "id-あき" });
  assert.deepEqual(room.projector().guesses, []);
  room.host("ranking");
  assert.throws(() => room.host("next"), /参加者がいません/);
});

test("おまかせは繰り返さず、分野を均等に選び、使い切ったら知らせる", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("set_total", { total: 10 });
  room.host("set_categories", { categories: ["nature", "food", "body"] });
  const seen = [];
  const skipAll = () => {
    room.host("next");
    seen.push(room.state.round.question);
    room.host("skip");
  };
  for (let i = 0; i < 9; i++) skipAll();
  for (const id of ["nature", "food", "body"]) assert.equal(seen.filter((q) => q.category === id).length, 3);
  while (seen.length < QUESTIONS.length) skipAll();
  assert.equal(new Set(seen.map((q) => q.id)).size, QUESTIONS.length);
  assert.throws(() => room.host("next"), /使い切りました/);
  assert.throws(() => room.host("next", { questionId: seen[0].id }), /もう出した/);
  room.host("next", { custom: CUSTOM });
});

test("おかしな入力と、場面に合わない操作を断る", () => {
  assert.throws(() => setup("あき").host("next"), /2人以上/);
  const room = setup("あき", "はる");
  assert.throws(() => room.host("reveal"), { code: "bad_phase" });
  for (const total of [0, 31, 2.5, "5", undefined]) assert.throws(() => room.host("set_total", { total }), /問題の数は1〜30問/);
  assert.throws(() => room.host("set_categories", { categories: ["x"] }), /分野/);
  assert.throws(() => room.host("next", { questionId: "x" }), /見つかりません/);
  for (const bad of [{ text: " " }, { answer: "5" }, { answer: NaN }, { answer: 1.23456 }, { measure: "x" }, { measure: "ratio", answer: 0 }, { unit: "あ".repeat(9) }]) {
    assert.throws(() => room.host("next", { custom: { ...CUSTOM, ...bad } }), { code: "bad_request" });
  }
  assert.equal(room.state.phase, "lobby");
  room.host("next", { custom: { ...CUSTOM, unit: "" } });
  assert.throws(() => room.host("next"), { code: "bad_phase" });
  for (const value of ["5", null, NaN, Infinity, 1.5, 1e13]) assert.throws(() => room.player("あき", "guess", { value }));
  assert.throws(() => room.player("あき", "guess", { value: 5, roundId: 0 }), { code: "bad_phase" });
  assert.throws(() => room.player("だれか", "guess", { value: 5 }), /参加登録/);
  assert.throws(() => room.player("あき", "poll", { yes: true }), { code: "bad_phase" });
  room.player("あき", "guess", { value: -5 });
  room.host("skip");
  room.host("next", { custom: { ...CUSTOM, measure: "ratio" } });
  for (const value of [0, -3]) assert.throws(() => room.player("あき", "guess", { value }), /0より大きい/);
  room.host("skip");
  room.host("next", { questionId: "n-kegon" });
  assert.throws(() => room.player("あき", "guess", { value: -1 }), /0以上/);
  assert.throws(() => room.player("あき", "join", { name: "べつ" }), /参加済み/);
  assert.throws(() => room.player("x", "join", { name: "あき" }), /同じ名前/);
  const full = setup(...Array.from({ length: MAX_PLAYERS }, (_, i) => `n${i}`));
  assert.throws(() => full.player("x", "join", { name: "x" }), /いっぱい/);
});

test("内蔵の問題の形", () => {
  assert.ok(QUESTIONS.length >= 60);
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length);
  for (const { id } of CATEGORIES) assert.ok(QUESTIONS.filter((q) => q.category === id).length >= 10, id);
  for (const q of QUESTIONS) {
    assert.ok([...q.text].length <= TOPIC_MAX, q.id);
    assert.ok(q.unit && [...q.unit].length <= UNIT_MAX, q.id);
    if (q.pollText) continue;
    assert.ok(Number.isFinite(q.answer) && q.note && q.source, q.id);
    if (q.measure === "ratio") assert.ok(q.answer > 0, q.id);
    assert.equal(q.negative, q.answer < 0, q.id);
  }
});

test("問題の数は途中でも変えられ、終わった問題より少なくはできない", () => {
  const room = setup("あき", "はる");
  room.host("next", { custom: CUSTOM });
  assert.throws(() => room.host("set_total", { total: 4 }), { code: "bad_phase" });
  room.host("close");
  room.host("reveal");
  room.host("ranking");
  assert.throws(() => room.host("set_total", { total: 1 }), /問題の数は2〜30問/);
  room.host("set_total", { total: 2 });
  room.host("next", { custom: CUSTOM });
  assert.equal(room.state.round.isFinal, true);
});

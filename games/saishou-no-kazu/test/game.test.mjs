import assert from "node:assert/strict";
import { test } from "node:test";
import { game, limitFor, pickTwist } from "../server/game.mjs";
import { FIRST_INTRO_MS, HURRY_MS, MAX_PLAYERS, PICK_MS, RESUME_MS, TWO_MAX_PLAYERS } from "../shared/constants.mjs";

const { createState, hostActions, playerActions, views, timers, onConnectionChange, restoreState } = game;

/** 時計と接続をテストから動かせる部屋。 */
function setup(...names) {
  const state = createState();
  const context = { time: 1000, now: () => context.time, connected: new Set(), projectors: new Set(), notify() {} };
  const room = {
    state,
    context,
    host: (type, payload = {}) => hostActions[type](state, payload, context),
    join(name) {
      context.connected.add(`d-${name}`);
      playerActions.join(state, { name }, `d-${name}`);
    },
    pick: (name, ...numbers) => playerActions.pick(state, { roundId: state.round.id, numbers }, `d-${name}`, context),
    /** 次の予定の時刻まで進める。 */
    tick() {
      context.time = timers.step.at(state, context);
      timers.step.run(state, context);
    },
    until(phase) {
      for (let i = 0; state.phase !== phase; i++) {
        assert.ok(i < 100, `${phase} に進まない`);
        room.tick();
      }
    },
    /** 選ぶ場面を1回ぶん進める。picks は 名前 → 数の一覧。 */
    play(picks) {
      room.until("pick");
      for (const [name, numbers] of Object.entries(picks)) room.pick(name, ...numbers);
      room.until("result");
      return state.round.outcome;
    },
    next: () => room.host("next", { roundId: state.round.id }),
    /** 次の回の決まりを指定する。 */
    force(twist, banned = null) {
      Object.assign(state.round, { twist, banned });
    },
    see: (name) => views.player(state, `d-${name}`, context),
    seeHost: () => views.host(state, context.connected, context),
    seeProjector: () => views.projector(state, "c", context),
    score: (name) => state.players.find((p) => p.name === name).score,
  };
  for (const name of names) room.join(name);
  return room;
}

const ABCD = ["あき", "はる", "なつ", "ふゆ"];

test("かぶらない数のうち、いちばん小さい数が3点、2番目が1点", () => {
  const room = setup(...ABCD, "そら");
  room.host("start");
  assert.equal(room.state.phase, "intro");
  assert.equal(room.seeProjector().leftMs, FIRST_INTRO_MS);
  const outcome = room.play({ あき: [1], はる: [1], なつ: [2], ふゆ: [4], そら: [3] });
  assert.deepEqual([outcome.winner.name, outcome.winner.number, outcome.winner.points], ["なつ", 2, 3]);
  assert.deepEqual([outcome.second.name, outcome.second.points], ["そら", 1]);
  assert.deepEqual(ABCD.map(room.score), [0, 0, 3, 0]);
  assert.deepEqual(room.seeProjector().standings.map((s) => [s.name, s.rank]).slice(0, 3), [["なつ", 1], ["そら", 2], ["あき", 3]]);
});

test("大きい数から順に自動でめくり、司会者は早送りできる", () => {
  const room = setup(...ABCD);
  room.host("start");
  room.until("pick");
  room.pick("あき", 5);
  room.pick("はる", 3);
  room.until("reveal");
  const id = room.state.round.id;
  const openNumbers = () => room.seeProjector().cards.filter((c) => c.open).map((c) => c.number);
  assert.deepEqual(openNumbers(), []);
  room.tick();
  assert.deepEqual(openNumbers(), [5]);
  assert.equal(room.seeProjector().round.leader.name, "あき");
  room.host("skip", { roundId: id, phase: "reveal", opened: 1 });
  assert.deepEqual(openNumbers(), [4, 5]);
  // 自動で進むのと重なった早送りは、二重に進めない。
  room.host("skip", { roundId: id, phase: "reveal", opened: 1 });
  assert.deepEqual(openNumbers(), [4, 5]);
  room.host("openAll", { roundId: id });
  assert.deepEqual(openNumbers(), [1, 2, 3, 4, 5]);
  assert.equal(room.state.phase, "reveal");
  assert.equal(room.seeProjector().round.leader.name, "はる");
  room.tick();
  assert.equal(room.state.phase, "result");
});

test("めくるまで、選んだ数は本人にしか届かない", () => {
  const room = setup(...ABCD);
  room.host("start");
  room.until("pick");
  /** 数だけを変えた2つの部屋で、ほかの人に届く内容が同じなら、漏れていない。 */
  const snapshot = (numbers, steps) => {
    const other = setup(...ABCD);
    other.host("start");
    other.until("pick");
    ABCD.forEach((name, i) => other.pick(name, numbers[i]));
    for (let i = 0; i < steps; i++) other.tick();
    return JSON.stringify([other.seeHost(), other.seeProjector(), other.see("ふゆ"), other.see("未登録")]);
  };
  // 選んでいる間と、めくる前。
  assert.equal(snapshot([1, 2, 3, 5], 0), snapshot([2, 2, 1, 5], 0));
  assert.equal(snapshot([1, 2, 3, 5], 1), snapshot([2, 2, 1, 5], 1));
  // 5をめくったあとも、4から下の違いは分からない。
  assert.equal(snapshot([1, 2, 3, 5], 2), snapshot([2, 2, 1, 5], 2));
  assert.notEqual(snapshot([1, 2, 3, 5], 6), snapshot([2, 2, 1, 5], 6));

  room.pick("あき", 4);
  assert.deepEqual(room.see("あき").me.cards.map((c) => [c.number, c.state]), [[4, "hidden"]]);
  assert.equal(room.seeHost().players[0].picked, true);
  assert.equal(room.seeProjector().round.pickedCount, 1);
  assert.equal(room.seeProjector().cards, null);
});

test("自分の札がめくられたときに、かぶったかどうかと順番が届く", () => {
  const room = setup(...ABCD);
  room.host("start");
  room.until("pick");
  room.pick("あき", 5);
  room.pick("はる", 3);
  room.pick("なつ", 3);
  room.pick("ふゆ", 1);
  room.until("reveal");
  assert.equal(room.see("あき").me.cards[0].state, "hidden");
  room.tick();
  assert.deepEqual([room.see("あき").me.cards[0].state, room.see("あき").me.place], ["alone", 1]);
  assert.equal(room.see("はる").me.cards[0].state, "hidden");
  room.tick();
  room.tick();
  assert.deepEqual(room.see("はる").me.cards[0], { number: 3, state: "clash", withNames: ["なつ"], withCount: 1 });
  room.until("result");
  assert.deepEqual([room.see("あき").me.place, room.see("あき").me.gained], [2, 1]);
  assert.deepEqual([room.see("ふゆ").me.place, room.see("ふゆ").me.gained], [1, 3]);
  assert.equal(room.see("はる").me.gained, 0);
});

test("勝者がいない回は3点を持ち越し、次の勝者に足す", () => {
  const room = setup(...ABCD);
  room.host("start");
  const outcome = room.play({ あき: [1], はる: [1], なつ: [2], ふゆ: [2] });
  assert.equal(outcome.winner, null);
  assert.equal(room.seeProjector().round.outcome.carry, 3);
  room.next();
  assert.deepEqual([room.seeProjector().round.prize, room.seeProjector().round.carried], [6, 3]);
  room.force("normal");
  room.play({ あき: [1], はる: [2], なつ: [2] });
  assert.equal(room.score("あき"), 6);
  assert.equal(room.state.carry, 0);
  assert.equal(room.seeProjector().round.prize, 6);
});

test("選んだ人が1人以下の回は無効で、持ち越しは変わらない", () => {
  const room = setup(...ABCD);
  room.host("start");
  room.state.carry = 3;
  const outcome = room.play({ あき: [1] });
  assert.deepEqual([outcome.void, outcome.winner, outcome.carry, room.score("あき")], [true, null, 3, 0]);
  room.next();
  assert.equal(room.play({}).void, true);
});

test("逆さま: いちばん大きい数が勝ち、小さい数からめくる", () => {
  const room = setup(...ABCD);
  room.host("start");
  room.force("reverse");
  room.until("pick");
  room.pick("あき", 5);
  room.pick("はる", 5);
  room.pick("なつ", 4);
  room.pick("ふゆ", 1);
  room.until("reveal");
  room.tick();
  assert.deepEqual(room.seeProjector().round.last, { number: 1, count: 1 });
  room.until("result");
  assert.equal(room.state.round.outcome.winner.name, "なつ");
  assert.equal(room.state.round.outcome.second.name, "ふゆ");
});

test("禁止の数: 前の回に勝った数は選べず、めくりもしない", () => {
  const room = setup(...ABCD);
  room.host("start");
  room.force("ban", 1);
  room.until("pick");
  assert.throws(() => room.pick("あき", 1), /使えません/);
  room.pick("あき", 2);
  assert.equal(room.seeProjector().round.openTotal, 4);
});

test("2つ選び: 小さいほうのかぶらない数で勝負し、2番目は別の人になる", () => {
  const room = setup(...ABCD);
  room.host("start");
  room.force("two");
  room.until("pick");
  assert.throws(() => room.pick("あき", 1, 1), /同じ数/);
  assert.throws(() => room.pick("あき", 1, 2, 3), /2つまで/);
  room.pick("あき", 2, 1);
  room.pick("はる", 5, 3);
  room.pick("なつ", 5);
  room.until("result");
  const { winner, second } = room.state.round.outcome;
  assert.deepEqual([winner.name, winner.number, second.name, second.number], ["あき", 1, "はる", 3]);
});

test("最後の回は必ず得点2倍で、持ち越しは2倍にしない", () => {
  const room = setup(...ABCD);
  room.host("set_rounds", { totalRounds: 3 });
  room.host("start");
  room.play({ あき: [1], はる: [2] });
  room.next();
  room.force("normal");
  room.play({ あき: [1], はる: [1] });
  room.next();
  assert.equal(room.state.round.twist, "double");
  room.play({ なつ: [1], ふゆ: [2] });
  assert.deepEqual([room.score("なつ"), room.score("ふゆ")], [9, 2]);
  assert.throws(() => room.next(), /最後の回/);
});

test("決まりの選び方", () => {
  const past = (twist, number = 1) => ({ twist, winner: { number } });
  const pick = (totalRounds, history, count = 10, twists = true) =>
    new Set([0, 0.3, 0.6, 0.99].map((r) => pickTwist({ totalRounds, twists, history }, history.length + 1, count, () => r)));
  assert.deepEqual(pick(5, []), new Set(["normal"]));
  assert.deepEqual(pick(5, [past("normal")]), new Set(["reverse", "ban", "two"]));
  // 使った決まりは後回しになり、5回のうちに3つとも出る。
  assert.deepEqual(pick(5, [past("normal"), past("two"), past("reverse")]), new Set(["ban"]));
  assert.deepEqual(pick(5, [past("normal"), past("two"), past("reverse"), past("ban")]), new Set(["double"]));
  // 前の回に勝者がいなければ「禁止の数」は、人数が多すぎれば「2つ選び」は出ない。
  assert.ok(!pick(5, [{ twist: "normal", winner: null }]).has("ban"));
  assert.ok(!pick(5, [past("normal")], TWO_MAX_PLAYERS + 1).has("two"));
  assert.deepEqual(pick(5, [past("normal"), past("normal")], 10, false), new Set(["normal"]));
  assert.deepEqual(pick(5, Array(4).fill(past("normal")), 10, false), new Set(["normal"]));
  assert.ok(pick(7, [past("normal")]).has("normal"));
});

test("選べる数の上限は人数で決まる", () => {
  assert.deepEqual([3, 10, 20, 40, 60].map((n) => limitFor(n, "normal")), [5, 5, 10, 20, 20]);
  assert.deepEqual([3, 10, 40].map((n) => limitFor(n, "two")), [5, 10, 20]);
});

test("全員が選ぶと残り3秒。切れた人は待たない", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("start");
  room.until("pick");
  room.pick("あき", 1);
  room.pick("はる", 2);
  assert.equal(room.seeHost().leftMs, PICK_MS);
  room.context.connected.delete("d-なつ");
  onConnectionChange(room.state, { connected: false }, room.context);
  assert.equal(room.seeHost().leftMs, HURRY_MS);
  // 縮んだあとも変えられ、時間は延びない。切れた人の数は生きている。
  room.context.time += 1000;
  room.pick("あき", 3);
  assert.equal(room.seeHost().leftMs, HURRY_MS - 1000);
  room.context.connected.delete("d-はる");
  room.until("result");
  assert.equal(room.state.round.outcome.winner.name, "はる");
});

test("参加の決まりと途中参加", () => {
  const room = setup("あき", "はる");
  assert.throws(() => room.host("start"), /3人から/);
  assert.throws(() => playerActions.join(room.state, { name: "べつ" }, "d-あき"), /参加済み/);
  assert.throws(() => playerActions.join(room.state, { name: "あき" }, "x"), /同じ名前/);
  for (const name of ["", "  ", null, 1, "あ".repeat(13)]) assert.throws(() => playerActions.join(room.state, { name }, "x"));
  room.join("なつ");
  room.host("start");
  room.until("pick");
  room.join("ふゆ");
  room.pick("ふゆ", 1);
  assert.equal(room.seeProjector().round.pickedCount, 1);
  const full = setup(...Array.from({ length: MAX_PLAYERS }, (_, i) => `n${i}`));
  assert.throws(() => full.join("最後"), /いっぱい/);
});

test("場面に合わない操作と、おかしな値を断る", () => {
  const room = setup(...ABCD);
  assert.throws(() => room.host("skip", {}), { code: "bad_phase" });
  for (const totalRounds of [0, 31, 2.5, "3", undefined]) assert.throws(() => room.host("set_rounds", { totalRounds }), /回数は1〜30回/);
  assert.throws(() => room.host("configure", { twists: 1 }), /選べない/);
  room.host("start");
  assert.throws(() => room.host("start"), { code: "bad_phase" });
  assert.throws(() => room.pick("あき", 1), { code: "bad_phase" });
  room.until("pick");
  for (const numbers of [[], [0], [6], [1.5], ["1"], [1, 2], [null]]) assert.throws(() => room.pick("あき", ...numbers));
  assert.throws(() => playerActions.pick(room.state, { roundId: 0, numbers: [1] }, "d-あき", room.context), { code: "bad_phase" });
  assert.throws(() => playerActions.pick(room.state, { roundId: 1 }, "d-あき", room.context), /つまで/);
  assert.throws(() => room.pick("だれか", 1), /参加登録/);
  assert.throws(() => room.host("next", { roundId: 1 }), { code: "bad_phase" });
  assert.throws(() => room.host("remove", { playerId: "なし" }), /見つかりません/);
});

test("途中で外しても、開票も次の回も止まらない", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("start");
  room.until("pick");
  room.pick("あき", 1);
  room.pick("はる", 2);
  room.host("remove", { playerId: "p3" });
  assert.equal(room.seeHost().leftMs, HURRY_MS);
  room.until("reveal");
  room.host("remove", { playerId: "p1" });
  room.until("result");
  assert.equal(room.state.round.outcome.winner.name, "あき");
  assert.equal(room.see("あき").me, null);
  assert.equal(room.score("はる"), 1);
  room.next();
  room.host("remove", { playerId: "p2" });
  assert.equal(room.play({}).void, true);
  room.host("finish");
  assert.deepEqual(room.seeProjector().standings, []);
});

test("総合結果の振り返りと、もう一度遊ぶ", () => {
  const room = setup(...ABCD);
  room.host("set_rounds", { totalRounds: 3 });
  room.host("configure", { twists: false });
  room.host("start");
  room.play({ あき: [1], はる: [2], なつ: [2], ふゆ: [2] });
  room.next();
  room.play({ あき: [1], はる: [2], なつ: [3], ふゆ: [3] });
  room.next();
  room.play({ あき: [4], はる: [1], なつ: [2], ふゆ: [2] });
  assert.equal(room.seeProjector().highlights, null);
  room.host("finish");
  assert.deepEqual(room.seeProjector().highlights.map((h) => h.value), ["2", "3人", "1人"]);
  assert.equal(room.seeProjector().highlights[2].text, "あき");
  room.host("replay");
  assert.equal(room.state.phase, "lobby");
  assert.deepEqual(ABCD.map(room.score), [0, 0, 0, 0]);
  room.host("start");
  assert.equal(room.state.round.number, 1);
});

test("起動し直したら、誰かが戻ってから時間を数え直す", () => {
  const room = setup(...ABCD);
  room.host("start");
  room.until("pick");
  room.pick("あき", 2);
  const state = restoreState(structuredClone(room.state));
  assert.equal(timers.step.at(state), null);
  room.context.time += 60_000;
  onConnectionChange(state, { connected: true }, room.context);
  assert.equal(timers.step.at(state) - room.context.time, RESUME_MS);
  assert.equal(views.player(state, "d-あき", room.context).me.cards[0].number, 2);
  room.until("result");
  assert.equal(restoreState(structuredClone(room.state)).paused, false);
  assert.throws(() => restoreState({ phase: "pick" }));
  assert.throws(() => restoreState({ ...structuredClone(room.state), round: null }));
});

test("回数は途中でも変えられるが、最後の回のあとは変えられない", () => {
  const room = setup(...ABCD);
  room.host("start");
  assert.throws(() => room.host("set_rounds", { totalRounds: 4 }), { code: "bad_phase" });
  room.play({ あき: [1], はる: [2] });
  assert.throws(() => room.host("set_rounds", { totalRounds: 1 }), /回数は2〜30回/);
  room.host("set_rounds", { totalRounds: 2 });
  room.next();
  assert.equal(room.state.round.twist, "double");
  room.play({ あき: [1], はる: [2] });
  assert.throws(() => room.host("set_rounds", { totalRounds: 5 }), /最後の回/);
});

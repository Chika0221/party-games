import assert from "node:assert/strict";
import { test } from "node:test";
import { game } from "../server/game.mjs";
import { WORDS } from "../server/words.mjs";
import {
  FAKE_MAX,
  GRACE_MS,
  MAX_PLAYERS,
  VOTING_MS,
  WORD_MAX,
  WRITING_MS,
  YOMI_MAX,
} from "../shared/constants.mjs";

const { createState, hostActions, playerActions, timers, views, restoreState } = game;
const START = 1_000_000;
const REAL = "ほんものの意味";

/** 部屋1つぶんの道具。名前の頭に id- を付けたものを端末の id にする。 */
function setup(...names) {
  const state = createState();
  const room = {
    state,
    time: START,
    connected: new Set(names.map((name) => `id-${name}`)),
    get info() {
      return { now: () => room.time, connected: room.connected, projectors: new Set(), code: "ABCD" };
    },
    host: (type, payload = {}) =>
      hostActions[type](state, { step: room.view().step, ...payload }, room.info),
    join: (name) => {
      room.connected.add(`id-${name}`);
      playerActions.join(state, { name }, `id-${name}`, room.info);
    },
    write: (name, text) => playerActions.write(state, { roundId: state.round.id, text }, `id-${name}`, room.info),
    vote: (name, optionId) =>
      playerActions.vote(state, { roundId: state.round.id, optionId }, `id-${name}`, room.info),
    view: () => views.projector(state, "p", room.info),
    hostView: () => views.host(state, room.connected, room.info),
    me: (name) => views.player(state, `id-${name}`, room.info).me,
    /** 選択肢の記号を、文から探す。 */
    letter: (text) => state.round.options.find((option) => option.text === text).id,
    begin: () => {
      hostActions.set_word(state, { word: "むもも", yomi: "むもも", meaning: REAL });
      room.host("start");
    },
    revealAll: () => {
      while (state.round.revealed < state.round.options.length) room.host("next");
    },
  };
  for (const name of names) room.join(name);
  return room;
}

/** 言葉を出して、参加者 → 文 の組を書き、投票まで進める。 */
function toVoting(room, texts) {
  room.begin();
  for (const [name, text] of Object.entries(texts)) room.write(name, text);
  room.host("next");
  room.host("next");
}

test("執筆から総合結果、もう一度まで進む", () => {
  const room = setup("あき", "はる", "なつ");
  toVoting(room, { あき: "うそA。", はる: "うそB", なつ: "うそC" });
  assert.equal(room.state.phase, "voting");
  assert.equal(room.view().round.options.length, 4);
  assert.ok(room.view().round.options.every(({ text }) => !text.endsWith("。")));
  room.vote("あき", room.letter(REAL));
  room.vote("はる", room.letter("うそA"));
  room.vote("なつ", room.letter("うそA"));
  room.host("next");
  assert.equal(room.state.phase, "reveal");

  // 票の少ないうそから。いちばん票を集めたうそは最後から2番目、本物が最後。
  const { order } = room.state.round;
  assert.equal(order[2], room.letter("うそA"));
  assert.equal(order[3], room.letter(REAL));
  room.host("next");
  room.host("next");
  room.host("next");
  const shown = room.view().round.options.find(({ id }) => id === order[2]).result;
  assert.deepEqual(shown, { kind: "player", authors: ["あき"], voters: ["はる", "なつ"] });
  assert.equal(room.me("あき").gain, null);
  room.host("next");
  assert.deepEqual(room.me("あき").gain, { hit: 2, fooled: 2, same: 0, total: 4 });
  room.host("next");
  assert.equal(room.state.phase, "scores");
  assert.deepEqual(room.view().ranking.map(({ name, score, rank }) => [name, score, rank]), [["あき", 4, 1], ["はる", 0, 2], ["なつ", 0, 2]]);

  for (const number of [2, 3]) {
    room.begin();
    assert.equal(room.view().round.number, number);
    assert.equal(room.view().round.isFinal, number === 3);
    room.host("next");
    room.host("next");
    room.vote("はる", room.letter(REAL));
    room.host("next");
    room.revealAll();
    room.host("next");
  }
  // 最後の回は2倍。
  assert.equal(room.state.phase, "final");
  assert.deepEqual(room.view().ranking.slice(0, 2).map(({ name, score, gain }) => [name, score, gain]), [["はる", 6, 4], ["あき", 4, 0]]);
  room.host("replay");
  assert.equal(room.state.phase, "lobby");
  assert.ok(room.state.players.every(({ score, picked }) => score === 0 && picked === 0));
});

test("投票の締め切りまで、本物と作者は参加者と大画面に届かない", () => {
  const room = setup("あき", "はる", "なつ");
  room.begin();
  room.write("あき", "ひみつのうそ");
  const outside = () => [room.view(), ...["はる", "なつ", "未登録"].map((name) => views.player(room.state, `id-${name}`, room.info))];
  const leaks = (text) => outside().some((view) => JSON.stringify(view).includes(text));
  assert.ok(!leaks("ひみつのうそ") && !leaks(REAL));
  assert.ok(!JSON.stringify(room.hostView()).includes("ひみつのうそ"));
  assert.equal(room.me("あき").text, "ひみつのうそ");

  room.host("next");
  assert.ok(!leaks("ひみつのうそ") && !leaks(REAL));
  // 司会者にも、作者は届かない。
  assert.deepEqual(room.hostView().groups, [{ id: "g1", text: "ひみつのうそ", count: 1, status: "ok" }]);
  assert.equal(room.hostView().meaning, REAL);

  room.host("next");
  room.vote("はる", room.letter("ひみつのうそ"));
  for (const view of outside()) {
    assert.deepEqual(Object.keys(view.round).sort(), ["doneCount", "id", "isFinal", "latest", "msLeft", "note", "number", "options", "revealed", "word", "yomi"]);
    assert.equal(view.round.latest, null);
    assert.deepEqual(view.round.options.map(({ id }) => id), ["A", "B", "C", "D"]);
    for (const option of view.round.options) {
      assert.deepEqual(Object.keys(option), ["id", "text", "result"]);
      assert.equal(option.result, null);
    }
    assert.equal(view.ranking, null);
  }
  assert.equal(room.me("あき").own, room.letter("ひみつのうそ"));
  assert.equal(room.me("はる").own, null);

  // めくるまでは、めくった分だけが届く。
  room.host("next");
  room.host("next");
  assert.equal(room.view().round.options.filter(({ result }) => result).length, 1);
  assert.equal(room.view().round.note, "");
});

test("本物の位置はかたよらない", () => {
  const counts = { A: 0, B: 0, C: 0, D: 0 };
  for (let i = 0; i < 400; i++) {
    const room = setup("あき", "はる", "なつ");
    toVoting(room, {});
    counts[room.letter(REAL)] += 1;
  }
  assert.ok(Object.values(counts).every((count) => count > 50), JSON.stringify(counts));
});

test("うそは5つまで。選ばれた回数が少ない人を優先し、残りはボツの名作になる", () => {
  const names = Array.from({ length: 10 }, (_, i) => `n${i}`);
  const room = setup(...names);
  room.host("set_rounds", { totalRounds: 5 });
  const texts = Object.fromEntries(names.map((name) => [name, `${name}のうそ`]));
  toVoting(room, texts);
  assert.equal(room.view().round.options.length, 6);
  const first = names.filter((name) => room.me(name).own);
  assert.equal(first.length, 5);
  room.host("next");
  assert.throws(() => room.host("show_best"), /本物をめくったあと/);
  room.revealAll();
  assert.equal(room.hostView().bestCount, 5);
  room.host("show_best");
  assert.deepEqual(room.view().best.map(({ authors }) => authors[0]).sort(), names.filter((name) => !first.includes(name)));
  room.host("next");
  toVoting(room, texts);
  assert.ok(first.every((name) => room.me(name).own === null));
});

test("同じ文は1つにまとめ、作者全員に得点。外したものと本物と同じものは選択肢に出ない", () => {
  const room = setup("あき", "はる", "なつ", "ふゆ", "ゆき");
  room.begin();
  room.write("あき", "空を とぶ魚のこと。");
  room.write("はる", "空をとぶ、魚のこと");
  room.write("なつ", "よくない文");
  room.write("ふゆ", "ほんものの、意味！");
  room.write("ゆき", "だいたい本物");
  room.host("next");
  const { groups } = room.hostView();
  assert.equal(groups.length, 4);
  assert.equal(groups.find(({ text }) => text.startsWith("空")).count, 2);
  // 本物と完全に同じ文は、初めから印が付く。
  assert.equal(groups.find(({ text }) => text.startsWith("ほんもの")).status, "same");
  const mark = (text, status) => room.host("mark", { groupId: groups.find((group) => group.text === text).id, status });
  mark("よくない文", "out");
  mark("だいたい本物", "same");
  assert.throws(() => room.host("mark", { groupId: "g1", status: "変" }));
  room.host("next");
  const texts = room.view().round.options.map(({ text }) => text);
  assert.equal(texts.length, 4);
  assert.ok(!texts.includes("よくない文") && !texts.includes("だいたい本物"));
  // 印が付いたことは、締め切りまで本人にも分からない。
  assert.deepEqual({ ...room.me("ふゆ"), name: "", text: "" }, { ...room.me("なつ"), name: "", text: "" });

  const together = room.me("あき").own;
  assert.equal(room.me("はる").own, together);
  assert.throws(() => room.vote("はる", together), /自分のうそ/);
  room.vote("なつ", together);
  room.host("next");
  room.revealAll();
  assert.equal(room.hostView().bestCount, 0);
  assert.deepEqual(["あき", "はる", "なつ", "ふゆ", "ゆき"].map((name) => room.me(name).gain.total), [1, 1, 0, 3, 3]);
});

test("だました点は1回に5点まで", () => {
  const names = Array.from({ length: 9 }, (_, i) => `n${i}`);
  const room = setup("うそつき", ...names);
  toVoting(room, { うそつき: "大うそ" });
  for (const name of names) room.vote(name, room.letter("大うそ"));
  room.host("next");
  room.revealAll();
  assert.equal(room.me("うそつき").gain.fooled, 5);
});

test("うそが集まらなくても、編集部のうそで4つになる", () => {
  for (const count of [0, 1, 2]) {
    const room = setup("あき", "はる", "なつ");
    room.host("start");
    const word = WORDS.find(({ word }) => word === room.state.round.word.word);
    for (const name of ["あき", "はる"].slice(0, count)) room.write(name, `${name}のうそ`);
    room.host("next");
    room.host("next");
    const editor = room.state.round.options.filter(({ kind }) => kind === "editor");
    assert.equal(room.state.round.options.length, 4);
    assert.equal(editor.length, 3 - count);
    assert.ok(editor.every(({ text }) => word.fakes.includes(text)));
  }
});

test("時間で締め切り、全員が済むと早まる", () => {
  const room = setup("あき", "はる", "なつ");
  const { at, run } = timers.deadline;
  assert.equal(at(room.state), null);
  room.begin();
  assert.equal(at(room.state), START + WRITING_MS);
  assert.equal(room.view().round.msLeft, WRITING_MS);
  room.write("あき", "a");
  room.write("はる", "b");
  assert.equal(at(room.state), START + WRITING_MS);
  // 切断中の人は待たない。
  room.connected.delete("id-なつ");
  room.write("はる", "b2");
  assert.equal(at(room.state), START + GRACE_MS);
  run(room.state, room.info);
  assert.equal(room.state.phase, "check");
  assert.equal(at(room.state), null);
  room.host("next");
  assert.equal(at(room.state), START + VOTING_MS);
  room.time = START + VOTING_MS;
  run(room.state, room.info);
  assert.equal(room.state.phase, "reveal");
  assert.equal(at(room.state), null);
});

test("途中参加は、執筆と投票ならその場から入れる", () => {
  const room = setup("あき", "はる", "なつ");
  room.begin();
  room.join("ふゆ");
  room.write("ふゆ", "とちゅうのうそ");
  room.host("next");
  room.host("next");
  room.join("ゆき");
  room.vote("ゆき", room.letter(REAL));
  room.host("next");
  room.join("おそ");
  room.revealAll();
  assert.equal(room.me("ゆき").gain.total, 2);
  assert.equal(room.me("おそ").gain, null);
  room.host("next");
  assert.equal(room.me("おそ").score, 0);
});

test("外した参加者のうそと票は残らず、どの場面でも進められる", () => {
  const room = setup("あき", "はる", "なつ");
  room.begin();
  room.write("あき", "a");
  room.write("はる", "b");
  room.host("remove", { playerId: "id-なつ" });
  assert.equal(room.state.round.endsAt, START + GRACE_MS);
  room.host("next");
  room.host("remove", { playerId: "id-あき" });
  assert.deepEqual(room.hostView().groups.map(({ text }) => text), ["b"]);
  room.host("next");
  room.vote("はる", room.letter(REAL));
  room.host("remove", { playerId: "id-はる" });
  assert.equal(room.view().round.doneCount, 0);
  room.host("next");
  room.revealAll();
  assert.deepEqual(room.view().round.options.find(({ text }) => text === "b").result.authors, []);
  room.host("next");
  assert.deepEqual(room.view().ranking, []);
  assert.throws(() => room.host("start"), /参加者がいません/);
  room.join("ふゆ");
  room.host("start");
  assert.equal(room.view().round.number, 2);
  assert.throws(() => room.host("remove", { playerId: "id-なつ" }), /見つかりません/);
});

test("言葉をやめると同じ回をやり直し、途中で終えて総合結果にもできる", () => {
  const room = setup("あき", "はる", "なつ");
  room.begin();
  room.host("skip_word");
  assert.equal(room.state.phase, "lobby");
  toVoting(room, {});
  assert.equal(room.view().round.number, 1);
  assert.throws(() => room.host("skip_word"), { code: "bad_phase" });
  room.host("next");
  room.revealAll();
  room.host("next");
  room.begin();
  room.host("next");
  room.host("skip_word");
  assert.equal(room.state.phase, "scores");
  assert.equal(room.view().ranking.length, 3);
  room.host("finish");
  assert.equal(room.state.phase, "final");
});

test("場面に合わない操作、二度押し、おかしな入力を断る", () => {
  const two = setup("あき", "はる");
  assert.throws(() => two.host("start"), /3人そろうと/);
  const room = setup("あき", "はる", "なつ");
  assert.throws(() => room.host("next"), { code: "bad_phase" });
  for (const totalRounds of [0, 31, 2.5, "3", undefined]) assert.throws(() => room.host("set_rounds", { totalRounds }), /回数は1〜30回/);
  for (const bad of [{ word: "" }, { yomi: null }, { meaning: "。" }, { word: "あ".repeat(WORD_MAX + 1) }]) {
    assert.throws(() => room.host("set_word", { word: "a", yomi: "a", meaning: "a", ...bad }));
  }
  room.begin();
  const { step } = room.view();
  room.host("next");
  assert.throws(() => room.host("next", { step }), { code: "bad_phase" });
  assert.throws(() => room.write("あき", "a"), { code: "bad_phase" });
  assert.throws(() => room.host("start"), { code: "bad_phase" });
  room.host("next");
  assert.throws(() => room.vote("あき", "Z"), /選択肢/);
  assert.throws(() => room.vote("未登録", "A"), /参加登録/);
  assert.throws(() => playerActions.vote(room.state, { roundId: 0, optionId: "A" }, "id-あき", room.info), { code: "bad_phase" });
  assert.throws(() => room.host("finish"), { code: "bad_phase" });

  room.host("next");
  room.revealAll();
  room.host("next");
  room.begin();
  for (const text of ["", " ", "。。。", null, 1, "あ".repeat(FAKE_MAX + 1)]) assert.throws(() => room.write("あき", text));
  assert.throws(() => room.write("未登録", "a"), /参加登録/);
});

test("参加の決まり", () => {
  const room = setup("あき");
  assert.throws(() => room.join("あき"), /参加済み/);
  assert.throws(() => playerActions.join(room.state, { name: "あき" }, "x"), /同じ名前/);
  for (const name of ["", "  ", null, 1, "あ".repeat(13)]) assert.throws(() => playerActions.join(room.state, { name }, "x"));
  const full = setup(...Array.from({ length: MAX_PLAYERS }, (_, i) => `n${i}`));
  assert.throws(() => full.join("最後"), /いっぱい/);
});

test("起動し直しても、締め切りまで少し時間が残る", () => {
  const room = setup("あき", "はる", "なつ");
  room.begin();
  const restored = restoreState(room.state);
  assert.ok(restored.round.endsAt > Date.now());
  assert.throws(() => restoreState({ phase: "変" }));
  assert.throws(() => restoreState({ ...room.state, round: null }));
});

test("内蔵の言葉は40語以上で、長さと数がそろっている", () => {
  assert.ok(WORDS.length >= 40);
  assert.equal(new Set(WORDS.map(({ word }) => word)).size, WORDS.length);
  for (const { word, yomi, meaning, fakes, note } of WORDS) {
    assert.ok([...word].length <= WORD_MAX && [...yomi].length <= YOMI_MAX, word);
    assert.equal(new Set([meaning, ...fakes]).size, 4, word);
    for (const text of [meaning, ...fakes]) assert.ok([...text].length <= FAKE_MAX && !text.endsWith("。"), text);
    assert.equal(typeof note, "string");
  }
  // 同じ部屋では、一回りするまで同じ言葉を出さない。
  const room = setup("あき", "はる", "なつ");
  const seen = new Set();
  for (let i = 0; i < WORDS.length; i++) {
    room.host("start");
    seen.add(room.state.round.word.id);
    room.host("skip_word");
  }
  assert.equal(seen.size, WORDS.length);
});

test("回数は途中でも変えられ、終わった回より少なくはできない", () => {
  const room = setup("あき", "はる", "なつ");
  toVoting(room, { あき: "うそ" });
  room.host("next");
  assert.throws(() => room.host("set_rounds", { totalRounds: 4 }), { code: "bad_phase" });
  room.revealAll();
  room.host("next");
  assert.equal(room.state.phase, "scores");
  assert.equal(room.hostView().completed, 1);
  assert.throws(() => room.host("set_rounds", { totalRounds: 1 }), /回数は2〜30回/);
  room.host("set_rounds", { totalRounds: 2 });
  room.begin();
  assert.equal(room.state.round.isFinal, true);
});

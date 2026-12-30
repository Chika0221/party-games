import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRooms, serializeRooms } from "party-kit/server";
import { game, isCaught, rank } from "../server/game.mjs";
import {
  GENRE_MAX, GRACE_MS, GROUPS, GROUP_SIZES, GUESS_MS, LAPS, MAX_PLAYERS, OFFLINE_MS, PAINTS, ROUNDS_DEFAULT, ROUNDS_MAX, TALK_MS, TURN_MS, VOTE_MS, WORD_MAX, groupSizes,
} from "../shared/constants.mjs";
import { STROKE_MAX, STROKE_POINTS_MAX, extendStroke, strokeLength, strokeProblem, thinStroke } from "../shared/stroke.mjs";
import { TOPICS, matchesWord, normalizeWord } from "../shared/topics.mjs";

const { hostActions, playerActions, timers, views } = game;
const LINE = [100, 100, 300, 300, 500, 200];

/** 時計を手で進められる部屋。参加者は全員つながっている。 */
function setup(count, options = {}) {
  const state = game.createState();
  const clock = { time: 1_000_000 };
  const info = { code: "TEST", now: () => clock.time, connected: new Set(), projectors: new Set(), notify() {} };
  const host = (type, payload = {}) => hostActions[type](state, payload, info);
  const player = (id, type, payload = {}) => playerActions[type](state, { roundId: state.round?.id, ...payload }, id, info);
  const connect = (id, connected) => {
    info.connected[connected ? "add" : "delete"](id);
    game.onConnectionChange(state, { role: "player", id, connected }, info);
  };
  for (let i = 1; i <= count; i++) {
    connect(`id${i}`, true);
    player(`id${i}`, "join", { name: `名前${i}` });
  }
  host("configure", options);
  return {
    state, clock, info, host, player, connect,
    view: {
      host: () => views.host(state, info.connected, info),
      projector: () => views.projector(state, "c1", info),
      player: (id) => views.player(state, id, info),
    },
    /** いま待っている締め切りまで進める。 */
    expire(name = "phase") {
      clock.time = timers[name].at(state);
      timers[name].run(state, info);
    },
    /** その組の、いまの番の人が描く。 */
    draw: (group, points = LINE) => player(group.queue[0], "stroke", { turn: group.turnNo, points }),
    score: (id) => state.players.find((p) => p.id === id).score,
  };
}

const paintersOf = (group) => group.members.map((m) => m.id).filter((id) => id !== group.forger);

function drawAll(room) {
  for (const group of room.state.round.groups) while (group.turn) room.draw(group);
}

/** 投票の場面まで進める。 */
function toVote(room, payload) {
  room.host("start", payload);
  room.host("draw");
  drawAll(room);
  room.host("endTalk");
  return room.state.round.groups;
}

/** 組の全員が targetId に入れる。本人は、ほかの人に入れる。 */
function voteAll(room, group, targetId) {
  const other = group.members.find((m) => m.id !== targetId).id;
  for (const { id } of group.members) room.player(id, "vote", { targetId: id === targetId ? other : targetId });
}

function toResult(room) {
  room.host("reveal");
  room.host("showAll");
}

test("組分けは4〜7人で、人数の差は1人まで", () => {
  for (let count = 4; count <= MAX_PLAYERS; count++) {
    for (const target of GROUP_SIZES) {
      const sizes = groupSizes(count, target);
      assert.equal(sizes.reduce((a, b) => a + b, 0), count);
      assert.ok(Math.min(...sizes) >= 4 && Math.max(...sizes) <= PAINTS.length, `${count}人 ${target}`);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
      assert.ok(sizes.length <= GROUPS.length);
      if (count <= 7) assert.equal(sizes.length, 1);
    }
  }
  assert.deepEqual(groupSizes(3, 6), []);
  assert.equal(groupSizes(40, 6).length, 7);
});

test("お題は100語以上で、重ならず、漢字にはよみがある", () => {
  assert.ok(TOPICS.length >= 100, `${TOPICS.length}語`);
  assert.equal(new Set(TOPICS.map((t) => normalizeWord(t.word.text))).size, TOPICS.length);
  for (const { genre, word } of TOPICS) {
    assert.ok([...genre].length <= GENRE_MAX && [...word.text].length <= WORD_MAX, word.text);
    if (word.yomi !== null) assert.match(word.yomi, /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u, word.text);
    assert.ok(!/\p{Script=Han}/u.test(word.text) || word.yomi, word.text);
    assert.ok(!genre.includes(word.text), word.text);
  }
});

test("答え合わせは、書き方の違いを区別しない", () => {
  const word = { text: "ソフトクリーム", aliases: ["ソフト"] };
  for (const text of ["ソフトクリーム", "そふとくりーむ", "ｿﾌﾄｸﾘｰﾑ", " ソフト クリーム ", "ソフト", "ソフトクリ−ム！"]) assert.ok(matchesWord(text, word), text);
  for (const text of ["アイス", "", "！？", "ソフトクリ"]) assert.ok(!matchesWord(text, word), text);
});

test("最多票が1人だけで、それがニセ画家なら見つかる", () => {
  assert.equal(isCaught(["f", "f", "a"], "f"), true);
  assert.equal(isCaught(["a", "a", "f"], "f"), false);
  assert.equal(isCaught(["f", "a"], "f"), false);
  assert.equal(isCaught([], "f"), false);
});

test("線は、長さの上限で止まり、60点以下に間引かれる", () => {
  let line = [];
  for (let i = 0; i < 2000; i++) line = extendStroke(line, 500 + 400 * Math.cos(i / 9), 500 + 400 * Math.sin(i / 7));
  assert.ok(strokeLength(line) <= STROKE_MAX * 1.03 && strokeLength(line) > STROKE_MAX * 0.97);
  assert.equal(extendStroke(line, 0, 0), line, "上限の後はのびない");
  const sent = thinStroke(line);
  assert.ok(sent.length / 2 <= STROKE_POINTS_MAX && sent.length > 20);
  assert.equal(strokeProblem(sent), null);
  assert.deepEqual(sent.slice(0, 2), line.slice(0, 2));
  assert.deepEqual(extendStroke([10, 10], -500, 5000), [10, 10, 0, 999], "キャンバスの外には出ない");
  assert.ok(JSON.stringify(sent).length < 1000);
});

test("おかしな線を断り、番は進まない", () => {
  const room = setup(4);
  room.host("start");
  room.host("draw");
  const [group] = room.state.round.groups;
  const zigzag = Array.from({ length: 30 }, (_, i) => [i % 2 ? 900 : 100, i * 10]).flat();
  const dots = Array.from({ length: 61 }, (_, i) => [i * 10, 100]).flat();
  const bad = [
    null, "abc", {}, [], [1, 2], [1, 2, 3], [100, 100, 110, 110], zigzag, dots, [0, 0, 1000, 5], [-1, 0, 500, 5],
    [0.5, 0, 500, 5], [0, null, 500, 5], ["0", 0, 500, 5], [NaN, 0, 500, 5],
  ];
  for (const points of bad) assert.throws(() => room.draw(group, points), { name: "Error" }, JSON.stringify(points));
  assert.equal(group.strokes.length, 0);
  assert.equal(group.turnNo, 1);
});

test("1人1筆ずつ2周し、全組が終わると話し合いへ進む", () => {
  const room = setup(12);
  room.host("start");
  assert.throws(() => room.draw(room.state.round.groups[0]), { code: "bad_phase" });
  room.host("draw");
  const [first, second] = room.state.round.groups;
  const order = first.members.map((m) => m.id);
  const drawn = [];
  while (first.turn) {
    const card = room.view.player(order[0]).group;
    assert.equal(card.turn.playerId, first.queue[0]);
    assert.equal(card.turn.lap, drawn.length < order.length ? 1 : 2);
    drawn.push(first.queue[0]);
    room.draw(first);
  }
  assert.deepEqual(drawn, [...order, ...order]);
  assert.equal(drawn.length, order.length * LAPS);
  assert.equal(room.state.phase, "draw", "ほかの組を待つ");
  assert.equal(room.view.projector().groups[0].turn, null);
  while (second.turn) room.draw(second);
  assert.equal(room.state.phase, "talk");
  assert.equal(room.view.projector().clock.leftMs, TALK_MS);
});

test("ニセ画家は組に1人で、1番目には描かない。切断中の人は選ばない", () => {
  const room = setup(6);
  room.connect("id1", false);
  for (let i = 0; i < 60; i++) {
    room.host("start");
    const [group] = room.state.round.groups;
    assert.notEqual(group.members[0].id, group.forger);
    assert.notEqual(group.forger, "id1");
    assert.deepEqual(group.members.map((m) => m.no), [1, 2, 3, 4, 5, 6]);
    room.host("cancel");
  }
});

test("自分の番だけ描け、前の番の線は混ざらない", () => {
  const room = setup(4);
  room.host("start");
  room.host("draw");
  const [group] = room.state.round.groups;
  const [a, b] = group.queue;
  assert.throws(() => room.player(b, "stroke", { turn: 1, points: LINE }), /番ではありません/);
  assert.throws(() => room.player(a, "stroke", { turn: 1, points: LINE, roundId: 9 }), { code: "bad_phase" });
  assert.throws(() => room.player("未登録", "stroke", { turn: 1, points: LINE }), /参加登録/);
  room.player(a, "stroke", { turn: 1, points: LINE });
  assert.throws(() => room.player(a, "stroke", { turn: 1, points: LINE }), { code: "bad_phase" }, "二度押し");
  assert.equal(group.strokes.length, 1);
});

test("時間切れは飛ばし、締め切り直後に届いた線は受け付ける", () => {
  const room = setup(8, { groupSize: 5 });
  room.host("start");
  room.host("draw");
  const [first, second] = room.state.round.groups;
  assert.equal(room.view.projector().groups[0].turn.clock.leftMs, TURN_MS);
  room.clock.time += TURN_MS + GRACE_MS - 1;
  assert.equal(room.view.projector().groups[0].turn.clock.leftMs, 0);
  room.draw(first);
  room.expire("turns");
  assert.equal(first.turnNo, 2);
  assert.equal(second.turnNo, 2, "描かなかった組も次へ進む");
  assert.equal(second.strokes.length, 0);
  assert.equal(room.view.host().groups[1].turnsDone, 1);
  for (let i = 0; i < 40 && room.state.phase === "draw"; i++) room.expire("turns");
  assert.equal(room.state.phase, "talk", "だれも描かなくても終わる");
  assert.equal(timers.turns.at(room.state), null);
});

test("切断中の人は短く待ち、戻れば元の時間で描ける", () => {
  const room = setup(4);
  room.host("start");
  room.host("draw");
  const [group] = room.state.round.groups;
  const start = room.clock.time;
  const [a, b] = group.queue;
  room.connect(a, false);
  assert.equal(timers.turns.at(room.state), start + OFFLINE_MS + GRACE_MS);
  room.clock.time += 2000;
  room.connect(a, true);
  assert.equal(timers.turns.at(room.state), start + TURN_MS + GRACE_MS);
  room.connect(b, false);
  assert.equal(timers.turns.at(room.state), start + TURN_MS + GRACE_MS, "番でない人の切断では変わらない");
  room.draw(group);
  assert.equal(room.view.projector().groups[0].turn.clock.leftMs, OFFLINE_MS);
});

test("司会者は、止まった番を飛ばすことも、途中で話し合いへ進めることもできる", () => {
  const room = setup(12);
  room.host("start");
  room.host("draw");
  room.host("skip", { group: 1, turn: 1 });
  assert.throws(() => room.host("skip", { group: 1, turn: 1 }), /次の人/);
  assert.throws(() => room.host("skip", { group: 9, turn: 1 }), /組が見つかりません/);
  assert.equal(room.state.round.groups[1].turnNo, 2);
  room.host("talk");
  assert.equal(room.state.phase, "talk");
  assert.ok(room.state.round.groups.every((g) => g.turn === null));
  assert.equal(timers.turns.at(room.state), null);
});

test("見つかって逆転できなければ、本物に2点、当てた人に1点", () => {
  const room = setup(4);
  const [group] = toVote(room);
  voteAll(room, group, group.forger);
  room.host("closeVote");
  assert.equal(room.state.phase, "guess");
  room.player(group.forger, "guess", { text: "ぜんぜんちがう" });
  assert.equal(room.state.phase, "judge", "全員が答えたら判定へ進む");
  toResult(room);
  assert.equal(group.result.outcome, "caught");
  assert.equal(room.score(group.forger), 0);
  for (const id of paintersOf(group)) assert.equal(room.score(id), 3);
});

test("逆転したら、ニセ画家に2点、本物は当てた1点だけ", () => {
  const room = setup(4);
  const [group] = toVote(room);
  voteAll(room, group, group.forger);
  room.host("closeVote");
  room.player(group.forger, "guess", { text: room.state.round.topic.word.text });
  toResult(room);
  assert.equal(group.result.outcome, "reversed");
  assert.equal(room.score(group.forger), 2);
  for (const id of paintersOf(group)) assert.equal(room.score(id), 1);
});

test("同票と0票は逃げ切りで、ニセ画家に3点", () => {
  const room = setup(8, { groupSize: 5 });
  const [first, second] = toVote(room);
  const [a, b] = paintersOf(first);
  room.player(a, "vote", { targetId: first.forger });
  room.player(first.forger, "vote", { targetId: b });
  room.host("closeVote");
  assert.equal(room.state.phase, "judge", "見つかった組がなければ、逆転は飛ばす");
  toResult(room);
  for (const group of [first, second]) {
    assert.equal(group.result.outcome, "escaped");
    assert.equal(room.score(group.forger), 3);
  }
  assert.equal(room.score(a), 1, "負けても、当てた1点は入る");
  assert.equal(room.score(b), 0);
});

test("外れと判定された答えを、司会者が正解に直せる", () => {
  const room = setup(4);
  const [group] = toVote(room);
  voteAll(room, group, group.forger);
  room.host("closeVote");
  room.player(group.forger, "guess", { text: "おしい答え" });
  assert.deepEqual(room.view.host().judgements.map((j) => [j.text, j.correct]), [["おしい答え", false]]);
  room.host("judge", { playerId: group.forger, correct: true });
  assert.throws(() => room.host("judge", { playerId: "いない", correct: true }), /見つかりません/);
  toResult(room);
  assert.equal(group.result.outcome, "reversed");
});

test("時間で投票、逆転、判定へ進み、話し合いはのばせる", () => {
  const room = setup(4);
  room.host("start");
  assert.equal(timers.phase.at(room.state), null, "お題の確認は司会者が進める");
  room.host("draw");
  drawAll(room);
  room.host("extend");
  room.clock.time += 1000;
  assert.deepEqual(room.view.player("id1").clock, { leftMs: 89_000, totalMs: 90_000 });
  for (let i = 0; i < 7; i++) room.host("extend");
  assert.throws(() => room.host("extend"), /のばせません/);
  room.expire();
  assert.equal(room.state.phase, "vote");
  assert.equal(room.view.projector().clock.leftMs, VOTE_MS);
  const [group] = room.state.round.groups;
  voteAll(room, group, group.forger);
  room.expire();
  assert.equal(room.state.phase, "guess");
  assert.equal(room.view.projector().clock.leftMs, GUESS_MS);
  room.expire();
  assert.equal(room.state.phase, "judge");
  assert.equal(timers.phase.at(room.state), null);
});

test("お題・ニセ画家・投票の中身・絵は、見てよい人にだけ届く", () => {
  const room = setup(12);
  const check = (label) => {
    const { round, phase } = room.state;
    const host = JSON.stringify(room.view.host());
    assert.ok(host.includes("ひみつのお題"), "司会者にはお題が見える");
    assert.ok(!/"(forger|role|votedFor|targetId)":(?!null)/.test(host), `${label}: 司会者に正体を送らない`);
    for (const view of [room.view.projector(), room.view.player("未登録")]) {
      const text = JSON.stringify(view);
      assert.ok(!text.includes("ひみつ"), `${label}: お題`);
      assert.ok(!/"(forger|role|votedFor|targetId|points)":(?!null)/.test(text), `${label}: 正体・投票・絵`);
      if (phase === "judge") assert.ok(!text.includes("べつの答え"));
    }
    for (const { id } of room.state.players) {
      const view = room.view.player(id);
      const text = JSON.stringify(view);
      const index = round.groups.findIndex((g) => g.members.some((m) => m.id === id));
      const group = round.groups[index];
      if (group.forger === id) {
        assert.equal(view.me.role, "forger");
        assert.equal(view.me.word, null);
        assert.ok(!text.includes("ひみつ"), `${label}: ニセ画家にお題を送らない`);
      } else {
        assert.equal(view.me.role, "painter");
        assert.equal(view.me.word.text, "ひみつのお題");
        assert.ok(!text.includes("forger"), `${label}: 本物に、ニセ画家の手がかりを送らない`);
        assert.ok(!text.includes("べつの答え"));
      }
      assert.equal(view.round.word, null);
      assert.equal(view.group.index, index);
      assert.equal(view.group.result, null);
      // どちらの役でも、届く項目は同じ。
      assert.deepEqual(Object.keys(view.me), Object.keys(room.view.player("id1").me));
      if (phase !== "guess") assert.equal(view.me.canGuess, false);
      for (const { id: other } of round.groups[1 - index].members) assert.ok(!text.includes(`"${other}"`), "ほかの組のようすは届かない");
    }
  };
  room.host("start", { custom: { genre: "ためし", word: "ひみつのお題" } });
  check("brief");
  room.host("draw");
  const [first, second] = room.state.round.groups;
  room.draw(first);
  check("draw");
  assert.equal(room.view.player(first.members[3].id).group.strokes.length, 1, "同じ組には、決定した線が見える");
  assert.equal(room.view.player(second.members[3].id).group.strokes.length, 0);
  assert.equal(room.view.host().groups[0].strokes.length, 1);
  drawAll(room);
  check("talk");
  room.host("endTalk");
  voteAll(room, first, first.forger);
  voteAll(room, second, paintersOf(second)[0]);
  check("vote");
  assert.equal(room.view.player(paintersOf(first)[0]).me.vote, first.forger);
  room.host("closeVote");
  check("guess");
  const able = room.state.players.filter((p) => room.view.player(p.id).me.canGuess).map((p) => p.id);
  assert.deepEqual(able, [first.forger], "見つかった組のニセ画家だけに知らせる");
  room.player(first.forger, "guess", { text: "べつの答え" });
  check("judge");
});

test("除幕は1組ずつ。得点と手元の結果は、全部見せてから届く", () => {
  const room = setup(12);
  const groups = toVote(room);
  for (const group of groups) voteAll(room, group, group.forger);
  room.host("closeVote");
  room.host("closeGuess");
  room.host("reveal");
  const show = room.view.projector();
  assert.equal(show.groups.length, 1, "まだ見せていない組は送らない");
  assert.equal(show.groups[0].index, 0);
  assert.equal(show.groups[0].strokes.length, 12);
  assert.equal(show.groups[0].result.forger.name, groups[0].members.find((m) => m.id === groups[0].forger).name);
  assert.ok(show.round.word);
  const watcher = room.view.player("id1");
  assert.equal(watcher.group.result, null);
  assert.equal(watcher.me.score, 0);
  room.host("next", { from: 0 });
  assert.throws(() => room.host("next", { from: 0 }), { code: "bad_phase" });
  assert.equal(room.view.projector().groups[0].index, 1);
  room.host("next", { from: 1 });
  assert.equal(room.state.phase, "result");
  assert.equal(room.view.projector().groups.length, 2);
  assert.equal(room.view.player("id1").group.result.members.length, 6);
  assert.ok(room.score(paintersOf(groups[0])[0]) === 3);
});

test("司会者は、絵をまるごと隠すことも、1筆だけ消すこともできる", () => {
  const room = setup(12);
  const [first] = toVote(room);
  room.host("erase", { group: 0, index: 2, erased: true });
  room.host("hide", { group: 1, hidden: true });
  const mine = room.view.player(first.members[0].id).group.strokes;
  assert.equal(mine.length, 11);
  assert.ok(!mine.some((s) => s.index === 2 || "erased" in s));
  assert.equal(room.view.host().groups[0].strokes[2].erased, true);
  room.host("closeVote");
  room.host("reveal");
  assert.equal(room.view.projector().groups[0].strokes.length, 11);
  room.host("next", { from: 0 });
  assert.equal(room.view.projector().groups[0].hidden, true);
  assert.equal(room.view.projector().groups[0].strokes, null);
  room.host("showAll");
  assert.deepEqual(room.view.projector().groups.map((g) => g.strokes?.length ?? null), [11, null]);
  room.host("hide", { group: 1, hidden: false });
  room.host("erase", { group: 0, index: 2, erased: false });
  assert.deepEqual(room.view.projector().groups.map((g) => g.strokes.length), [12, 12]);
  for (const payload of [{ group: 5, hidden: true }, { group: "0", hidden: true }, { group: 0, hidden: 1 }]) {
    assert.throws(() => room.host("hide", payload), { name: "Error" });
  }
  assert.throws(() => room.host("erase", { group: 0, index: 99, erased: true }), /線が見つかりません/);
});

test("投票は同じ組の自分以外に、締め切りまで変えられる", () => {
  const room = setup(8);
  const [first, second] = toVote(room);
  const [a, b, c] = first.members.map((m) => m.id);
  assert.throws(() => room.player(a, "vote", { targetId: a }), /自分/);
  assert.throws(() => room.player(a, "vote", { targetId: second.members[0].id }), /同じ組/);
  assert.throws(() => room.player(a, "vote", { targetId: b, roundId: 99 }), { code: "bad_phase" });
  room.player(a, "vote", { targetId: b });
  room.player(a, "vote", { targetId: c });
  assert.equal(room.view.player(a).me.vote, c);
  assert.equal(room.view.host().round.voted, 1);
  room.host("closeVote");
  assert.throws(() => room.player(a, "vote", { targetId: b }), { code: "bad_phase" });
});

test("逆転に答えられるのは、見つかったニセ画家だけで1回だけ", () => {
  const room = setup(8);
  const [first, second] = toVote(room);
  for (const group of [first, second]) voteAll(room, group, group.forger);
  room.host("closeVote");
  assert.throws(() => room.player(paintersOf(first)[0], "guess", { text: "あ" }), { code: "forbidden" });
  assert.throws(() => room.player(first.forger, "guess", { text: "あ".repeat(21) }), /文字まで/);
  room.player(first.forger, "guess", { text: "はずれ" });
  assert.equal(room.state.phase, "guess", "もう1組を待つ");
  assert.throws(() => room.player(first.forger, "guess", { text: "もう1回" }), /1回だけ/);
  room.player(second.forger, "guess", { text: "はずれ" });
  assert.equal(room.state.phase, "judge");
});

test("途中参加は次の回から。組はなるべく変えず、描く順は毎回変える", () => {
  const room = setup(12);
  toVote(room);
  room.player("late", "join", { name: "あとから" });
  assert.equal(room.view.player("late").group, null);
  assert.equal(room.view.player("late").me.role, null);
  assert.equal(room.view.player("late").me.word, null);
  assert.throws(() => room.player("late", "vote"), /次の回/);
  const before = room.state.seats.map((seat) => [...seat]);
  room.host("closeVote");
  toResult(room);
  room.host("start");
  assert.equal(room.state.round.number, 2);
  assert.ok(room.view.player("late").group);
  for (const [i, seat] of before.entries()) assert.deepEqual(room.state.seats[i].slice(0, 6), seat);
});

test("3人以下になった組と、ニセ画家が抜けた組は引き分けにして、止まらない", () => {
  const room = setup(12);
  room.host("start");
  room.host("draw");
  const [first, second] = room.state.round.groups;
  room.draw(first);
  room.host("remove", { playerId: first.forger });
  assert.equal(room.view.projector().groups[0].drawn, true);
  assert.equal(room.view.projector().groups[0].turn, null);
  assert.equal(room.view.host().round.total, 6);
  while (second.turn) room.draw(second);
  assert.equal(room.state.phase, "talk", "引き分けの組は待たない");
  room.host("remove", { playerId: paintersOf(second)[0] });
  room.host("remove", { playerId: paintersOf(second)[0] });
  assert.equal(room.state.phase, "talk", "4人残っていれば続く");
  room.host("remove", { playerId: paintersOf(second)[0] });
  assert.equal(room.state.phase, "judge", "全部の組が引き分けなら先へ進む");
  toResult(room);
  assert.deepEqual(room.state.round.groups.map((g) => g.result.outcome), ["draw", "draw"]);
  assert.ok(room.state.players.every((p) => p.score === 0));
});

test("番の人を外すと、次の人の番になる", () => {
  const room = setup(7, { groupSize: 7 });
  room.host("start");
  room.host("draw");
  const [group] = room.state.round.groups;
  const [a, b, c] = group.queue;
  assert.notEqual(a, group.forger);
  room.draw(group);
  const target = b === group.forger ? c : b;
  if (target === c) room.draw(group);
  const { turnNo } = group;
  room.clock.time += 5000;
  room.host("remove", { playerId: target });
  assert.equal(group.turnNo, turnNo + 1);
  assert.notEqual(group.queue[0], target);
  assert.equal(room.view.projector().groups[0].turn.clock.leftMs, TURN_MS);
  drawAll(room);
  assert.equal(room.state.phase, "talk");
  assert.ok(room.view.player(a).group.strokes.length >= 12, "外した人の線は残る");
});

test("外した人への票は消え、入れた人は入れ直せる", () => {
  const room = setup(6);
  const [group] = toVote(room);
  const [target, voter] = paintersOf(group);
  room.player(voter, "vote", { targetId: target });
  room.host("remove", { playerId: target });
  assert.equal(room.view.player(voter).me.vote, null);
  room.player(voter, "vote", { targetId: group.forger });
  assert.equal(room.view.host().round.voted, 1);
});

test("お題は出尽くすまで繰り返さない", () => {
  const room = setup(4);
  const words = new Set();
  for (let i = 0; i < TOPICS.length; i++) {
    room.host("start");
    words.add(room.state.round.topic.word.text);
    room.host("cancel");
  }
  assert.equal(words.size, TOPICS.length);
  assert.equal(room.view.host().topicsLeft, 0);
  room.host("start");
  assert.equal(room.view.host().topicsLeft, TOPICS.length - 1);
});

test("自作のお題を確かめる", () => {
  const room = setup(4);
  const bad = [null, "ねこ", {}, { genre: "動物" }, { genre: "", word: "ねこ" }, { genre: "動物", word: "！" }, { genre: "動物", word: "あ".repeat(WORD_MAX + 1) }, { genre: "ネコのなかま", word: "ねこ" }];
  for (const custom of bad) {
    assert.throws(() => room.host("start", { custom }), { name: "Error" }, JSON.stringify(custom));
    assert.equal(room.state.phase, "lobby");
  }
  room.host("start", { custom: { genre: "動物", word: "ねこ" } });
  assert.equal(room.view.projector().round.custom, true);
  assert.equal(room.view.projector().round.genre, "動物");
});

test("合計の順位を出し、同じ参加者でもう一度遊べる", () => {
  const room = setup(4);
  toVote(room);
  room.host("closeVote");
  toResult(room);
  room.host("finish");
  assert.deepEqual(room.view.projector().standings.map((s) => s.rank), [1, 2, 2, 2]);
  room.host("restart");
  assert.equal(room.state.phase, "lobby");
  assert.ok(room.state.players.length === 4 && room.state.players.every((p) => p.score === 0));
  room.host("start");
  assert.equal(room.state.round.number, 1);
  assert.deepEqual(rank([{ id: "a", name: "a", score: 1 }, { id: "b", name: "b", score: 5 }]).map((p) => p.id), ["b", "a"]);
});

test("回数を選べ、最後の回が終わると合計だけに進める", () => {
  const room = setup(4);
  const play = () => {
    toVote(room);
    room.host("closeVote");
    toResult(room);
  };
  assert.equal(room.view.projector().totalRounds, ROUNDS_DEFAULT);
  for (const totalRounds of [0, ROUNDS_MAX + 1, 1.5, "3", null, undefined]) assert.throws(() => room.host("set_rounds", { totalRounds }), /回で選んで/);
  room.host("set_rounds", { totalRounds: 2 });
  room.host("start");
  assert.throws(() => room.host("set_rounds", { totalRounds: 3 }), { code: "bad_phase" });
  room.host("cancel");
  play();
  assert.equal(room.view.host().roundsMin, 2);
  assert.throws(() => room.host("set_rounds", { totalRounds: 1 }), /2〜20回/);
  room.host("set_rounds", { totalRounds: 3 });
  play();
  room.host("set_rounds", { totalRounds: 3 });
  play();
  assert.equal(room.view.host().roundsMin, null, "最後の回のあとは変えられない");
  assert.throws(() => room.host("set_rounds", { totalRounds: 5 }), { code: "bad_phase" });
  assert.throws(() => room.host("start"), /最後の回/);
  room.host("finish");
  room.host("restart");
  assert.equal(room.view.host().totalRounds, 3);
  assert.equal(room.view.host().roundsMin, 1);
  play();
  room.host("finish");
  assert.equal(room.state.phase, "final", "途中でも終われる");
});

test("参加と場面と設定の決まり", () => {
  const room = setup(3);
  assert.throws(() => room.host("start"), /4人から/);
  assert.throws(() => room.player("id1", "join", { name: "べつ" }), /参加済み/);
  assert.throws(() => room.player("x", "join", { name: "名前1" }), /同じ名前/);
  for (const name of ["", "  ", null, 1, "あ".repeat(13)]) assert.throws(() => room.player("x", "join", { name }));
  for (const options of [{ groupSize: 3 }, { shuffle: "yes" }]) assert.throws(() => room.host("configure", options), /選べない/);
  for (const type of ["draw", "skip", "talk", "extend", "endTalk", "closeVote", "closeGuess", "reveal", "next", "showAll", "hide", "erase", "cancel", "finish", "restart"]) {
    assert.throws(() => room.host(type), { code: "bad_phase" }, type);
  }
  assert.throws(() => setup(MAX_PLAYERS + 1), /いっぱい/);
});

test("どの場面で保存しても、続きから始められる", () => {
  const room = setup(5);
  const reload = () => {
    const text = serializeRooms([{ code: "ACDE", hostToken: "a".repeat(32), lastActivity: 1, state: room.state }], game);
    assert.deepEqual(parseRooms(text, game)[0].state, room.state, room.state.phase);
  };
  reload();
  room.host("start");
  reload();
  room.host("draw");
  room.draw(room.state.round.groups[0]);
  reload();
  drawAll(room);
  reload();
  room.host("endTalk");
  const [group] = room.state.round.groups;
  voteAll(room, group, group.forger);
  for (const step of ["closeVote", "closeGuess", "reveal", "showAll", "finish", "restart"]) {
    room.host(step);
    reload();
  }
  assert.throws(() => game.restoreState({ phase: "draw" }), /正しくありません/);
  assert.throws(() => game.restoreState({ ...room.state, phase: "vote" }), /正しくありません/);
});

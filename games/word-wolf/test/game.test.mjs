import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRooms, serializeRooms } from "party-kit/server";
import { game, isCaught, rank } from "../server/game.mjs";
import { GROUPS, GUESS_MS, MAX_PLAYERS, PROMPTS, VOTE_MS, WORD_MAX, groupSizes } from "../shared/constants.mjs";
import { TOPICS, matchesWord, normalizeWord } from "../shared/topics.mjs";

const { hostActions, playerActions, timers, views } = game;

/** 時計を手で進められる部屋。 */
function setup(count, options = {}) {
  const state = game.createState();
  const clock = { time: 1_000_000 };
  const info = { code: "TEST", now: () => clock.time, connected: new Set(), projectors: new Set(), notify() {} };
  const host = (type, payload = {}) => hostActions[type](state, payload, info);
  const player = (id, type, payload = {}) => playerActions[type](state, { roundId: state.round?.id, ...payload }, id, info);
  for (let i = 1; i <= count; i++) player(`id${i}`, "join", { name: `名前${i}` });
  host("configure", options);
  return {
    state, clock, info, host, player,
    view: {
      host: () => views.host(state, info.connected, info),
      projector: () => views.projector(state, "c1", info),
      player: (id) => views.player(state, id, info),
    },
    /** 締め切りまで待つ。 */
    expire() {
      clock.time = timers.phase.at(state);
      timers.phase.run(state, info);
    },
    score: (id) => state.players.find((p) => p.id === id).score,
  };
}

const citizensOf = (group) => group.members.map((m) => m.id).filter((id) => !group.wolves.includes(id));

/** 投票の場面まで進める。 */
function toVote(room, payload) {
  room.host("start", payload);
  room.host("talk");
  room.host("endTalk");
  return room.state.round.groups;
}

/** 組の全員が targetId に入れる。本人は、ほかの人に入れる。 */
function voteAll(room, group, targetId) {
  const other = group.members.find((m) => m.id !== targetId).id;
  for (const { id } of group.members) room.player(id, "vote", { targetId: id === targetId ? other : targetId });
}

test("組分けは3人以上で、人数の差は1人まで", () => {
  for (let count = 3; count <= MAX_PLAYERS; count++) {
    for (const target of [4, 5, 6]) {
      const sizes = groupSizes(count, target);
      assert.equal(sizes.reduce((a, b) => a + b, 0), count);
      assert.ok(Math.min(...sizes) >= 3 && Math.max(...sizes) - Math.min(...sizes) <= 1, `${count}人 ${target}`);
      assert.ok(sizes.length <= GROUPS.length);
    }
  }
  assert.deepEqual(groupSizes(2, 5), []);
  assert.deepEqual(groupSizes(8, 0), [8]);
  assert.deepEqual(groupSizes(40, 5), Array(8).fill(5));
});

test("お題は60組以上で、別名が2つの言葉で重ならない", () => {
  assert.ok(TOPICS.length >= 60);
  assert.equal(new Set(TOPICS.map((t) => t.key)).size, TOPICS.length);
  for (const { key, words } of TOPICS) {
    const [a, b] = words.map((w) => [w.text, ...w.aliases].map(normalizeWord));
    assert.ok(!a.some((name) => b.includes(name)), key);
    for (const word of words) {
      assert.ok([...word.text].length <= WORD_MAX, word.text);
      if (word.yomi !== null) assert.match(word.yomi, /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u, word.text);
      assert.ok(!/\p{Script=Han}/u.test(word.text) || word.yomi, word.text);
    }
  }
  assert.ok(PROMPTS.length >= 10);
});

test("答え合わせは、書き方の違いを区別しない", () => {
  const curry = { text: "カレーライス", aliases: ["カレー"] };
  for (const text of ["カレーライス", "かれーらいす", "ｶﾚｰﾗｲｽ", " カレー ライス ", "カレー", "カレ−", "カレーライス！"]) {
    assert.ok(matchesWord(text, curry), text);
  }
  for (const text of ["ハヤシライス", "", "！？", "カレ"]) assert.ok(!matchesWord(text, curry), text);
  assert.ok(matchesWord("ｔｖ", { text: "テレビ", aliases: ["TV"] }));
  assert.ok(matchesWord("うみ", { text: "海", aliases: ["うみ"] }));
});

test("最多票が1人だけウルフか、同票の全員がウルフなら見つかる", () => {
  assert.equal(isCaught(["w", "w", "a"], ["w"]), true);
  assert.equal(isCaught(["a", "a", "w"], ["w"]), false);
  assert.equal(isCaught(["w", "a"], ["w"]), false);
  assert.equal(isCaught(["w", "v"], ["w", "v"]), true);
  assert.equal(isCaught([], ["w"]), false);
});

test("ウルフの数は、6人までは1人、7人からは2人", () => {
  for (const [count, wolves] of [[3, 1], [6, 1], [7, 2], [8, 2]]) {
    const room = setup(count, { groupSize: 0 });
    room.host("start");
    assert.equal(room.state.round.groups.length, 1);
    assert.equal(room.state.round.groups[0].wolves.length, wolves);
  }
});

test("見つかって逆転できなければ、市民に2点、当てた人に1点", () => {
  const room = setup(4);
  const [group] = toVote(room);
  const [wolf] = group.wolves;
  voteAll(room, group, wolf);
  assert.equal(room.view.host().round.voted, 4);
  room.host("closeVote");
  assert.equal(room.state.phase, "guess");
  room.player(wolf, "guess", { text: "ぜんぜんちがう" });
  assert.equal(room.state.phase, "judge", "全員が答えたら判定へ進む");
  room.host("reveal");
  assert.equal(group.result.outcome, "caught");
  assert.equal(room.score(wolf), 0);
  for (const id of citizensOf(group)) assert.equal(room.score(id), 3);
});

test("逆転したら、ウルフに3点、市民は当てた1点だけ", () => {
  const room = setup(4);
  const [group] = toVote(room);
  const [wolf] = group.wolves;
  voteAll(room, group, wolf);
  room.host("closeVote");
  room.player(wolf, "guess", { text: room.state.round.words.citizen.text });
  room.host("reveal");
  assert.equal(group.result.outcome, "reversed");
  assert.equal(room.score(wolf), 3);
  for (const id of citizensOf(group)) assert.equal(room.score(id), 1);
});

test("逃げ切りと0票は、ウルフに3点", () => {
  const room = setup(8, { groupSize: 4 });
  const [first, second] = toVote(room);
  voteAll(room, first, citizensOf(first)[0]);
  room.host("closeVote");
  assert.equal(room.state.phase, "judge", "見つかった組がなければ、逆転は飛ばす");
  room.host("reveal");
  for (const group of [first, second]) {
    assert.equal(group.result.outcome, "escaped");
    assert.equal(room.score(group.wolves[0]), 3);
  }
  assert.equal(citizensOf(second).every((id) => room.score(id) === 0), true);
});

test("外れと判定された答えを、司会者が正解に直せる", () => {
  const room = setup(3);
  const [group] = toVote(room);
  const [wolf] = group.wolves;
  voteAll(room, group, wolf);
  room.host("closeVote");
  room.player(wolf, "guess", { text: "おしい答え" });
  assert.deepEqual(room.view.host().judgements.map((j) => [j.text, j.correct]), [["おしい答え", false]]);
  room.host("judge", { playerId: wolf, correct: true });
  assert.throws(() => room.host("judge", { playerId: "いない", correct: true }), /見つかりません/);
  room.host("reveal");
  assert.equal(group.result.outcome, "reversed");
});

test("時間で投票、逆転、判定へ進み、話し合いはのばせる", () => {
  const room = setup(4, { talkMinutes: 2 });
  assert.equal(timers.phase.at(room.state), null);
  room.host("start");
  assert.equal(timers.phase.at(room.state), null, "言葉の確認は司会者が進める");
  room.host("talk");
  room.host("extend");
  room.clock.time += 1000;
  assert.deepEqual(room.view.player("id1").clock, { leftMs: 179_000, elapsedMs: 1000, totalMs: 180_000 });
  for (let i = 0; i < 7; i++) room.host("extend");
  assert.throws(() => room.host("extend"), /のばせません/);
  room.expire();
  assert.equal(room.state.phase, "vote");
  assert.equal(room.view.projector().clock.leftMs, VOTE_MS);
  const [group] = room.state.round.groups;
  voteAll(room, group, group.wolves[0]);
  room.expire();
  assert.equal(room.state.phase, "guess");
  assert.equal(room.view.projector().clock.leftMs, GUESS_MS);
  room.expire();
  assert.equal(room.state.phase, "judge");
  assert.equal(timers.phase.at(room.state), null);
  room.host("reveal");
  assert.equal(group.result.outcome, "caught", "答えなければ逆転しない");
});

test("言葉・ウルフ・投票の中身は、結果発表まで本人以外に届かない", () => {
  const room = setup(10);
  const custom = ["ひみつのねこ", "ひみつのいぬ"];
  const everyone = () => [room.view.host(), room.view.projector(), room.view.player("未登録")];
  const check = (label, { hostSeesWords = false } = {}) => {
    const { round } = room.state;
    const { citizen, wolf } = round.words;
    for (const [i, view] of everyone().entries()) {
      const text = JSON.stringify(view);
      if (i > 0 || !hostSeesWords) assert.ok(!text.includes("ひみつ"), `${label}: 言葉`);
      assert.ok(!/"(wolf|wolves|votedFor|targetId)":(?!null|\{"text)/.test(text), `${label}: 正体と投票`);
    }
    for (const { id } of room.state.players) {
      const view = room.view.player(id);
      const isWolf = round.groups.some((g) => g.wolves.includes(id));
      assert.equal(view.me.word.text, (isWolf ? wolf : citizen).text);
      assert.ok(!JSON.stringify(view).includes((isWolf ? citizen : wolf).text), `${label}: もう一方の言葉`);
      assert.equal(view.group.result, null);
      if (room.state.phase !== "guess") assert.equal(view.me.canGuess, false);
      // 自分がウルフかどうかが、項目の違いから分からない。
      assert.deepEqual(Object.keys(view.me), Object.keys(room.view.player("id1").me));
    }
  };
  room.host("start", { custom });
  check("words");
  room.host("talk");
  check("talk");
  room.host("endTalk");
  const [first, second] = room.state.round.groups;
  voteAll(room, first, first.wolves[0]);
  voteAll(room, second, citizensOf(second)[0]);
  check("vote");
  const voter = citizensOf(first)[0];
  const watcher = citizensOf(first)[1];
  assert.equal(room.view.player(voter).me.vote, first.wolves[0]);
  assert.equal(room.view.player(watcher).group.voted, 5);
  room.host("closeVote");
  check("guess");
  const able = room.state.players.filter((p) => room.view.player(p.id).me.canGuess).map((p) => p.id);
  assert.deepEqual(able, first.wolves, "見つかった組のウルフだけに知らせる");
  assert.deepEqual(room.view.host().judgements, []);
  room.player(first.wolves[0], "guess", { text: "べつの答え" });
  assert.ok(!JSON.stringify(room.view.projector()).includes("べつの答え"));
  assert.ok(!JSON.stringify(room.view.player(voter)).includes("べつの答え"));
  check("judge", { hostSeesWords: true });
  assert.equal(room.view.host().round.words.citizen.text, room.state.round.words.citizen.text);
  room.host("reveal");
  assert.equal(room.view.projector().groups[0].result.members.filter((m) => m.wolf).length, 1);
  assert.ok(room.view.projector().round.words);
});

test("投票は同じ組の自分以外に、締め切りまで変えられる", () => {
  const room = setup(8, { groupSize: 4 });
  room.host("start");
  assert.throws(() => room.player("id1", "vote", { targetId: "id2" }), { code: "bad_phase" });
  room.host("talk");
  room.host("endTalk");
  const [first, second] = room.state.round.groups;
  const [a, b, c] = first.members.map((m) => m.id);
  assert.throws(() => room.player(a, "vote", { targetId: a }), /自分/);
  assert.throws(() => room.player(a, "vote", { targetId: second.members[0].id }), /同じ組/);
  assert.throws(() => room.player(a, "vote", { targetId: b, roundId: 99 }), { code: "bad_phase" });
  assert.throws(() => room.player("未登録", "vote", { targetId: b }), /参加登録/);
  room.player(a, "vote", { targetId: b });
  room.player(a, "vote", { targetId: c });
  assert.equal(room.view.player(a).me.vote, c);
  assert.equal(room.view.host().round.voted, 1);
  room.host("closeVote");
  assert.throws(() => room.player(a, "vote", { targetId: b }), { code: "bad_phase" });
});

test("逆転に答えられるのは、見つかったウルフだけで1回だけ", () => {
  const room = setup(7, { groupSize: 0 });
  const [group] = toVote(room);
  const [wolf, partner] = group.wolves;
  voteAll(room, group, wolf);
  room.host("closeVote");
  assert.throws(() => room.player(citizensOf(group)[0], "guess", { text: "あ" }), { code: "forbidden" });
  assert.throws(() => room.player(wolf, "guess", { text: "あ".repeat(21) }), /文字まで/);
  room.player(wolf, "guess", { text: "はずれ" });
  assert.equal(room.state.phase, "guess", "もう1人のウルフを待つ");
  assert.throws(() => room.player(wolf, "guess", { text: "もう1回" }), /1回だけ/);
  room.player(partner, "guess", { text: room.state.round.words.citizen.text });
  room.host("reveal");
  assert.equal(room.score(wolf), 3, "どちらかが当てれば、組のウルフ全員の逆転");
  assert.equal(room.score(partner), 3);
});

test("途中参加は次の回から。組はなるべく変えない", () => {
  const room = setup(8, { groupSize: 4 });
  room.host("start");
  room.player("late", "join", { name: "あとから" });
  assert.equal(room.view.player("late").group, null);
  assert.equal(room.view.player("late").me.word, null);
  assert.throws(() => room.player("late", "seen"), /次の回/);
  const before = room.state.seats.map((seat) => [...seat]);
  room.host("talk");
  room.host("endTalk");
  room.host("closeVote");
  room.host("reveal");
  room.host("start");
  assert.equal(room.state.round.number, 2);
  assert.ok(room.view.player("late").group);
  for (const [i, seat] of before.entries()) assert.deepEqual(room.state.seats[i].slice(0, 4), seat);
});

test("組が2人以下かウルフがいなくなったら引き分けにして、止まらない", () => {
  const room = setup(8, { groupSize: 4 });
  const [first, second] = toVote(room);
  room.host("remove", { playerId: first.wolves[0] });
  assert.equal(room.view.projector().groups[0].drawn, true);
  assert.equal(room.view.host().round.total, 4);
  assert.throws(() => room.player(first.members[0].id, "vote", { targetId: first.members[1].id }), /引き分け/);
  voteAll(room, second, second.wolves[0]);
  room.host("closeVote");
  assert.equal(room.state.phase, "guess");
  room.host("remove", { playerId: citizensOf(second)[0] });
  assert.equal(room.state.phase, "guess", "3人残っていれば続く");
  room.host("remove", { playerId: citizensOf(second)[0] });
  assert.equal(room.state.phase, "judge", "全部の組が引き分けなら先へ進む");
  room.host("reveal");
  assert.deepEqual(room.state.round.groups.map((g) => g.result.outcome), ["draw", "draw"]);
  assert.ok(room.state.players.every((p) => p.score === 0));
});

test("外した人への票は消え、入れた人は入れ直せる", () => {
  const room = setup(5);
  const [group] = toVote(room);
  const [target, voter] = citizensOf(group);
  room.player(voter, "vote", { targetId: target });
  room.host("remove", { playerId: target });
  assert.equal(room.view.player(voter).me.vote, null);
  room.player(voter, "vote", { targetId: group.wolves[0] });
  assert.equal(room.view.host().round.voted, 1);
});

test("お題は出尽くすまで繰り返さない", () => {
  const room = setup(3);
  const keys = new Set();
  for (let i = 0; i < TOPICS.length; i++) {
    room.host("start");
    const { citizen, wolf } = room.state.round.words;
    keys.add([citizen.text, wolf.text].sort().join());
    room.host("cancel");
  }
  assert.equal(keys.size, TOPICS.length);
  assert.equal(room.view.host().topicsLeft, 0);
  room.host("start");
  assert.equal(room.view.host().topicsLeft, TOPICS.length - 1);
});

test("自作の言葉を確かめる", () => {
  const room = setup(3);
  for (const custom of [["ねこ"], ["ねこ", ""], ["ねこ", "ネコ"], ["！", "ねこ"], ["ねこ", "あ".repeat(WORD_MAX + 1)], "ねこ", null]) {
    assert.throws(() => room.host("start", { custom }), { name: "Error" });
    assert.equal(room.state.phase, "lobby");
  }
  room.host("start", { custom: ["ねこ", "いぬ"] });
  assert.equal(room.view.projector().round.custom, true);
});

test("切断中の人は、なるべくウルフにしない", () => {
  const room = setup(4);
  room.info.connected.add("id3");
  for (let i = 0; i < 10; i++) {
    room.host("start");
    assert.deepEqual(room.state.round.groups[0].wolves, ["id3"]);
    room.host("cancel");
  }
});

test("合計の順位を出し、同じ参加者でもう一度遊べる", () => {
  const room = setup(4);
  toVote(room);
  room.host("closeVote");
  room.host("reveal");
  room.host("finish");
  assert.deepEqual(room.view.projector().standings.map((s) => s.rank), [1, 2, 2, 2]);
  room.host("restart");
  assert.equal(room.state.phase, "lobby");
  assert.equal(room.state.players.length, 4);
  assert.ok(room.state.players.every((p) => p.score === 0));
  room.host("start");
  assert.equal(room.state.round.number, 1);
  assert.deepEqual(rank([{ id: "a", name: "a", score: 1 }, { id: "b", name: "b", score: 5 }]).map((p) => p.id), ["b", "a"]);
});

test("参加と場面と設定の決まり", () => {
  const room = setup(2);
  assert.throws(() => room.host("start"), /3人から/);
  assert.throws(() => room.player("id1", "join", { name: "べつ" }), /参加済み/);
  assert.throws(() => room.player("x", "join", { name: "名前1" }), /同じ名前/);
  for (const name of ["", "  ", null, 1, "あ".repeat(13)]) assert.throws(() => room.player("x", "join", { name }));
  for (const options of [{ groupSize: 3 }, { talkMinutes: 4 }, { shuffle: "yes" }]) {
    assert.throws(() => room.host("configure", options), /選べない/);
  }
  for (const type of ["talk", "extend", "endTalk", "closeVote", "closeGuess", "reveal", "cancel", "finish", "restart"]) {
    assert.throws(() => room.host(type), { code: "bad_phase" }, type);
  }
  assert.throws(() => setup(MAX_PLAYERS + 1), /いっぱい/);
});

test("どの場面で保存しても、続きから始められる", () => {
  const room = setup(4);
  const reload = () => {
    const text = serializeRooms([{ code: "ACDE", hostToken: "a".repeat(32), lastActivity: 1, state: room.state }], game);
    assert.deepEqual(parseRooms(text, game)[0].state, room.state);
  };
  reload();
  const steps = ["start", "talk", "endTalk"];
  for (const step of steps) {
    room.host(step);
    reload();
  }
  const [group] = room.state.round.groups;
  voteAll(room, group, group.wolves[0]);
  for (const step of ["closeVote", "closeGuess", "reveal", "finish", "restart"]) {
    room.host(step);
    reload();
  }
  assert.throws(() => game.restoreState({ phase: "talk" }), /正しくありません/);
  assert.throws(() => game.restoreState({ ...room.state, phase: "vote" }), /正しくありません/);
});

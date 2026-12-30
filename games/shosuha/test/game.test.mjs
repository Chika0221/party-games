import assert from "node:assert/strict";
import { test } from "node:test";
import { game } from "../server/game.mjs";
import { ANSWER_MS, MAX_PLAYERS, MAX_QUESTIONS, OPTION_MAX, QUESTION_MAX } from "../shared/constants.mjs";
import { TOPICS } from "../shared/topics.mjs";

const { createState, hostActions, playerActions, timers, views, restoreState } = game;

/** 時計を手で進められる部屋。p0, p1, … が参加する。 */
function setup(count) {
  const state = createState();
  const info = { code: "TEST", time: 1000, now: () => info.time, connected: new Set(), projectors: new Set(), notify() {} };
  const room = {
    state,
    info,
    host: (type, input = {}) => hostActions[type](state, { roundId: state.round?.id, ...input }, info),
    join: (id) => {
      playerActions.join(state, { name: `${id}さん` }, id);
      info.connected.add(id);
    },
    choose: (id, side) => playerActions.choose(state, { roundId: state.round.id, side }, id),
    /** 次の自動の場面まで時計を進める。 */
    tick() {
      const at = timers.step.at(state, info);
      assert.notEqual(at, null);
      info.time = at;
      timers.step.run(state, info);
    },
    open() {
      while (state.until !== null) room.tick();
    },
    /** "aab-" のように、p0 から順の回答で1問進める。"-" は無回答。 */
    play(picks) {
      room.host("start");
      [...picks].forEach((side, i) => side !== "-" && room.choose(`p${i}`, side));
      room.open();
    },
    alive: () => state.players.filter((p) => p.alive).map((p) => p.id).join(),
    view: (id) => views.player(state, id, info),
    big: () => views.projector(state, "x", info),
    admin: () => views.host(state, info.connected, info),
    points: (id) => state.players.find((p) => p.id === id).points,
  };
  for (let i = 0; i < count; i++) room.join(`p${i}`);
  return room;
}

test("少ない側だけが生き残り、2人以下で決着、もう一度遊べる", () => {
  const room = setup(7);
  room.play("aaaabbb");
  assert.equal(room.alive(), "p4,p5,p6");
  assert.equal(room.big().over, false);
  room.play("----aab");
  assert.equal(room.alive(), "p6");
  assert.equal(room.big().over, true);
  assert.throws(() => room.host("start"), /決着/);
  room.host("finish");
  assert.deepEqual(room.big().people.map((p) => p.id), ["p6"]);
  assert.equal(room.big().masterPoints, 0);
  assert.deepEqual(room.big().masters, []);
  const used = room.state.usedTopicIds.size;
  room.host("replay");
  assert.equal(room.state.phase, "lobby");
  assert.equal(room.state.players.filter((p) => p.alive && p.points === 0).length, 7);
  assert.equal(room.state.usedTopicIds.size, used);
});

test("同数と全員同じ側では脱落しない。答えなかった生存者は脱落する", () => {
  const room = setup(6);
  room.play("aaabbb");
  assert.equal(room.big().round.outcome.kind, "tie");
  assert.equal(room.alive(), "p0,p1,p2,p3,p4,p5");
  room.play("aaaaaa");
  assert.equal(room.big().round.outcome.kind, "same");
  assert.equal(room.alive(), "p0,p1,p2,p3,p4,p5");
  room.play("aabb--");
  assert.equal(room.alive(), "p0,p1,p2,p3");
  assert.equal(room.view("p5").me.result, "out");
  assert.equal(room.state.quiet, 0);
  assert.equal(room.view("p5").me.outAt, 3);
});

test("生存者が誰も答えなければ無効で、数え上げは飛ばす。続いた数にも入れない", () => {
  const room = setup(4);
  room.play("aabb");
  room.host("start");
  room.tick();
  assert.equal(room.state.phase, "closed");
  room.tick();
  assert.equal(room.state.phase, "result");
  assert.equal(room.big().round.outcome.kind, "void");
  assert.equal(room.alive(), "p0,p1,p2,p3");
  assert.equal(room.state.quiet, 1);
});

test("3問続けて脱落者が出ないと逆転問題。差がつくまで続く", () => {
  const room = setup(6);
  for (let i = 0; i < 3; i++) room.play("aaabbb");
  assert.equal(room.big().nextReversed, true);
  room.play("aaabbb");
  assert.equal(room.big().round.reversed, true);
  assert.equal(room.big().nextReversed, true);
  room.play("aaaabb");
  assert.equal(room.big().round.outcome.survive, "a");
  assert.equal(room.alive(), "p0,p1,p2,p3");
  assert.equal(room.big().nextReversed, false);
  // 逆転問題でも、予想は「どちらが少数か」で当たりを決める。
  const other = setup(7);
  other.play("aaaabbb");
  other.state.quiet = 3;
  other.play("ab--aab");
  assert.equal(other.alive(), "p4,p5");
  assert.equal(other.points("p1"), 1);
  assert.equal(other.points("p0"), 0);
});

test("最大の問題数で打ち切り、残った全員が優勝", () => {
  const room = setup(4);
  for (let i = 0; i < MAX_QUESTIONS; i++) {
    assert.equal(room.big().over, false);
    room.play("aabb");
  }
  assert.equal(room.big().over, true);
  assert.equal(room.big().nextReversed, false);
  room.host("finish");
  assert.equal(room.big().people.length, 4);
});

test("予想が当たると読みポイント。同点は全員が読みの達人", () => {
  const room = setup(9);
  room.play("aaaaabbbb");
  room.play("abb--aaab");
  assert.equal(room.points("p0"), 0);
  assert.equal(room.points("p1"), 1);
  assert.equal(room.view("p1").me.result, "hit");
  assert.equal(room.view("p0").me.result, "miss");
  assert.equal(room.view("p3").me.result, "none");
  room.host("finish");
  assert.deepEqual(room.big().masters.map((p) => p.id), ["p1", "p2"]);
  assert.equal(room.view("p1").me.master, true);
  assert.equal(room.view("p0").me.master, false);
});

test("締め切りまで、回答と予想は本人にしか届かない。結果は開票が終わるまで参加者と司会者に届かない", () => {
  const pair = [setup(7), setup(7)];
  const others = (room) => JSON.stringify([room.admin(), room.big(), room.view("p6"), room.view("未登録")]);
  for (const room of pair) {
    room.play("aaaabbb");
    room.host("start", { topicId: TOPICS.find((t) => pair.every((r) => !r.state.usedTopicIds.has(t.id))).id });
  }
  // 同じお題で、1人は生存者、1人は脱落者。選んだ側だけを変えても、ほかの人の画面が変わらない。
  const [x, y] = pair;
  for (const room of pair) {
    room.state.usedTopicIds = new Set();
    room.state.round.topic = TOPICS[0];
    room.choose("p6", "a");
  }
  x.choose("p5", "a");
  y.choose("p5", "b");
  x.choose("p0", "a");
  y.choose("p0", "b");
  assert.equal(others(x), others(y));
  assert.equal(x.view("p5").me.choice, "a");
  assert.equal(x.view("p0").me.choice, "a");
  assert.equal(x.big().round.answeredCount, 2);
  assert.equal(x.big().round.guessedCount, 1);
  for (const room of pair) room.tick();
  assert.equal(x.state.phase, "closed");
  assert.equal(others(x), others(y));
  for (const room of pair) room.tick();
  assert.equal(x.state.phase, "count");
  assert.ok(x.big().ballots);
  // 数え上げの長さは結果で変わるので、時間を除いて比べる。
  const quiet = (room) => [room.admin(), room.view("p6")].map((view) => ({ ...view, leftMs: 0, elapsedMs: 0 }));
  assert.deepEqual(quiet(x), quiet(y));
  assert.equal(x.view("p5").me.alive, true);
});

test("締め切りは20秒。全員が答えたら早められ、締め切りまで変えられる", () => {
  const room = setup(3);
  room.host("start");
  assert.equal(room.view("p0").leftMs, ANSWER_MS);
  room.choose("p0", "a");
  room.choose("p0", "b");
  room.choose("p1", "a");
  assert.throws(() => room.host("close"), /答えていない/);
  room.choose("p2", "a");
  room.host("close");
  assert.throws(() => room.choose("p0", "a"), { code: "bad_phase" });
  room.open();
  assert.equal(room.alive(), "p0");
});

test("敗者復活は1回だけ。得点の高い順に、生存者と同じ人数まで", () => {
  const room = setup(7);
  room.play("aaaabbb");
  room.play("----aab");
  assert.equal(room.big().over, true);
  assert.equal(room.admin().reviveCount, 0, "決着したら使えない");
  assert.throws(() => room.host("revive"), /使えません/);

  const next = setup(9);
  next.play("aaaaaabbb");
  next.play("aab---aaa");
  next.state.players[1].points = 2;
  next.info.connected.delete("p2");
  assert.equal(next.admin().reviveCount, 3);
  next.host("revive");
  assert.equal(next.big().revived.length, 3);
  assert.ok(next.alive().includes("p1"));
  assert.ok(!next.alive().includes("p2"), "切断中の人は選ばない");
  assert.equal(next.view("p1").me.result, "revived");
  assert.throws(() => next.host("revive"), /使えません/);
  next.host("start");
  assert.deepEqual(next.big().revived, []);
});

test("途中参加は、1問目の締め切りまで生存者、そのあとは予想から", () => {
  const room = setup(5);
  room.host("start");
  room.join("early");
  assert.equal(room.view("early").me.alive, true);
  room.tick();
  room.join("late");
  assert.equal(room.view("late").me.alive, false);
  room.open();
  assert.equal(room.view("late").me.result, "none");
  room.host("start");
  room.choose("late", "a");
  assert.equal(room.big().round.guessedCount, 1);
  assert.equal(room.big().round.answeredCount, 0);
});

test("参加者を外しても進行が止まらない", () => {
  const room = setup(4);
  room.host("start");
  room.choose("p0", "a");
  room.host("remove", { playerId: "p0" });
  assert.equal(room.big().round.answeredCount, 0);
  room.host("remove", { playerId: "p1" });
  assert.equal(room.state.phase, "final");
  assert.equal(room.state.until, null);
  assert.equal(room.big().people.length, 2);
  assert.throws(() => room.host("remove", { playerId: "p1" }), /見つかりません/);

  const later = setup(7);
  later.play("aaaabbb");
  later.host("remove", { playerId: "p6" });
  assert.equal(later.big().over, true);

  const during = setup(5);
  during.host("start");
  "aaabb".split("").forEach((side, i) => during.choose(`p${i}`, side));
  during.host("close");
  during.host("remove", { playerId: "p4" });
  during.tick();
  assert.deepEqual([during.big().ballots.b.length, during.big().ballots.bCount], [1, 2]);
  during.open();
  assert.equal(during.alive(), "p3");
  for (const id of ["p0", "p1", "p2", "p3"]) during.host("remove", { playerId: id });
  during.host("finish");
  assert.deepEqual(during.big().people, []);
});

test("出題を取り消すと1つ前に戻り、問題の数に入らない", () => {
  const room = setup(6);
  room.host("start");
  room.host("cancel");
  assert.equal(room.state.phase, "lobby");
  room.play("aaabbb");
  room.host("start");
  assert.throws(() => hostActions.cancel(room.state, { roundId: 1 }, room.info), { code: "bad_phase" });
  room.host("cancel");
  assert.equal(room.state.phase, "result");
  assert.equal(room.big().round.outcome.kind, "tie");
  room.host("start");
  assert.equal(room.big().round.number, 2);
});

test("お題は80問以上で、同じ部屋では繰り返さず、その場でも作れる", () => {
  assert.ok(TOPICS.length >= 80);
  assert.equal(new Set(TOPICS.map((t) => t.question)).size, TOPICS.length);
  for (const { question, a, b } of TOPICS) {
    assert.ok([...question].length <= QUESTION_MAX);
    for (const option of [a, b]) assert.ok(option.emoji && [...option.text].length <= OPTION_MAX, option.text);
    assert.notEqual(a.emoji, b.emoji);
  }
  const room = setup(3);
  for (let i = 0; i < TOPICS.length; i++) {
    room.host("start");
    room.host("cancel");
  }
  assert.equal(room.state.usedTopicIds.size, TOPICS.length);
  assert.throws(() => room.host("start"), /出し切り/);
  assert.throws(() => room.host("start", { topicId: 1 }), /使えません/);
  const custom = { question: "どっち", a: "いぬ", b: "ねこ", emojiA: "👨‍👩‍👧", emojiB: "" };
  for (const bad of [{ question: "" }, { a: "あ".repeat(OPTION_MAX + 1) }, { b: 3 }, { emojiA: "あ" }, { emojiB: "🐶🐱" }]) {
    assert.throws(() => room.host("start", { custom: { ...custom, ...bad } }));
  }
  assert.equal(room.state.phase, "lobby");
  room.host("start", { custom });
  assert.deepEqual(room.big().round.a, { emoji: "👨‍👩‍👧", text: "いぬ" });
});

test("参加と場面の決まり", () => {
  const room = setup(2);
  assert.throws(() => room.host("start"), /3人から/);
  assert.throws(() => room.join("p0"), /参加済み/);
  assert.throws(() => playerActions.join(room.state, { name: "p0さん" }, "x"), /同じ名前/);
  for (const name of ["", "  ", null, 1, "あ".repeat(13)]) assert.throws(() => playerActions.join(room.state, { name }, "x"));
  room.join("p2");
  for (const type of ["close", "cancel", "revive", "replay"]) assert.throws(() => room.host(type), { code: "bad_phase" });
  room.host("start");
  assert.throws(() => room.host("start"), { code: "bad_phase" });
  assert.throws(() => room.choose("p0", "c"), /AかB/);
  assert.throws(() => room.choose("未登録", "a"), /参加登録/);
  assert.throws(() => playerActions.choose(room.state, { roundId: 0, side: "a" }, "p0"), { code: "bad_phase" });
  const full = setup(MAX_PLAYERS);
  assert.throws(() => full.join("x"), /いっぱい/);
});

test("起動し直すと、回答の時間は数え直す", () => {
  const room = setup(3);
  room.host("start");
  const before = Date.now();
  const restored = restoreState(structuredClone(room.state));
  assert.ok(restored.until >= before + ANSWER_MS);
  assert.throws(() => restoreState({}));
});

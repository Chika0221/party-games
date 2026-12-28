import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { MAX_PLAYERS } from "../shared/constants.mjs";
import { GameError } from "party-kit/server";
import { PHASES, groupGenerations, rankPlayers, scoreGuesses } from "../server/game.mjs";
import {
  addPlayer,
  applyHostAction,
  buildHostView,
  buildPlayerView,
  buildProjectorView,
  createRoom,
  submitAnswer,
} from "./helper.mjs";

const GENERATIONS = ["elementary", "teen", "twenties", "thirties"];

/** playersは [世代, YES/NO, 予想]。端末は1人1台。 */
function setup(answers, options = {}) {
  const room = createRoom(options);
  answers.forEach(([generation], index) =>
    addPlayer(room, { id: `p${index}`, deviceId: `DEVICE-SECRET-${index}`, name: `ひと${index}`, generation }),
  );
  return room;
}

function answerAll(room, answers) {
  answers.forEach((answer, index) => {
    if (!answer || answer.length < 3) return;
    submitAnswer(room, `DEVICE-SECRET-${index}`, {
      playerId: `p${index}`,
      roundId: room.round.id,
      yes: answer[1],
      guess: answer[2],
    });
  });
}

const start = (room, topicId = "b1") => applyHostAction(room, { type: "start_topic", topicId });
const close = (room) => applyHostAction(room, { type: "close", roundId: room.round.id });
const advance = (room) => applyHostAction(room, { type: "advance", from: room.phase });
const allViews = (room) => [
  buildHostView(room, new Set()),
  buildProjectorView(room),
  ...room.players.map((player) => buildPlayerView(room, player.deviceId)),
];
const hasCode = (code) => (error) => error instanceof GameError && error.code === code;

/** 値の中のすべてのキーと値を [経路, 値] で並べる。 */
function* walk(value, path = "") {
  yield [path, value];
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) yield* walk(child, `${path}.${key}`);
  }
}

describe("得点", () => {
  test("仕様書の例: 正解12 → 5, 5, 3, 3, 1点", () => {
    const guesses = [12, 12, 11, 13, 9].map((guess, i) => ({ id: `${i}`, guess }));
    assert.deepEqual(scoreGuesses(guesses, 12).map((s) => s.points), [5, 5, 3, 3, 1]);
  });
  test("ピタリがいなくても、近い順に3点と1点", () => {
    const guesses = [10, 14, 9, 0].map((guess, i) => ({ id: `${i}`, guess }));
    assert.deepEqual(scoreGuesses(guesses, 12).map((s) => s.points), [3, 3, 1, 0]);
  });
  test("最終問題は2倍", () => {
    const guesses = [3, 4, 6, 9].map((guess, i) => ({ id: `${i}`, guess }));
    assert.deepEqual(scoreGuesses(guesses, 3, 2).map((s) => s.points), [10, 6, 2, 0]);
  });
  test("全員ピタリなら全員5点", () => {
    assert.deepEqual(scoreGuesses([{ id: "a", guess: 0 }, { id: "b", guess: 0 }], 0).map((s) => s.points), [5, 5]);
  });
});

test("同点は同順位（1位, 1位, 3位）", () => {
  const players = [3, 8, 8, 0].map((score, i) => ({ id: `${i}`, name: `${i}`, score }));
  assert.deepEqual(rankPlayers(players).map(({ id, rank }) => [id, rank]), [["1", 1], ["2", 1], ["0", 3], ["3", 4]]);
});

describe("世代別", () => {
  const make = (counts) =>
    counts.flatMap((count, i) => Array.from({ length: count }, (_, n) => ({ generation: GENERATIONS[i], yes: n === 0 })));
  const summary = (counts) => groupGenerations(make(counts))?.map((g) => [g.generations.length, g.total, g.yes]) ?? null;

  test("3人以上の世代はそのまま", () => {
    assert.deepEqual(summary([3, 4, 5, 6]), [[1, 3, 1], [1, 4, 1], [1, 5, 1], [1, 6, 1]]);
  });
  test("2人以下の世代は隣とまとめる", () => {
    assert.deepEqual(summary([2, 4, 5, 3]), [[2, 6, 2], [1, 5, 1], [1, 3, 1]]);
    assert.deepEqual(summary([3, 4, 5, 1]), [[1, 3, 1], [1, 4, 1], [2, 6, 2]]);
  });
  test("1グループしか残らなければ非表示", () => {
    assert.equal(summary([2, 3, 0, 0]), null);
    assert.equal(summary([0, 9, 0, 0]), null);
    assert.equal(summary([1, 1, 1, 1]), null);
  });
  test("どの人数の組み合わせでも、2人以下の組は出ず、合計は変わらない", () => {
    for (let n = 0; n < 6 ** 4; n++) {
      const counts = [0, 1, 2, 3].map((i) => Math.floor(n / 6 ** i) % 6);
      const groups = groupGenerations(make(counts));
      if (!groups) continue;
      assert.ok(groups.length >= 2);
      assert.ok(groups.every((g) => g.total >= 3), `${counts}`);
      assert.equal(groups.reduce((sum, g) => sum + g.total, 0), counts.reduce((a, b) => a + b));
    }
  });
});

const TWELVE = [
  ["elementary", true, 7], ["elementary", false, 6], ["elementary", true, 5], ["elementary", true, 7],
  ["teen", false, 9], ["teen", true, 8], ["teen", true, 0],
  ["twenties", false, 12], ["twenties", true, 7],
  ["thirties", true, 6], ["thirties", false, 3], ["thirties"], // 最後の1人は未回答
];

describe("秘密の保護", () => {
  test("どのフェーズ・受信者にも、端末のIDと個人の YES/NO を送らない", () => {
    const room = setup(TWELVE);
    const seen = [];
    const inspect = () => {
      for (const view of allViews(room)) {
        seen.push(room.phase);
        assert.ok(!JSON.stringify(view).includes("SECRET"), `${room.phase}: 端末のIDが含まれる`);
        for (const [path, value] of walk(view)) {
          // yes という項目は、世代別の合計人数にだけ許す。
          if (/\.yes$/.test(path)) {
            assert.match(path, /^\.generations\.groups\.\d+\.yes$/);
            assert.equal(typeof value, "number");
          }
          assert.doesNotMatch(path, /answers|deviceId|generation$/);
        }
      }
    };
    inspect();
    start(room);
    answerAll(room, TWELVE);
    inspect();
    close(room);
    inspect();
    while (room.phase !== "ranking") {
      advance(room);
      inspect();
    }
    room.players.forEach((player, index) => (player.score = index)); // 1〜3位がそろうようにする
    applyHostAction(room, { type: "finish" });
    inspect();
    while (room.phase !== "finished") {
      advance(room);
      inspect();
    }
    assert.deepEqual(new Set(seen), PHASES);
  });

  test("YES/NO を入れ替えても、締切までの送信内容はまったく同じ", () => {
    const run = (flip) => {
      const answers = TWELVE.map(([g, yes, guess]) => (guess === undefined ? [g] : [g, flip ? !yes : yes, guess]));
      const room = setup(answers);
      start(room);
      answerAll(room, answers);
      const before = JSON.stringify(allViews(room));
      close(room);
      return [before, JSON.stringify(allViews(room))];
    };
    assert.deepEqual(run(false), run(true));
  });

  test("予想は締め切ってから、本人の端末にだけ送る", () => {
    const run = (guess) => {
      const answers = [["teen", true, guess], ["teen", false, 1], ["teen"]];
      const room = setup(answers);
      start(room);
      answerAll(room, answers);
      return room;
    };
    const [a, b] = [run(0), run(2)];
    const own = (room, index) => buildPlayerView(room, `DEVICE-SECRET-${index}`).me[0].ownGuess;
    assert.deepEqual(allViews(a), allViews(b), "回答中は誰にも送らない");
    for (const room of [a, b]) {
      close(room);
      addPlayer(room, { id: "late", deviceId: "DEVICE-SECRET-3", name: "おそい", generation: "teen" });
    }
    for (const phase of ["closed", "reveal_count"]) {
      assert.equal(a.phase, phase);
      assert.deepEqual(own(a, 0), { status: "answered", guess: 0 });
      assert.deepEqual(own(b, 0), { status: "answered", guess: 2 });
      assert.deepEqual(own(a, 2), { status: "missed", guess: null });
      assert.deepEqual(own(a, 3), { status: "late", guess: null });
      const others = (room) => allViews(room).filter((view) => view.me?.[0].id !== "p0");
      assert.deepEqual(others(a), others(b), "ほかの受信者には違いが出ない");
      const view = buildPlayerView(a, "DEVICE-SECRET-0");
      assert.deepEqual([view.yesCount, view.me[0].result, view.me[0].score], [null, null, 0]);
      for (const room of [a, b]) advance(room);
    }
    assert.equal(own(a, 0), null);
  });

  test("発表は段階どおりで、先の内容を送らない", () => {
    const room = setup(TWELVE);
    start(room);
    answerAll(room, TWELVE);
    close(room);
    let view = buildHostView(room, new Set());
    assert.deepEqual([view.yesCount, view.winners, view.generations, view.ranking], [null, null, null, null]);

    advance(room);
    view = buildProjectorView(room);
    assert.equal(view.yesCount, 7);
    assert.deepEqual([view.winners, view.generations, view.ranking], [null, null, null]);
    assert.ok(buildHostView(room, new Set()).players.every((p) => p.score === 0), "得点から結果が漏れない");
    assert.equal(buildPlayerView(room, "DEVICE-SECRET-0").yesCount, null);
    assert.equal(buildPlayerView(room, "DEVICE-SECRET-0").me[0].result, null);

    advance(room);
    view = buildProjectorView(room);
    assert.ok(view.winners.length > 0 && view.winners.every((w) => w.points > 0), "得点した人だけ");
    assert.equal(view.generations, null);
    assert.equal(buildPlayerView(room, "DEVICE-SECRET-0").me[0].result.points, 5);

    advance(room);
    view = buildProjectorView(room);
    assert.equal(view.winners, null);
    assert.ok(view.generations.groups.every((g) => g.total >= 3));
  });

  test("世代別が非表示のときは、人数も送らない", () => {
    const answers = [["elementary", true, 1], ["teen", false, 1], ["twenties", false, 1]];
    const room = setup(answers);
    start(room);
    answerAll(room, answers);
    close(room);
    while (room.phase !== "reveal_generations") advance(room);
    assert.deepEqual(buildProjectorView(room).generations, { groups: null });
  });

  test("締切後に参加者を削除しても数え直さない（差から YES/NO が分からない）", () => {
    const room = setup(TWELVE);
    start(room);
    answerAll(room, TWELVE);
    close(room);
    applyHostAction(room, { type: "remove_player", playerId: "p0" });
    advance(room);
    assert.equal(buildProjectorView(room).yesCount, 7);
    advance(room);
    assert.ok(buildProjectorView(room).winners.every((w) => w.id !== "p0"));
  });

  test("参加者の端末には、ほかの端末の人を送らない", () => {
    const room = setup(TWELVE);
    const view = buildPlayerView(room, "DEVICE-SECRET-3");
    assert.deepEqual(view.me.map((p) => p.id), ["p3"]);
    assert.ok(!JSON.stringify(view).includes("ひと4"));
  });
});

describe("進行", () => {
  const TWO = [["teen", true, 1], ["teen", false, 2]];

  test("最終問題だけ2倍になり、1ゲーム終えて、もう一度遊べる", () => {
    const room = setup(TWO, { totalRounds: 2 });
    for (const topicId of ["b1", "b2"]) {
      start(room, topicId);
      assert.equal(room.round.isFinal, topicId === "b2");
      answerAll(room, TWO);
      close(room);
      while (room.phase !== (topicId === "b1" ? "ranking" : "final_second")) {
        assert.notEqual(room.round.isFinal && room.phase, "ranking");
        advance(room);
      }
    }
    assert.deepEqual(room.players.map((p) => p.score), [15, 9]);
    assert.throws(() => start(room, "b3"), hasCode("bad_phase"));
    advance(room);
    assert.equal(room.phase, "finished");
    applyHostAction(room, { type: "replay" });
    assert.equal(room.phase, "lobby");
    assert.deepEqual(room.players.map((p) => p.score), [0, 0]);
    start(room, "b3");
    assert.equal(room.round.number, 1);
  });

  test("回答者0人では締め切れない", () => {
    const room = setup(TWO);
    start(room);
    assert.throws(() => close(room), hasCode("no_answers"));
  });

  test("取り消すと、得点も問題数も使用済みの印も動かない", () => {
    const room = setup(TWO);
    start(room);
    answerAll(room, TWO);
    applyHostAction(room, { type: "cancel", roundId: room.round.id });
    assert.equal(room.phase, "lobby");
    assert.equal(room.roundsCompleted, 0);
    assert.equal(room.usedTopicIds.size, 0);
    assert.deepEqual(room.players.map((p) => p.score), [0, 0]);

    start(room);
    answerAll(room, TWO);
    close(room);
    while (room.phase !== "ranking") advance(room);
    start(room, "b1"); // 使用済みを選び直して取り消しても、印は残る
    applyHostAction(room, { type: "cancel", roundId: room.round.id });
    assert.equal(room.phase, "ranking");
    assert.ok(room.usedTopicIds.has("b1"));
  });

  test("二度押しで発表を飛ばさない", () => {
    const room = setup(TWO);
    start(room);
    answerAll(room, TWO);
    close(room);
    applyHostAction(room, { type: "advance", from: "closed" });
    assert.throws(() => applyHostAction(room, { type: "advance", from: "closed" }), hasCode("stale"));
    assert.equal(room.phase, "reveal_count");
  });

  test("締切前は回答を変更でき、未回答は集計から外れて0点", () => {
    const room = setup([...TWO, ["teen"]]);
    start(room);
    answerAll(room, TWO);
    answerAll(room, [["teen", false, 0]]);
    close(room);
    advance(room);
    advance(room);
    const view = buildProjectorView(room);
    assert.equal(view.yesCount, 0);
    assert.equal(view.round.answeredCount, 2);
    assert.equal(buildPlayerView(room, "DEVICE-SECRET-2").me[0].result.status, "missed");
  });

  test("途中参加: 受付中ならその問題から、締切後なら次の問題から", () => {
    const room = setup(TWO);
    const add = (id) => addPlayer(room, { id, deviceId: `T-${id}`, name: id, generation: "teen" });
    start(room);
    add("a");
    submitAnswer(room, "T-a", { playerId: "a", roundId: room.round.id, yes: true, guess: 3 });
    close(room);
    add("b");
    assert.throws(() => submitAnswer(room, "T-b", { playerId: "b", roundId: room.round.id, yes: true, guess: 1 }), hasCode("closed"));
    advance(room);
    advance(room);
    assert.equal(buildPlayerView(room, "T-b").me[0].result.status, "late");
  });
});

describe("最終結果", () => {
  /** 得点を決めた部屋を、途中終了で最終結果へ進める。 */
  function finish(scores) {
    const room = setup(scores.map(() => ["teen"]));
    room.players.forEach((player, index) => (player.score = scores[index]));
    room.phase = "ranking";
    applyHostAction(room, { type: "finish" });
    return room;
  }
  const scenes = (scores) => {
    const room = finish(scores);
    const seen = [];
    for (;;) {
      seen.push([room.phase, buildProjectorView(room).ranking.map(({ rank }) => rank)]);
      if (room.phase === "finished") return seen;
      advance(room);
    }
  };

  test("3位、2位、優勝の順に出し、該当者のいない順位は飛ばす", () => {
    assert.deepEqual(scenes([9, 7, 5, 3]), [["final_third", [3]], ["final_second", [2, 3]], ["finished", [1, 2, 3, 4]]]);
    assert.deepEqual(scenes([9, 7, 5, 5]), [["final_third", [3, 3]], ["final_second", [2, 3, 3]], ["finished", [1, 2, 3, 3]]]);
    assert.deepEqual(scenes([9, 9, 5]), [["final_third", [3]], ["finished", [1, 1, 3]]]);
    assert.deepEqual(scenes([9, 7, 7]), [["final_second", [2, 2]], ["finished", [1, 2, 2]]]);
    assert.deepEqual(scenes([9, 9, 9]), [["finished", [1, 1, 1]]]);
    assert.deepEqual(scenes([9]), [["finished", [1]]]);
  });

  test("まだ発表していない順位と得点は、誰にも送らない", () => {
    const room = finish([901, 902, 903, 904]);
    const shown = { final_third: [902], final_second: [902, 903] };
    while (room.phase !== "finished") {
      for (const view of allViews(room)) {
        const numbers = [...walk(view)].map(([, value]) => value).filter((value) => value > 900);
        assert.deepEqual(numbers.sort(), view.role === "player" ? [] : shown[room.phase]);
        if (view.role === "player") assert.equal(view.me[0].rank, null);
      }
      advance(room);
    }
    assert.deepEqual(buildPlayerView(room, "DEVICE-SECRET-3").me.map((p) => [p.rank, p.score]), [[1, 904]]);
  });

  test("最終問題の加点から、合計点を誰にも送らない", () => {
    const answers = [["teen", true, 1], ["teen", false, 2], ["teen", false, 3]];
    const room = setup(answers, { totalRounds: 1 });
    start(room);
    answerAll(room, answers);
    close(room);
    advance(room);
    advance(room);
    for (const phase of ["reveal_winners", "reveal_generations"]) {
      assert.equal(room.phase, phase);
      for (const view of allViews(room)) {
        assert.ok((view.me ?? view.players).every((player) => player.score == null));
        assert.equal(view.ranking ?? null, null);
      }
      assert.equal(buildPlayerView(room, "DEVICE-SECRET-0").me[0].result.points, 10);
      advance(room);
    }
    assert.equal(room.phase, "final_third");
  });
});

test("問題数は、ランキング中なら最終問題の前まで変えられる", () => {
  const TWO = [["teen", true, 1], ["teen", false, 2]];
  const room = setup(TWO, { totalRounds: 5 });
  const setRounds = (totalRounds) => applyHostAction(room, { type: "set_rounds", totalRounds });
  const play = (topicId) => {
    start(room, topicId);
    answerAll(room, TWO);
    assert.throws(() => setRounds(4), hasCode("bad_phase"));
    close(room);
    while (room.phase.startsWith("reveal") || room.phase === "closed") {
      assert.throws(() => setRounds(4), hasCode("bad_phase"));
      advance(room);
    }
  };
  play("b1");
  play("b2");
  for (const value of [1, 2, 31, 2.5, "3"]) assert.throws(() => setRounds(value), hasCode("bad_rounds"));
  setRounds(3);
  setRounds(30);
  setRounds(3);
  play("b3");
  assert.equal(room.phase, "final_second");
  assert.throws(() => setRounds(4), hasCode("bad_phase"));
  advance(room);
  assert.throws(() => setRounds(4), hasCode("bad_phase"));
});

describe("入力の検証", () => {
  test("回答", () => {
    const room = setup([["teen"], ["teen"]]);
    start(room);
    const base = { playerId: "p0", roundId: room.round.id, yes: true, guess: 1 };
    const send = (patch, token = "DEVICE-SECRET-0") => () => submitAnswer(room, token, { ...base, ...patch });
    for (const guess of [-1, 3, 1.5, "1", NaN, null, undefined]) assert.throws(send({ guess }), hasCode("bad_guess"));
    for (const yes of ["true", 1, null, undefined]) assert.throws(send({ yes }), hasCode("bad_answer"));
    assert.throws(send({ roundId: 99 }), hasCode("closed"));
    assert.throws(send({}, "DEVICE-SECRET-1"), hasCode("not_your_player"));
    assert.throws(() => submitAnswer(room, "DEVICE-SECRET-0", {}), hasCode("not_your_player"));
    assert.equal(room.round.answers.size, 0);
    send({ guess: 2 })();
  });

  test("参加者の id は端末のIDと別で、1人ずつ違う", () => {
    const room = createRoom();
    for (const name of ["あ", "い"]) addPlayer(room, { deviceId: "DEVICE-SECRET", name, generation: "teen" });
    const [a, b] = room.players;
    assert.ok(a.id && b.id && a.id !== b.id && ![a.id, b.id].includes("DEVICE-SECRET"));
    assert.deepEqual(buildPlayerView(room, "DEVICE-SECRET").me.map((p) => p.id), [a.id, b.id]);
  });

  test("追加したお題の id は、先に知らせた値と同じ", () => {
    const room = createRoom();
    for (const text of ["ひとつめ", "ふたつめ"]) {
      const { nextTopicId } = buildHostView(room);
      applyHostAction(room, { type: "add_topic", text });
      assert.deepEqual(buildHostView(room).topics[0], { id: nextTopicId, text, used: false, custom: true });
    }
  });

  test("参加登録", () => {
    const room = setup([]);
    const add = (patch) => addPlayer(room, { id: "x", deviceId: "d", name: "あ", generation: "teen", ...patch });
    for (const name of ["", "  ", "\u200b", "あ".repeat(13), 5, null]) assert.throws(() => add({ name }), hasCode("bad_name"));
    for (const generation of ["", "adult", null, "__proto__"]) assert.throws(() => add({ generation }), hasCode("bad_generation"));
    add({});
    assert.throws(() => add({ name: " あ " }), hasCode("name_taken"));
    for (let i = 0; i < 4; i++) add({ name: `い${i}` });
    assert.throws(() => add({ name: "ろく" }), hasCode("device_full"));
    for (let i = room.players.length; i < MAX_PLAYERS; i++) add({ name: `う${i}`, deviceId: `d${i}` });
    assert.throws(() => add({ name: "さいご", deviceId: "new" }), hasCode("room_full"));
  });

  test("司会者の操作", () => {
    const room = setup([["teen"]]);
    for (const totalRounds of [0, 31, 2.5, "5"]) {
      assert.throws(() => applyHostAction(room, { type: "set_rounds", totalRounds }), hasCode("bad_rounds"));
    }
    for (const text of ["", " ", "あ".repeat(61), 3]) {
      assert.throws(() => applyHostAction(room, { type: "add_topic", text }), hasCode("bad_topic"));
    }
    applyHostAction(room, { type: "add_topic", text: "{漢字|かんじ}".repeat(30) }); // 本文は60文字
    assert.throws(() => start(room, "zzz"), hasCode("bad_topic"));
    assert.throws(() => applyHostAction(room, { type: "remove_topic", topicId: "b1" }), hasCode("bad_topic"));
    assert.throws(() => applyHostAction(room, { type: "close", roundId: 1 }), hasCode("bad_phase"));
    start(room);
    assert.throws(() => applyHostAction(room, { type: "set_rounds", totalRounds: 5 }), hasCode("bad_phase"));
    applyHostAction(room, { type: "rename_player", playerId: "p0", name: "あたらしい" });
    assert.equal(room.players[0].name, "あたらしい");
  });
});

import assert from "node:assert/strict";
import test from "node:test";
import { Game, HISTORY_MAX, SEAT_RELEASE_MS } from "../server/game.mjs";

const ok = (result) => assert.equal(result.success, true, result.message);
const ng = (result) => assert.equal(result.success, false);
const flipAll = (game) => { while (game.flipNext()); };
/** n は 1〜25 の番号 */
const place = (game, n, color, force = false) => game.placePanel({ index: n - 1, color, force });
const at = (game, n) => game.board[n - 1];

/** s1, s2… は端末のID。時刻は clock.now で進める */
function gameWith(count, clock = { now: 0 }) {
  const game = new Game({ now: () => clock.now });
  for (let i = 1; i <= count; i++) ok(game.join(`s${i}`, { name: `P${i}` }));
  return game;
}

test("4人まで色順に参加でき、同名と5人目は断る", () => {
  const game = gameWith(3);
  ng(game.join("x", { name: " ｐ1 " }));
  ok(game.join("s4", { name: "P4" }));
  assert.deepEqual(game.players.map((p) => p.color), [1, 2, 3, 4]);
  ng(game.join("x", { name: "P5" }));
});

test("切断しても席は残り、同じ端末なら同じ色に戻る", () => {
  const game = gameWith(2);
  const seat = game.seatOf("s2");
  game.setConnected("s2", false);
  assert.equal(game.view("player").players[1].connected, false);
  game.setConnected("s2", true);
  assert.equal(game.view("player").players[1].connected, true);
  assert.deepEqual(game.seatOf("s2"), seat);
  assert.equal(seat.color, 2);
  assert.equal(game.seatOf("s8"), null);
});

test("同じ端末からの参加の再送は、元の席のまま。席のない端末の切断は影響しない", () => {
  const game = gameWith(1);
  ok(game.join("s1", { name: "別名" }));
  assert.deepEqual(game.players.map((p) => p.name), ["P1"]);
  const before = JSON.stringify(game.players);
  game.setConnected("stranger", false);
  game.setConnected("s1", true);
  assert.equal(JSON.stringify(game.players), before);
});

test("満席の時だけ、30秒以上切断している最も古い席を譲る", () => {
  const clock = { now: 100 };
  const game = gameWith(4, clock);
  game.setConnected("s3", false);
  clock.now = 200;
  game.setConnected("s2", false);
  clock.now = 100 + SEAT_RELEASE_MS - 1;
  ng(game.join("x", { name: "New" }));
  clock.now = 200 + SEAT_RELEASE_MS;
  ok(game.join("x", { name: "New" }));
  assert.equal(game.seatOf("x").color, 3);
  assert.equal(game.seatOf("s3"), null);
});

test("解答中の席は譲らず、切断や退出でも名前と色を保つ", () => {
  const clock = { now: 0 };
  const game = gameWith(4, clock);
  ok(game.buzz("s1"));
  game.setConnected("s1", false);
  clock.now = SEAT_RELEASE_MS * 2;
  ng(game.join("x", { name: "New" }));
  assert.deepEqual([game.buzzed.name, game.buzzed.color], ["P1", 1]);

  const other = gameWith(1);
  ok(other.buzz("s1"));
  ok(other.leave("s1"));
  assert.equal(other.buzzed.name, "P1");
  ok(other.join("x", { name: "New" }));
  assert.equal(other.seatOf("x").color, 2);
});

test("参加者だけが早押しでき、先着1人だけが解答権を得る", () => {
  const game = gameWith(2);
  ng(game.buzz("stranger"));
  ok(game.buzz("s2"));
  ng(game.buzz("s1"));
  assert.equal(game.buzzed.name, "P2");
});

test("誤答者だけが次の問題まで休みになる", () => {
  const game = gameWith(2);
  ng(game.judgeWrong());
  ok(game.buzz("s1"));
  ok(game.judgeWrong());
  ng(game.buzz("s1"));
  ok(game.buzz("s2"));
  ok(game.judgeWrong());
  assert.ok(game.view("player").players.every((p) => p.lockedOut));
  ok(game.updateQuestion({ questionText: "次", answerText: "A", showAnswer: false }));
  ok(game.buzz("s1"));
});

test("休みは、解答表示や同じ問題の再表示では解けず、クリアと次の問題で解ける", () => {
  for (const release of [
    (g) => g.updateQuestion({ questionText: "", answerText: "", showAnswer: false }),
    (g) => g.nextQuestion(),
  ]) {
    const game = gameWith(1);
    ok(game.updateQuestion({ questionText: "Q", answerText: "A" }));
    ok(game.buzz("s1"));
    ok(game.judgeWrong());
    ok(game.updateQuestion({ showAnswer: true }));
    ok(game.updateQuestion({ questionText: "Q", answerText: "A", showAnswer: false }));
    ok(game.resetBuzzer());
    ng(game.buzz("s1"));
    ok(release(game));
    ok(game.buzz("s1"));
  }
});

test("正解した問題を終えると、休みも解ける", () => {
  const game = gameWith(2);
  ok(game.buzz("s1"));
  ok(game.judgeWrong());
  ok(game.buzz("s2"));
  ok(game.judgeCorrect());
  ng(game.judgeCorrect());
  ok(game.resetBuzzer());
  ok(game.buzz("s1"));
});

test("解答は表示するまで司会者にだけ見える", () => {
  const game = new Game();
  ng(game.updateQuestion({ showAnswer: true }));
  ok(game.updateQuestion({ questionText: "Q", answerText: "秘密" }));
  assert.equal(game.view("player").answerText, "");
  assert.equal(game.view("host").answerText, "秘密");
  ok(game.updateQuestion({ showAnswer: true }));
  assert.equal(game.view("player").answerText, "秘密");
});

test("配置ルールを強制し、強制上書きだけは例外", () => {
  const game = new Game();
  ng(place(game, 1, 1));
  ok(place(game, 13, 1));
  ng(place(game, 13, 2));
  ng(place(game, 1, 2));
  ng(place(game, 14, 0));
  ok(place(game, 1, 2, true));
  ok(place(game, 13, 0, true));
  assert.deepEqual([at(game, 1), at(game, 13)], [2, 0]);
});

/** 13:赤 14:緑 の盤面。赤が15に置くと14が返る */
function flipReady() {
  const game = new Game();
  ok(place(game, 13, 1));
  ok(place(game, 14, 2));
  return game;
}

test("反転中は次の配置を断り、1手戻すと配置前に戻る", () => {
  const game = flipReady();
  ok(place(game, 15, 1));
  assert.equal(at(game, 14), 2);
  ng(place(game, 9, 2));
  ng(place(game, 9, 2, true));
  ok(game.undo());
  assert.equal(game.flipNext(), false);
  assert.deepEqual([at(game, 13), at(game, 14), at(game, 15)], [1, 2, 0]);
});

test("反転中のリセットは残りを中止し、戻すと反転後の盤面になる", () => {
  const game = flipReady();
  ok(place(game, 15, 1));
  ok(game.resetBoard());
  assert.equal(game.flipNext(), false);
  assert.ok(game.board.every((c) => c === 0));
  ok(game.undo());
  assert.deepEqual([at(game, 13), at(game, 14), at(game, 15)], [1, 1, 1]);
});

test("アタックチャンスは、配置→反転→消去の順に進み、1手ずつ戻せる", () => {
  const game = flipReady();
  ng(game.erasePanel({ index: 12 }));
  ok(game.startAttackChance());
  ng(game.startAttackChance());
  ok(place(game, 15, 1));
  assert.equal(game.attackPhase, "placing");
  flipAll(game);
  assert.equal(game.attackPhase, "erasing");
  ng(place(game, 9, 1));
  ng(game.erasePanel({ index: 14 }));
  ng(game.erasePanel({ index: 0 }));
  ok(game.erasePanel({ index: 13 }));
  assert.deepEqual([at(game, 14), game.attackPhase, game.attackUsed], [0, "off", true]);

  ok(game.undo());
  assert.deepEqual([at(game, 14), game.attackPhase, game.attackUsed], [1, "erasing", false]);
  ok(game.undo());
  assert.deepEqual([at(game, 14), at(game, 15), game.attackPhase], [2, 0, "placing"]);
  ok(game.cancelAttackChance());
  assert.equal(game.attackPhase, "off");
});

test("消したマスの枠は、取り直し・1手戻す・盤面リセットで消える", () => {
  const erased = () => {
    const game = flipReady();
    ok(game.startAttackChance());
    ok(place(game, 15, 1));
    flipAll(game);
    ok(game.erasePanel({ index: 13 }));
    assert.deepEqual(game.view("player").erasedPanels, [13]);
    return game;
  };

  const retaken = erased();
  ok(place(retaken, 1, 2, true));
  assert.deepEqual(retaken.erasedPanels, [13]);
  ok(place(retaken, 14, 2, true));
  assert.deepEqual(retaken.erasedPanels, []);
  ok(retaken.undo());
  assert.deepEqual(retaken.erasedPanels, [13]);

  const undone = erased();
  ok(undone.undo());
  assert.deepEqual(undone.erasedPanels, []);

  const reset = erased();
  ok(reset.resetBoard());
  assert.deepEqual(reset.erasedPanels, []);
  ok(reset.undo());
  assert.deepEqual(reset.erasedPanels, [13]);
});

test("消せるパネルがなければ、アタックチャンスは配置だけで終わる", () => {
  const game = new Game();
  ok(game.startAttackChance());
  ok(place(game, 13, 1));
  assert.equal(game.attackPhase, "off");
});

test("履歴には上限がある", () => {
  const game = new Game();
  ng(game.undo());
  for (let i = 0; i < HISTORY_MAX + 10; i++) ok(place(game, 1, (i % 4) + 1, true));
  assert.equal(game.history.length, HISTORY_MAX);
});

test("不正な入力は断り、状態を変えない", () => {
  const game = flipReady();
  ok(game.join("s1", { name: "P1" }));
  ok(game.startAttackChance());
  ok(place(game, 15, 1));
  flipAll(game);
  const before = JSON.stringify(game.view("host"));
  const bad = [undefined, null, 1, "x", [], {}, { index: -1 }, { index: 25 }, { index: 1.5 }, { index: "1", color: 1 },
    { index: 0, color: 9, force: true }, { index: 0, color: "1", force: true }, { name: {} },
    { name: " \n" }, { name: "あ".repeat(21) }, { name: "p1" },
    { questionText: 1 }, { answerText: {} }, { showAnswer: "yes" }, { questionText: "あ".repeat(501) }];
  for (const payload of bad) {
    game.placePanel(payload);
    game.erasePanel(payload);
    game.join("z", payload);
    game.updateQuestion(payload);
  }
  assert.equal(JSON.stringify(game.view("host")), before);
});

test("保存した状態から、席・早押し・盤面・履歴を保って戻る", () => {
  const clock = { now: 0 };
  const game = gameWith(4, clock);
  ok(game.updateQuestion({ questionText: "Q", answerText: "A" }));
  ok(game.buzz("s1"));
  ok(game.judgeWrong());
  ok(game.buzz("s2"));
  ok(place(game, 13, 1));
  ok(place(game, 14, 2));
  ok(place(game, 15, 1));
  const saved = JSON.parse(JSON.stringify(game.save()));

  clock.now = 60_000;
  const back = new Game({ now: () => clock.now });
  back.restore(saved);
  const offline = (view) => ({ ...view, players: view.players.map((p) => ({ ...p, connected: false })) });
  assert.deepEqual(back.view("host"), offline(game.view("host")));
  // 止まっていた時間は、席を譲るまでの時間に数えない
  ng(back.join("x", { name: "New" }));
  back.setConnected("s1", true);
  assert.equal(back.seatOf("s1").color, 1);
  ng(back.buzz("s1"));
  flipAll(back);
  assert.equal(at(back, 14), 1);
  ok(back.undo());
  assert.deepEqual([at(back, 14), at(back, 15)], [2, 0]);
});

test("形のおかしい保存データは、例外を投げて断る", () => {
  const good = gameWith(2).save();
  new Game().restore(structuredClone(good));
  for (const broken of [
    null, {}, { ...good, board: [] }, { ...good, board: Array(25).fill(9) }, { ...good, attackPhase: "x" },
    { ...good, players: [good.players[0], good.players[0]] }, { ...good, players: [{ id: "p1" }] },
    { ...good, history: [{}] }, { ...good, pendingFlips: [25] }, { ...good, buzzed: {} }, { ...good, stage: null },
    { ...good, stage: { ...good.stage, order: [] } }, { ...good, stage: { ...good.stage, format: "hidden" } },
  ]) assert.throws(() => new Game().restore(broken));
});

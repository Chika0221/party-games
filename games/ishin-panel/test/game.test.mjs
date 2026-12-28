import assert from "node:assert/strict";
import { test } from "node:test";
import { BOARDS, TOPICS } from "../shared/content.mjs";
import { addPlayer, applyHostAction, buildHostView, buildPlayerView, buildProjectorView, createRoom, resolveRound, scoreboard, submitAnswer } from "../server/game.mjs";

const none = () => Array(25).fill(null);
const statuses = (result) => result.teams.map((t) => t.status);

test("最多票のパネルを獲得する", () => {
  const r = resolveRound(none(), [[1, 1, 2], [3]]);
  assert.deepEqual(statuses(r), ["captured", "captured"]);
  assert.equal(r.owners[1], 0);
  assert.equal(r.owners[3], 1);
  assert.equal(r.owners[2], null);
});
test("最多票が割れたら失敗", () => {
  const r = resolveRound(none(), [[1, 2], [3]]);
  assert.deepEqual(statuses(r), ["split", "captured"]);
  assert.equal(r.owners[1], null);
});
test("衝突したら票数でなく一致率で決まる", () => {
  const r = resolveRound(none(), [[1, 1, 1, 2, 3], [1, 1]]);
  assert.deepEqual(statuses(r), ["lost", "captured"]);
  assert.equal(r.owners[1], 1);
});
test("人数が違っても同率なら持ち主は変わらない", () => {
  const owners = none();
  owners[1] = 2;
  const r = resolveRound(owners, [[1, 1, 4], [1, 1, 1, 1, 5, 6], [7]]);
  assert.deepEqual(statuses(r), ["tie", "tie", "captured"]);
  assert.equal(r.owners[1], 2);
});
test("奪取と守り", () => {
  const owners = none();
  owners[1] = 1;
  owners[2] = 0;
  const r = resolveRound(owners, [[1], [2]]);
  assert.deepEqual([r.owners[1], r.owners[2]], [0, 1]);
  const d = resolveRound(owners, [[2], [2, 2, 3]]);
  assert.deepEqual(statuses(d), ["defended", "lost"]);
  assert.deepEqual(d.owners, owners);
});

function setup(count = 6) {
  const room = createRoom({ code: "AAAA", hostToken: "h", now: 0 });
  for (let i = 0; i < count; i++) addPlayer(room, { id: `p${i}`, deviceToken: `d${i}`, name: `n${i}` });
  return room;
}
test("未回答は分母に入れず、全員未回答のチームは挑戦しない", () => {
  const room = setup();
  applyHostAction(room, { type: "start", topic: "お題" });
  submitAnswer(room, "d0", { roundId: 1, panel: 5 });
  submitAnswer(room, "d1", { roundId: 1, panel: 6 });
  submitAnswer(room, "d1", { roundId: 1, panel: 7 });
  applyHostAction(room, { type: "close" });
  assert.throws(() => submitAnswer(room, "d2", { roundId: 1, panel: 5 }));
  applyHostAction(room, { type: "reveal" });
  assert.deepEqual(statuses(room.round.result), ["captured", "captured", "none"]);
  assert.equal(room.round.result.teams[0].answered, 1);
  assert.equal(room.owners[7], 1);
});
test("発表前は、他人の選択も票数も送らない", () => {
  const room = setup();
  applyHostAction(room, { type: "start", topic: "お題" });
  submitAnswer(room, "d0", { roundId: 1, panel: 5 });
  const views = () => [buildHostView(room, new Set()), buildProjectorView(room), buildPlayerView(room, "d1")];
  for (const phase of ["answering", "closed"]) {
    for (const view of views()) {
      assert.deepEqual(Object.keys(view.round).sort(), ["answeredCount", "id", "number", "result", "topic"]);
      assert.equal(view.round.result, null);
      assert.equal(view.round.answeredCount, 1);
    }
    assert.equal(buildPlayerView(room, "d1").me.pick, null);
    assert.equal(buildPlayerView(room, "d0").me.pick, 5);
    assert.ok(!JSON.stringify(views()).includes('"d0"'));
    if (phase === "answering") applyHostAction(room, { type: "close" });
  }
});
test("自動振り分け、チーム数の変更、同順位", () => {
  const room = setup(7);
  assert.deepEqual(room.players.map((p) => p.team), [0, 1, 2, 0, 1, 2, 0]);
  applyHostAction(room, { type: "configure", teamCount: 2 });
  assert.ok(room.players.every((p) => p.team < 2));
  applyHostAction(room, { type: "configure", teamCount: 4 });
  room.owners[0] = 1;
  room.owners[1] = 2;
  assert.deepEqual(scoreboard(room).map((s) => s.rank), [1, 1, 3, 3]);
});
test("内蔵の言葉とお題", () => {
  for (const { words } of BOARDS) assert.equal(new Set(words).size, 25);
  assert.ok(new Set(TOPICS).size >= 20);
});

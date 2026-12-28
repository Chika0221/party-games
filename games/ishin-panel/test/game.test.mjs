import assert from "node:assert/strict";
import { test } from "node:test";
import { BOARDS, TOPICS } from "../shared/content.mjs";
import { game, resolveRound, scoreboard } from "../server/game.mjs";

const { createState, hostActions, playerActions, views } = game;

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
  const room = createState();
  for (let i = 0; i < count; i++) playerActions.join(room, { name: `n${i}` }, `d${i}`);
  return room;
}
test("未回答は分母に入れず、全員未回答のチームは挑戦しない", () => {
  const room = setup();
  hostActions.start(room, { topic: "お題" });
  playerActions.answer(room, { roundId: 1, panel: 5 }, "d0");
  playerActions.answer(room, { roundId: 1, panel: 6 }, "d1");
  playerActions.answer(room, { roundId: 1, panel: 7 }, "d1");
  hostActions.close(room, {});
  assert.throws(() => playerActions.answer(room, { roundId: 1, panel: 5 }, "d2"));
  hostActions.reveal(room, {});
  assert.deepEqual(statuses(room.round.result), ["captured", "captured", "none"]);
  assert.equal(room.round.result.teams[0].answered, 1);
  assert.equal(room.owners[7], 1);
});
test("発表前は、他人の選択も票数も送らない", () => {
  const room = setup();
  hostActions.start(room, { topic: "お題" });
  playerActions.answer(room, { roundId: 1, panel: 5 }, "d0");
  const others = () => [views.host(room, new Set(["d0"])), views.projector(room), views.player(room, "d1"), views.player(room, "未登録")];
  for (const phase of ["answering", "closed"]) {
    for (const view of others()) {
      assert.deepEqual(Object.keys(view.round).sort(), ["answeredCount", "id", "number", "result", "topic"]);
      assert.equal(view.round.result, null);
      assert.equal(view.round.answeredCount, 1);
    }
    assert.equal(views.player(room, "d1").me.pick, null);
    assert.equal(views.player(room, "d0").me.pick, 5);
    assert.ok(!JSON.stringify(others()).includes('"d0"'));
    if (phase === "answering") hostActions.close(room, {});
  }
});
test("自動振り分け、チーム数の変更、同順位", () => {
  const room = setup(7);
  assert.deepEqual(room.players.map((p) => p.team), [0, 1, 2, 0, 1, 2, 0]);
  hostActions.configure(room, { teamCount: 2 });
  assert.ok(room.players.every((p) => p.team < 2));
  hostActions.configure(room, { teamCount: 4 });
  room.owners[0] = 1;
  room.owners[1] = 2;
  assert.deepEqual(scoreboard(room).map((s) => s.rank), [1, 1, 3, 3]);
});
test("内蔵の言葉とお題", () => {
  for (const { words } of BOARDS) assert.equal(new Set(words).size, 25);
  assert.ok(new Set(TOPICS).size >= 20);
});
test("外した端末は入り直せるが、前の選択は引き継がない", () => {
  const room = setup();
  hostActions.start(room, { topic: "お題" });
  playerActions.answer(room, { roundId: 1, panel: 5 }, "d0");
  hostActions.close(room);
  hostActions.reveal(room);
  hostActions.remove(room, { playerId: room.players[0].id });
  assert.equal(views.player(room, "d0").me, null);
  playerActions.join(room, { name: "n0" }, "d0");
  assert.equal(views.player(room, "d0").me.pick, null);
  assert.equal(new Set(room.players.map((p) => p.id)).size, 6);
});
test("場面に合わない操作と、おかしな入力は断る", () => {
  const room = setup(2);
  assert.throws(() => hostActions.start(room, { topic: "お題" }), /どのチームにも/);
  assert.throws(() => playerActions.join(room, { name: "別" }, "d0"), /参加済み/);
  for (const name of ["", " ", null, {}, "n0", "あ".repeat(13)]) assert.throws(() => playerActions.join(room, { name }, "x"));
  assert.throws(() => hostActions.reveal(room, {}), { code: "bad_phase" });
  for (const teamCount of [1, 5, "3", 2.5]) assert.throws(() => hostActions.configure(room, { teamCount }));
  hostActions.configure(room, { teamCount: 2 });
  hostActions.start(room, { topic: "お題" });
  for (const panel of [-1, 25, "1", null]) assert.throws(() => playerActions.answer(room, { roundId: 1, panel }, "d0"));
  assert.throws(() => playerActions.answer(room, { roundId: 0, panel: 1 }, "d0"), { code: "bad_phase" });
  assert.throws(() => playerActions.answer(room, { roundId: 1, panel: 1 }, "未登録"), /参加登録/);
  assert.equal(room.round.answers.size, 0);
});

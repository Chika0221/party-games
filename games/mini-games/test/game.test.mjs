import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRooms, serializeRooms } from "party-kit/server";
import { COUNTDOWN_MS, FINAL_REVEAL_MS, GRACE_MS, MAX_PLAYERS } from "../shared/constants.mjs";
import { EVENTS } from "../server/events/index.mjs";
import { game } from "../server/game.mjs";

const { createState, hostActions, playerActions, timers, views } = game;

/** 時計を手で進められる部屋。 */
function setup(...names) {
  let clock = 1_000_000;
  const context = { code: "TEST", now: () => clock, connected: new Set(), projectors: new Set(), notify() {} };
  const room = {
    state: createState(),
    context,
    pass: (ms) => (clock += ms),
    host: (type, payload = {}) => hostActions[type](room.state, payload, context),
    player: (name, type, payload = {}) => playerActions[type](room.state, payload, `id-${name}`, context),
    send: (name, record) => room.player(name, "submit", { roundId: room.state.round.id, record }),
    view: (role, name) =>
      role === "host" ? views.host(room.state, context.connected, context)
        : role === "projector" ? views.projector(room.state, "c", context)
          : views.player(room.state, `id-${name}`, context),
    /** 次のタイマーの時刻まで進めて動かす。 */
    ring(name) {
      clock = Math.max(clock, timers[name].at(room.state, context));
      timers[name].run(room.state, context);
    },
    play(problem) {
      room.host("go");
      room.ring("go");
      if (problem) room.state.round.problem = problem;
    },
  };
  for (const name of names) room.player(name, "join", { name });
  return room;
}

test("種目を続けて、最終結果から同じ参加者でもう一度始められる", () => {
  const room = setup("あき", "はる", "なつ", "ふゆ");
  room.host("start", { events: ["pittari", "renda"] });
  room.player("あき", "ready");
  assert.equal(room.view("host").readyCount, 1);
  room.host("go");
  assert.equal(room.view("player", "あき").leftMs, COUNTDOWN_MS);
  assert.throws(() => room.send("あき", { ms: 10_000 }), { code: "bad_phase" });
  room.ring("go");
  assert.equal(room.state.phase, "play");
  room.pass(12_000);
  room.send("あき", { ms: 10_030 });
  room.send("はる", { ms: 9_970 });
  room.send("なつ", { ms: 11_500 });
  assert.equal(room.view("projector").round.doneCount, 3);
  room.send("ふゆ", null);
  room.host("close");
  // 0.03秒の差は、どちらの側でも同着。
  const rows = room.view("projector").result.rows.map((row) => [row.name, row.rank, row.points, row.text]);
  assert.deepEqual(rows, [["あき", 1, 10, "10.03秒"], ["はる", 1, 10, "9.97秒"], ["なつ", 3, 1, "11.50秒"]]);
  assert.equal(room.view("host").result.absentCount, 1);
  assert.equal(room.view("player", "ふゆ").me.result.points, 0);
  assert.throws(() => room.host("final"), { code: "bad_phase" });
  room.host("standings");
  assert.equal(room.view("player", "なつ").me.rank, 3);
  room.host("next");

  // 最後の種目は2倍。
  assert.equal(room.view("player", "あき").event.double, true);
  room.play();
  room.pass(11_000);
  for (const [name, count] of [["あき", 50], ["はる", 60], ["なつ", 70], ["ふゆ", 80]]) room.send(name, { count });
  room.host("close");
  assert.deepEqual(room.view("projector").result.rows.map((row) => row.points), [20, 14, 8, 2]);
  assert.throws(() => room.host("standings"), { code: "bad_phase" });
  room.host("final");
  assert.deepEqual(room.view("projector").ranking.map((row) => [row.name, row.total]), [["ふゆ", 20], ["はる", 18], ["なつ", 15], ["あき", 12]]);

  // 大画面が1位を出すまで、スマホには順位も合計も届かない。
  assert.deepEqual([room.view("player", "ふゆ").me.rank, room.view("player", "ふゆ").me.total], [null, null]);
  assert.equal(timers.open.at(room.state), room.context.now() + FINAL_REVEAL_MS);
  room.ring("open");
  assert.equal(room.view("player", "ふゆ").me.rank, 1);

  room.host("reset");
  assert.equal(room.state.phase, "lobby");
  assert.equal(room.state.players.length, 4);
  room.host("start", { events: ["iro"] });
  assert.equal(room.view("player", "ふゆ").me.total, 0);
});

test("問題は競技が始まるまで届かず、始まっても出ている人にだけ届く", () => {
  for (const eventId of Object.keys(EVENTS)) {
    const room = setup("あき", "はる");
    room.host("start", { events: [eventId] });
    room.host("go");
    const problem = JSON.stringify(room.state.round.problem);
    const all = () => [room.view("host"), room.view("projector"), room.view("player", "あき"), room.view("player", "とちゅう")];
    for (const view of all()) assert.ok(!JSON.stringify(view).includes(problem));
    room.ring("go");
    room.player("とちゅう", "join", { name: "とちゅう" });
    const [host, projector, player, late] = all();
    assert.equal(JSON.stringify(player.problem), problem);
    for (const view of [host, projector, late]) assert.ok(!JSON.stringify(view).includes(problem));
  }
});

test("締め切るまで、記録は本人にしか届かない", () => {
  const room = setup("あき", "はる");
  room.host("start", { events: ["renda"] });
  room.play();
  room.pass(11_000);
  room.send("あき", { count: 87 });
  for (const view of [room.view("host"), room.view("projector"), room.view("player", "はる")]) {
    assert.ok(!JSON.stringify(view).includes("87"));
  }
  assert.equal(room.view("player", "あき").me.recordText, "87回");
  assert.equal(room.view("player", "あき").problem, null);
  assert.equal(room.view("host").players[0].done, true);
});

test("記録は1回だけ。途中参加と、前の種目の記録は断る", () => {
  const room = setup("あき", "はる");
  room.host("start", { events: ["renda", "suuji"] });
  room.player("せつめい", "join", { name: "せつめい" });
  room.play();
  room.player("とちゅう", "join", { name: "とちゅう" });
  room.pass(11_000);
  room.send("せつめい", { count: 5 });
  room.send("あき", { count: 5 });
  assert.throws(() => room.send("あき", { count: 9 }), { code: "already_sent" });
  room.send("はる", null);
  assert.throws(() => room.send("はる", { count: 9 }), { code: "already_sent" });
  assert.throws(() => room.send("とちゅう", { count: 9 }), /次の種目から/);
  assert.throws(() => room.player("あき", "submit", { roundId: 0, record: { count: 1 } }), { code: "bad_phase" });
  assert.equal(room.view("player", "とちゅう").me.entrant, false);
  room.host("close");
  assert.equal(room.view("player", "とちゅう").me.result.took, false);
  room.host("standings");
  room.host("next");
  room.play();
  assert.equal(room.view("player", "とちゅう").me.entrant, true);
});

test("ありえない記録は断り、正しい記録は受け取る", () => {
  const numbers = Array.from({ length: 16 }, (_, i) => i + 1);
  const cases = {
    pittari: { after: 12_000, good: [{ ms: 9876 }], bad: [{ ms: 13_000 }, { ms: 0 }, { ms: "10000" }, { ms: NaN }, {}] },
    hansha: {
      problem: { delays: [2000, 2000, 2000] },
      after: 9000,
      good: [{ tries: [230.4, -1, 1000] }],
      bad: [{ tries: [50, 200, 200] }, { tries: [200, 200] }, { tries: [200, 200, 1200] }, { tries: "abc" }, {}],
    },
    iro: {
      problem: { shade: false, target: { h: 10, s: 50, l: 50 } },
      after: 5000,
      good: [{ h: 12, s: 50, l: 50 }],
      bad: [{ h: 400, s: 0, l: 0 }, { h: 1.5, s: 0, l: 0 }, { h: 1, s: 1 }],
    },
    suuji: {
      problem: { numbers },
      after: 20_000,
      good: [{ ms: 9000, reached: 16, misses: 2 }, { ms: 19_000, reached: 3, misses: 0 }],
      bad: [{ ms: 900, reached: 16, misses: 0 }, { ms: 5000, reached: 16, misses: 20 }, { ms: 30_000, reached: 16, misses: 0 }, { ms: 9000, reached: 17, misses: 0 }],
    },
    kioku: { after: 30_000, good: [{ length: 5, ms: 14_000, misses: 1 }], bad: [{ length: 9, ms: 5000, misses: 0 }, { length: 1, ms: 5000, misses: 0 }, { length: 99, ms: 29_000, misses: 0 }] },
    renda: { after: 10_100, good: [{ count: 120 }], bad: [{ count: 121 }, { count: 0 }, { count: 3.5 }] },
  };
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(EVENTS).sort());
  for (const [eventId, { problem, after, good, bad }] of Object.entries(cases)) {
    const room = setup("あき", "はる");
    room.host("start", { events: [eventId] });
    room.play(problem);
    room.pass(after);
    for (const record of [...bad, "x", 1, [], undefined]) {
      assert.throws(() => room.send("あき", record), { code: "bad_record" }, `${eventId} ${JSON.stringify(record)}`);
    }
    for (const record of good) {
      room.state.round.records.clear();
      room.send("あき", record);
    }
    room.host("close");
    assert.equal(room.view("projector").result.rows.length, 1);
  }
  // 10秒たつ前に、10秒分の連打は送れない。
  const room = setup("あき", "はる");
  room.host("start", { events: ["renda"] });
  room.play();
  room.pass(5000);
  assert.throws(() => room.send("あき", { count: 60 }), { code: "bad_record" });
});

test("種目ごとの順位の付け方", () => {
  const order = (eventId, records, problem) => records.map((r) => EVENTS[eventId].key(r, problem));
  const rising = (keys) => keys.every((key, i) => i === 0 || keys[i - 1] < key);
  assert.ok(rising(order("pittari", [{ ms: 10_000 }, { ms: 9900 }, { ms: 10_200 }])));
  // 3回のまん中。フライングは1秒として数える。
  assert.ok(rising(order("hansha", [{ tries: [200, 210, 900] }, { tries: [200, -1, 220] }, { tries: [150, -1, -1] }])));
  assert.equal(EVENTS.hansha.text({ tries: [150, -1, -1] }), "1.000秒");
  const target = { h: 10, s: 60, l: 50 };
  assert.ok(rising(order("iro", [target, { h: 20, s: 60, l: 50 }, { h: 190, s: 60, l: 50 }], { target })));
  assert.equal(EVENTS.iro.text(target, { target }), "100.0%");
  assert.ok(rising(order("suuji", [{ ms: 9000, reached: 16 }, { ms: 39_000, reached: 16 }, { ms: 40_000, reached: 15 }, { ms: 40_000, reached: 2 }])));
  assert.ok(rising(order("kioku", [{ length: 7, ms: 29_000 }, { length: 6, ms: 20_000 }, { length: 6, ms: 21_000 }])));
  assert.ok(rising(order("renda", [{ count: 90 }, { count: 89 }])));
});

test("問題の作り方", () => {
  for (let i = 0; i < 100; i++) {
    assert.deepEqual([...EVENTS.suuji.createProblem({}).numbers].sort((a, b) => a - b), Array.from({ length: 16 }, (_, n) => n + 1));
    const shade = EVENTS.iro.createProblem({ shade: true });
    assert.deepEqual([shade.target.h, shade.target.s], [0, 0]);
    assert.equal(EVENTS.iro.parse({ h: 10, s: 0, l: 50 }, { problem: shade }), null);
    const { sequences } = EVENTS.kioku.createProblem({});
    assert.ok(sequences.every((list, n) => list.length === n + 2 && list.every((pad, j) => j < 2 || pad !== list[j - 1] || pad !== list[j - 2])));
  }
});

test("濃さ合わせは競技の前なら替えられ、結果には始めたときの種類が残る", () => {
  const room = setup("あき", "はる");
  room.host("start", { events: ["iro", "renda"] });
  room.host("shade", { on: true });
  room.play();
  assert.equal(room.state.round.problem.shade, true);
  assert.throws(() => room.host("shade", { on: false }), { code: "bad_phase" });
  room.host("close");
  room.host("standings");
  room.host("shade", { on: false });
  assert.equal(room.view("projector").event.shade, true);
});

test("送らない人がいても、時間がくれば自動で締め切る", () => {
  const room = setup("あき", "はる");
  room.host("start", { events: ["pittari"] });
  room.play();
  assert.equal(timers.close.at(room.state), room.context.now() + EVENTS.pittari.limitMs + GRACE_MS);
  room.ring("close");
  assert.equal(room.state.phase, "result");
  assert.equal(room.view("projector").result.rows.length, 0);
  assert.equal(room.view("player", "あき").me.result.rank, null);
  room.host("final");
  assert.equal(room.view("projector").ranking.length, 2);
});

test("やり直すと得点が消え、飛ばすと次の種目が最後になる", () => {
  const room = setup("あき", "はる");
  room.host("start", { events: ["renda", "pittari", "iro"] });
  room.play();
  room.pass(11_000);
  room.send("あき", { count: 5 });
  room.host("close");
  room.host("redo");
  assert.equal(room.state.phase, "intro");
  assert.equal(room.view("player", "あき").me.total, 0);
  room.host("skip");
  assert.equal(room.view("host").event.id, "pittari");
  room.play();
  room.host("close");
  room.host("standings");
  room.host("next");
  room.host("skip");
  assert.equal(room.state.phase, "final");
  room.host("reset");
  room.host("start", { events: ["iro"] });
  room.host("skip");
  assert.equal(room.state.phase, "lobby");
});

test("どの場面で参加者を外しても進行が止まらない", () => {
  const room = setup("あき", "はる", "なつ");
  room.host("start", { events: ["renda", "suuji"] });
  room.player("あき", "ready");
  room.host("remove", { playerId: "id-あき" });
  assert.equal(room.view("host").readyCount, 0);
  room.play();
  room.pass(11_000);
  room.send("はる", { count: 9 });
  room.send("なつ", { count: 5 });
  room.host("remove", { playerId: "id-なつ" });
  assert.deepEqual(room.view("projector").round, { id: 1, entrantCount: 1, doneCount: 1 });
  room.host("close");
  room.host("remove", { playerId: "id-はる" });
  assert.equal(room.view("projector").result.rows.length, 0);
  room.host("standings");
  room.host("next");
  assert.throws(() => room.host("go"), /参加していません/);
  room.host("skip");
  assert.deepEqual(room.view("projector").ranking, []);
  assert.throws(() => room.host("remove", { playerId: "id-はる" }), /見つかりません/);
});

test("参加と開始の決まり", () => {
  const room = setup("あき");
  assert.throws(() => room.player("あき", "join", { name: "べつ" }), /参加済み/);
  assert.throws(() => room.player("x", "join", { name: "あき" }), /同じ名前/);
  for (const name of ["", "  ", null, 1, "あ".repeat(13)]) assert.throws(() => room.player("x", "join", { name }));
  assert.throws(() => room.host("start", { events: ["renda"] }), /2人以上/);
  room.player("はる", "join", { name: "はる" });
  for (const events of [[], ["renda", "renda"], ["toString"], "renda", undefined, [null]]) {
    assert.throws(() => room.host("start", { events }), /種目を選んで/);
  }
  assert.throws(() => room.player("あき", "ready"), { code: "bad_phase" });
  for (const type of ["go", "skip", "close", "redo", "standings", "next", "final", "reset"]) {
    assert.throws(() => room.host(type), { code: "bad_phase" }, type);
  }
  const full = setup(...Array.from({ length: MAX_PLAYERS }, (_, i) => `n${i}`));
  assert.throws(() => full.player("x", "join", { name: "最後" }), /いっぱい/);
  assert.equal(full.view("player", "x").me, null);
});

test("保存して戻しても、競技の続きから進む", () => {
  const room = setup("あき", "はる");
  room.host("start", { events: ["renda"] });
  room.host("go");
  const reload = () => {
    const saved = { code: "ABCD", hostToken: "a".repeat(32), lastActivity: 0, state: room.state };
    const alphabet = "ACDEFGHJKLMNPQRTUVWXY34679";
    saved.code = [...alphabet].slice(0, 4).join("");
    room.state = parseRooms(serializeRooms([saved]))[0].state;
  };
  reload();
  room.pass(60_000);
  // 止まっている間にカウントが過ぎても、競技の時間は減らない。
  timers.go.run(room.state, room.context);
  assert.equal(room.view("player", "あき").leftMs, EVENTS.renda.limitMs);
  room.pass(11_000);
  room.send("あき", { count: 30 });
  reload();
  room.host("close");
  assert.equal(room.view("projector").result.rows[0].name, "あき");
});

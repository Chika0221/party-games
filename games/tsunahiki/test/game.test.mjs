import assert from "node:assert/strict";
import { test } from "node:test";
import { game } from "../server/game.mjs";
import { COUNTDOWN_MS, CROWD_PACE, GRACE_MS, LEG_MS, MAX_PLAYERS, OVERTIME_MS, PACE } from "../shared/constants.mjs";

const TICK_MS = PACE.tickMs;
const { hostActions, playerActions, views, timers, restoreState } = game;

/** 時計を手で進める部屋。 */
function setup(...names) {
  const state = game.createState();
  let time = 1_000_000;
  const info = { code: "TEST", now: () => time, connected: new Set(), projectors: new Set(), notify() {} };
  const room = {
    state, info,
    join(name) {
      playerActions.join(state, { name }, `id-${name}`, info);
      info.connected.add(`id-${name}`);
    },
    host: (type, payload = {}) => hostActions[type](state, payload, info),
    team: (name) => state.players.find((p) => p.name === name).team,
    elapsed: () => time - state.leg.startAt,
    /** 時間を進め、その間のタイマーを動かす。 */
    pass(ms) {
      const end = time + ms;
      for (let at = timers.tick.at(state); at !== null && at <= end; at = timers.tick.at(state)) {
        time = Math.max(time, at);
        timers.tick.run(state, info);
      }
      time = end;
    },
    /** 「はじめ！」から t まで進める。 */
    until: (t) => room.pass(t - room.elapsed()),
    pull(name, report, legId = state.leg?.id) {
      const given = { t: room.elapsed(), n: 0, b: 0, g: 0, h: 0, ...report };
      assert.throws(() => playerActions.pull(state, { legId, ...given }, `id-${name}`, info), { code: "received" });
    },
    player: (name) => views.player(state, `id-${name}`, info),
    screen: () => views.projector(state, "c", info),
    admin: () => views.host(state, info.connected, info),
  };
  names.forEach(room.join);
  return room;
}

/** 赤組だけが引いて、線まで届かせる。 */
function redWins(room) {
  for (let t = 1000; room.state.phase === "playing"; t += 1000) {
    room.until(t);
    if (room.state.phase === "playing") room.pull("あか", { n: 10 });
  }
}

test("2本先取で優勝し、同じ参加者でもう一度遊べる", () => {
  const room = setup("あか", "しろ");
  assert.deepEqual([room.team("あか"), room.team("しろ")], ["red", "white"]);
  room.host("start");
  assert.equal(room.screen().leg.elapsed, -COUNTDOWN_MS);
  redWins(room);
  const { result, score, legNo, champion } = room.screen();
  assert.equal(result.winner, "red");
  assert.equal(result.crossed, true);
  assert.deepEqual([score, legNo, champion], [{ red: 1, white: 0 }, 1, null]);
  assert.throws(() => room.host("finish"), /決まっていません/);
  room.host("start");
  assert.equal(room.screen().legNo, 2);
  redWins(room);
  assert.equal(room.screen().champion, "red");
  assert.throws(() => room.host("start"), { code: "bad_phase" });
  room.host("finish");
  assert.equal(room.screen().phase, "final");
  room.host("again");
  assert.deepEqual([room.state.phase, room.state.players.length, room.state.score], ["lobby", 2, { red: 0, white: 0 }]);
});

test("1本だけの試合は1本で終わる", () => {
  const room = setup("あか", "しろ");
  room.host("setTarget", { target: 1 });
  room.host("start");
  redWins(room);
  assert.equal(room.screen().champion, "red");
  assert.throws(() => room.host("setTarget", { target: 2 }), { code: "bad_phase" });
});

test("時間切れは、最後の連打を待ってから、引いている組の勝ちにする", () => {
  const room = setup("あか", "しろ");
  room.host("start");
  room.until(LEG_MS + 100);
  room.pull("しろ", { t: LEG_MS, n: 3 });
  room.pass(GRACE_MS + TICK_MS);
  const { result } = room.screen();
  assert.deepEqual([result.winner, result.crossed, result.teams.white.pace], ["white", false, 0.1]);
  assert.deepEqual(room.player("しろ").me, { name: "しろ", team: "white", taps: 3, beat: 0 });
});

test("中央なら延長を1回だけ行い、それでも同じなら引き分けで同じ本をやり直す", () => {
  const room = setup("あか", "しろ");
  room.host("start");
  room.until(5000);
  room.pull("あか", { n: 5 });
  room.pull("しろ", { n: 5 });
  room.until(LEG_MS + GRACE_MS + TICK_MS);
  const { leg } = room.screen();
  assert.deepEqual([leg.overtime, leg.duration, leg.braces], [true, OVERTIME_MS, []]);
  room.until(OVERTIME_MS + GRACE_MS + TICK_MS);
  const view = room.screen();
  assert.deepEqual([view.phase, view.result.winner, view.score, view.legNo], ["result", null, { red: 0, white: 0 }, 1]);
  assert.equal(room.player("あか").me.taps, 5);
  room.host("start");
  assert.equal(room.screen().legNo, 1);
});

test("力はつながっている人の平均なので、人数の差で決まらない", () => {
  const room = setup("a", "b", "c", "d", "e");
  assert.deepEqual(room.state.players.map((p) => p.team), ["red", "white", "red", "white", "red"]);
  room.host("start");
  room.until(1000);
  for (const name of ["a", "b", "c", "d", "e"]) room.pull(name, { n: 6 });
  room.pass(TICK_MS);
  assert.equal(room.state.leg.pos, 0);
  // 切れた人は平均に入れない。
  room.info.connected.delete("id-a");
  room.info.connected.delete("id-c");
  room.until(2000);
  for (const name of ["b", "d", "e"]) room.pull(name, { n: 6 });
  room.pass(TICK_MS);
  assert.equal(room.state.leg.pos, 0);
});

test("合図ぴったりは3倍になり、ありえない数は切り詰める", () => {
  const room = setup("あか", "しろ");
  room.host("start");
  const { beats } = room.state.leg;
  assert.equal(beats[0], 2000);
  room.until(1000);
  room.pull("あか", { n: 999, b: 999 });
  assert.equal(room.state.leg.pending.red.open, 10); // 掛け声の前に「ぴったり」はない
  room.until(beats[0] + 400);
  room.pull("あか", { n: 0, b: 999 });
  assert.equal(room.state.leg.pending.red.open, 30);
  assert.equal(room.state.leg.members.get("id-あか").beat, 10);
  // 同じ時刻、先の時刻、古い時刻、数でない値。
  room.pull("あか", { n: 5 });
  room.pull("しろ", { t: room.elapsed() + 1000, n: 5 });
  assert.equal(room.state.leg.members.get("id-あか").taps, 20);
  assert.equal(room.state.leg.members.has("id-しろ"), false);
  const { id } = room.state.leg;
  for (const bad of ["5", NaN, null, undefined]) {
    assert.throws(() => playerActions.pull(room.state, { legId: id, t: 2500, n: bad, b: 0, g: 0, h: 0 }, "id-しろ", room.info), { code: "bad_request" });
  }
  room.pull("しろ", { t: -5, n: -10 });
  assert.equal(room.state.leg.pending.white.open, 0);
});

test("ふんばれの間は、長押しした人の割合だけ相手の引きを減らす", () => {
  const room = setup("赤1", "白1", "赤2", "白2");
  room.host("start");
  const [brace] = room.state.leg.braces;
  room.until(brace);
  for (const name of ["赤1", "赤2", "白1", "白2"]) room.pull(name, {});
  room.until(brace + 1000);
  room.pull("白1", { h: 99_999 });
  room.pull("赤1", { g: 8 });
  room.pull("赤2", { g: 8, h: 1000 });
  room.pass(TICK_MS);
  assert.equal(room.state.leg.hold.white, 0.5);
  assert.equal(room.state.leg.pos, 4);
  // 連打しながらの長押しは、残りの時間だけになる。
  assert.ok(room.state.leg.members.get("id-赤2").hold <= 0.3);
});

test("練習では綱も得点も動かず、終わると始める前に戻る", () => {
  const room = setup("あか", "しろ");
  room.host("practice");
  room.until(1000);
  room.pull("あか", { n: 10 });
  room.pass(TICK_MS);
  assert.equal(room.screen().leg.pos, 0);
  room.until(LEG_MS + GRACE_MS + TICK_MS);
  assert.deepEqual([room.state.phase, room.state.score], ["lobby", { red: 0, white: 0 }]);
  room.host("practice");
  room.host("cancel");
  assert.equal(room.state.phase, "lobby");
});

test("組分け、移動、混ぜ直し、途中参加", () => {
  const room = setup("a", "b", "c", "d", "e");
  room.host("move", { playerId: "id-a" });
  assert.equal(room.team("a"), "white");
  room.host("shuffle");
  const reds = room.state.players.filter((p) => p.team === "red").length;
  assert.equal(reds, 3);
  room.host("start");
  assert.throws(() => room.host("move", { playerId: "id-a" }), { code: "bad_phase" });
  assert.throws(() => room.host("shuffle"), { code: "bad_phase" });
  room.join("途中");
  assert.equal(room.team("途中"), "white");
});

test("片方の組が空になっても、1本は進み、次の前に移せる", () => {
  const room = setup("あか", "しろ", "あか2");
  room.host("start");
  room.until(1000);
  room.pull("しろ", { n: 5 });
  room.host("remove", { playerId: "id-しろ" });
  room.until(LEG_MS + GRACE_MS + TICK_MS);
  assert.equal(room.state.phase, "result");
  assert.throws(() => room.host("start"), /白組に、つながっている人がいません/);
  room.host("move", { playerId: "id-あか2" });
  room.host("start");
  assert.equal(room.state.phase, "playing");
});

test("試合中に止まったら、得点を残してその1本をやり直す", () => {
  const room = setup("あか", "しろ");
  room.host("start");
  redWins(room);
  room.host("start");
  room.until(3000);
  const saved = restoreState(structuredClone(room.state));
  assert.deepEqual([saved.phase, saved.leg, saved.score, saved.interrupted], ["ready", null, { red: 1, white: 0 }, true]);
  hostActions.start(saved, {}, room.info);
  assert.deepEqual([saved.phase, saved.interrupted], ["playing", false]);
  assert.throws(() => restoreState({}));
});

test("参加者には、ほかの人の名前や個人の回数が届かない。引き合う間の内容は小さい", () => {
  const room = setup("あか", "しろ", "ひみつの人");
  room.host("start");
  room.until(1000);
  room.pull("ひみつの人", { n: 7 });
  room.pass(TICK_MS);
  const view = JSON.stringify(room.player("あか"));
  assert.ok(!view.includes("ひみつの人") && !view.includes("id-"));
  assert.ok(view.length < 500, `${view.length}`);
  for (const text of [JSON.stringify(room.screen()), JSON.stringify(room.admin())]) assert.ok(!text.includes("members"));
  room.until(LEG_MS + GRACE_MS + TICK_MS);
  for (const v of [room.player("あか"), room.screen(), room.admin()]) assert.ok(!("members" in v.result));
});

test("大人数では、送る間隔と綱を進める間隔を延ばす", () => {
  const room = setup(...Array.from({ length: 21 }, (_, i) => `n${i}`));
  room.host("start");
  assert.equal(room.player("n0").leg.reportMs, CROWD_PACE.reportMs);
  assert.equal(room.state.leg.tickMs, CROWD_PACE.tickMs);
});

test("参加の決まりと、場面に合わない操作", () => {
  const room = setup("あき");
  const join = (name, id = "x") => playerActions.join(room.state, { name }, id, room.info);
  assert.throws(() => join("べつ", "id-あき"), /参加済み/);
  assert.throws(() => join("あき"), /同じ名前/);
  for (const name of ["", "  ", null, 1, "あ".repeat(13)]) assert.throws(() => join(name));
  assert.throws(() => room.host("start"), /白組/);
  assert.throws(() => room.host("cancel"), { code: "bad_phase" });
  assert.throws(() => room.host("remove", { playerId: "?" }), /見つかりません/);
  assert.throws(() => playerActions.pull(room.state, { legId: 1 }, "id-あき", room.info), { code: "bad_phase" });
  assert.throws(() => playerActions.pull(room.state, { legId: 1 }, "x", room.info), /見つかりません/);
  assert.throws(() => setup().host("practice"), /参加していません/);
  const full = setup(...Array.from({ length: MAX_PLAYERS }, (_, i) => `n${i}`));
  assert.throws(() => full.join("最後"), /いっぱい/);
});

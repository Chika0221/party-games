/** ゲームの決まり。通信のことは知らない。 */
import { GameError } from "party-kit/server";
import {
  BEAT_POWER, CENTER, COUNTDOWN_MS, CROWD, CROWD_PACE, GRACE_MS, LEG_MS, LINE, MAX_PLAYERS, NAME_MAX, PACE, TAPS_PER_SECOND,
  TEAM_NAMES, TEAMS,
} from "../shared/constants.mjs";
import { beatsBetween, braceBetween, makeSchedule, tapLimit } from "../shared/rhythm.mjs";

/** これより遅れて届いた連打は数えない。 */
const LATE_MS = 3000;
/** 端末の時計の読みは必ず少し遅れるので、サーバーより先の時刻はほとんどありえない。 */
const EARLY_MS = 200;
/** 長押しの知らせが途切れたら、離したとみなすまでの時間。 */
const HOLD_STALE_MS = 1500;
/** 連打を受け取った印。毎秒何十回も投げるので、作り置きして使い回す。 */
const RECEIVED = new GameError("受け取りました", "received");

const fail = (message, code) => {
  throw new GameError(message, code);
};

function requirePhase(state, ...phases) {
  if (!phases.includes(state.phase)) fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
}

function parseName(value) {
  if (typeof value !== "string" || value.length > NAME_MAX * 4) fail(`ニックネームは${NAME_MAX}文字までです`);
  const text = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  if (!text) fail("ニックネームを入力してください");
  if ([...text].length > NAME_MAX) fail(`ニックネームは${NAME_MAX}文字までです`);
  return text;
}

const perTeam = (make) => ({ red: make("red"), white: make("white") });
const membersOf = (state, team) => state.players.filter((p) => p.team === team);
const findPlayer = (state, id) => state.players.find((p) => p.id === id) ?? fail("参加者が見つかりません");
const smallerTeam = (state) => (membersOf(state, "white").length < membersOf(state, "red").length ? "white" : "red");

const createState = () => ({
  phase: "lobby",
  /** id は端末の公開ID。 */
  players: [],
  target: 2,
  score: { red: 0, white: 0 },
  /** 引き合っている1本。 */
  leg: null,
  /** 直前の1本の結果。 */
  result: null,
  lastLegId: 0,
  practiced: false,
  /** 途中で止まった1本を、やり直すところか。 */
  interrupted: false,
});

// ---- 1本の進み方 -----------------------------------------------------------

function beginLeg(state, now, { kind = "match", overtime = false, members = new Map(), pos = 0 } = {}) {
  state.lastLegId++;
  const pace = state.players.length > CROWD ? CROWD_PACE : PACE;
  state.leg = {
    id: state.lastLegId,
    kind,
    overtime,
    ...makeSchedule({ overtime }),
    ...pace,
    startAt: now + COUNTDOWN_MS,
    tickAt: now + pace.tickMs,
    /** 1人あたりの力の差の合計。正なら赤組が引いている。 */
    pos,
    /** 参加者の id → 数えた分。taps と beat は結果に使い、残りは不正な数を切り詰めるのに使う。 */
    members,
    pending: emptyPending(),
    hold: { red: 0, white: 0 },
  };
  state.phase = "playing";
  state.result = null;
  state.interrupted = false;
}

/** まだ綱に加えていない力。open は普通の引き、braced は「ふんばれ！」の間の引き。 */
const emptyPending = () => perTeam(() => ({ open: 0, braced: 0 }));

const newMember = () => ({ taps: 0, beat: 0, legTaps: 0, legBeat: 0, t: 0, hold: 0 });

function startMatch(state, { now, connected }) {
  for (const team of TEAMS) {
    if (!membersOf(state, team).some((p) => connected.has(p.id))) {
      fail(`${TEAM_NAMES[team]}に、つながっている人がいません。参加者を移してください`);
    }
  }
  beginLeg(state, now());
}

/** 届いた分を綱に加え、勝負がついたかを見る。 */
function tick(state, { now, connected }) {
  const { leg } = state;
  const elapsed = now() - leg.startAt;
  const online = perTeam((team) => membersOf(state, team).filter((p) => connected.has(p.id)));
  const count = perTeam((team) => Math.max(1, online[team].length));

  const holdOf = ({ id }) => {
    const member = leg.members.get(id);
    return member && elapsed - member.t < HOLD_STALE_MS ? member.hold : 0;
  };
  leg.hold = perTeam((team) => online[team].reduce((sum, p) => sum + holdOf(p), 0) / count[team]);
  const pull = (team, other) =>
    (leg.pending[team].open + leg.pending[team].braced * (1 - leg.hold[other])) / count[team];
  // 練習では綱を動かさない。
  if (leg.kind === "match") leg.pos += pull("red", "white") - pull("white", "red");
  leg.pending = emptyPending();
  leg.tickAt = now() + leg.tickMs;

  const crossed = Math.abs(leg.pos) >= LINE;
  if (!crossed && elapsed < leg.duration + GRACE_MS) return;
  if (leg.kind === "practice") {
    state.phase = "lobby";
    state.leg = null;
    return;
  }
  const centered = Math.abs(leg.pos) < CENTER;
  if (centered && !leg.overtime) {
    const members = new Map([...leg.members].map(([id, { taps, beat }]) => [id, { ...newMember(), taps, beat }]));
    beginLeg(state, now(), { overtime: true, members });
    return;
  }
  settle(state, { winner: centered ? null : leg.pos > 0 ? "red" : "white", crossed, count, elapsed });
}

function settle(state, { winner, crossed, count, elapsed }) {
  const { leg } = state;
  const seconds = (Math.min(elapsed, leg.duration) + (leg.overtime ? LEG_MS : 0)) / 1000;
  const teams = perTeam((team) => {
    const rows = membersOf(state, team).map((p) => ({ name: p.name, taps: 0, beat: 0, ...leg.members.get(p.id) }));
    const taps = rows.reduce((sum, row) => sum + row.taps, 0);
    const beat = rows.reduce((sum, row) => sum + row.beat, 0);
    // ぴったりの回数が同じなら、むだ打ちの少ない人を選ぶ。
    const [best] = rows.filter((row) => row.beat > 0).sort((a, b) => b.beat - a.beat || a.taps - b.taps);
    return {
      pace: Math.round((taps / count[team] / seconds) * 10) / 10,
      rate: taps ? Math.round((beat / taps) * 100) : 0,
      best: best ? { name: best.name, beat: best.beat } : null,
    };
  });
  const mine = [...leg.members].map(([id, { taps, beat }]) => [id, { taps, beat }]);
  state.result = { winner, crossed, overtime: leg.overtime, pos: position(leg), teams, members: new Map(mine) };
  if (winner) state.score[winner]++;
  state.phase = "result";
  state.leg = null;
}

/** 画面に送る印の位置。 */
const position = (leg) => Math.round(Math.min(1, Math.max(-1, leg.pos / LINE)) * 1000) / 1000;

const champion = ({ score, target }) => TEAMS.find((team) => score[team] >= target) ?? null;

/** 途中の1本を捨てて、始める前に戻す。 */
function cancelLeg(state) {
  state.phase = state.leg?.kind === "practice" ? "lobby" : "ready";
  state.interrupted = state.phase === "ready";
  state.leg = null;
}

function toLobby(state) {
  Object.assign(state, { phase: "lobby", leg: null, result: null, score: { red: 0, white: 0 }, interrupted: false });
}

// ---- 操作 -----------------------------------------------------------------

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.id === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseName(name);
    if (state.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    state.players.push({ id: deviceId, name: text, team: smallerTeam(state) });
  },

  /**
   * 連打のまとめ。1人が毎秒2回送るので、受けるたびに全員へ配ると、人数の2乗で送信が増える。
   * party-kit は例外が出た操作を配信しないので、受け取ったあと "received" で終える。綱には次の tick で加わる。
   */
  pull(state, { legId, ...given }, deviceId, { now }) {
    const player = findPlayer(state, deviceId);
    const { leg } = state;
    if (state.phase !== "playing" || leg.id !== legId) fail("この1本は終わりました", "bad_phase");
    const [t, n, b, g, h] = ["t", "n", "b", "g", "h"].map((key) =>
      Number.isFinite(given[key]) ? Math.max(0, Math.floor(given[key])) : fail("正しく送信できませんでした"));
    const member = leg.members.get(deviceId) ?? newMember();
    const elapsed = now() - leg.startAt;
    if (t > member.t && t <= leg.duration && t <= elapsed + EARLY_MS && t >= elapsed - LATE_MS) {
      count(leg, member, player.team, { t, n, b, g, h });
      leg.members.set(deviceId, member);
    }
    throw RECEIVED;
  },
};

/** 予定表と時間からありえる量に切り詰めて数える。 */
function count(leg, member, team, { t, n, b, g, h }) {
  const from = member.t;
  const limit = Math.max(0, Math.min(tapLimit(t - from), tapLimit(t) - member.legTaps));
  const beat = Math.max(0, Math.min(
    b, limit, beatsBetween(leg, from, t) * TAPS_PER_SECOND, beatsBetween(leg, 0, t) * TAPS_PER_SECOND - member.legBeat,
  ));
  const braceMs = braceBetween(leg, from, t);
  const braced = Math.min(g, limit - beat, tapLimit(braceMs));
  const open = Math.min(n, limit - beat - braced);
  // 連打に使った時間は、長押しできない。
  const held = Math.max(0, Math.min(h, braceMs - Math.max(0, braced - 1) * (1000 / TAPS_PER_SECOND)));

  const taps = open + beat + braced;
  member.taps += taps;
  member.legTaps += taps;
  member.beat += beat;
  member.legBeat += beat;
  member.hold = braceMs > 0 ? held / braceMs : 0;
  member.t = t;
  leg.pending[team].open += open + beat * BEAT_POWER;
  leg.pending[team].braced += braced;
}

const hostActions = {
  setTarget(state, { target }) {
    requirePhase(state, "lobby");
    if (target !== 1 && target !== 2) fail("本数を選んでください");
    state.target = target;
  },

  shuffle(state) {
    requirePhase(state, "lobby");
    const order = state.players.map((player) => ({ player, key: Math.random() })).sort((a, b) => a.key - b.key);
    order.forEach(({ player }, i) => (player.team = TEAMS[i % 2]));
  },

  /** 1本ごとの間にも移せる。片方の組が抜けて続けられなくなるのを防ぐ。 */
  move(state, { playerId }) {
    requirePhase(state, "lobby", "ready", "result");
    const player = findPlayer(state, playerId);
    player.team = player.team === "red" ? "white" : "red";
  },

  remove(state, { playerId }) {
    findPlayer(state, playerId);
    state.players = state.players.filter((p) => p.id !== playerId);
    state.leg?.members.delete(playerId);
  },

  practice(state, _payload, { now }) {
    requirePhase(state, "lobby");
    if (state.players.length === 0) fail("まだ誰も参加していません");
    beginLeg(state, now(), { kind: "practice" });
    state.practiced = true;
  },

  /** 試合か、次の1本を始める。 */
  start(state, _payload, info) {
    requirePhase(state, "lobby", "ready", "result");
    if (champion(state)) fail("優勝が決まっています", "bad_phase");
    startMatch(state, info);
  },

  /** 練習を終える。試合中なら、その1本をやり直す。 */
  cancel(state) {
    requirePhase(state, "playing");
    cancelLeg(state);
  },

  finish(state) {
    requirePhase(state, "result");
    if (!champion(state)) fail("まだ優勝は決まっていません");
    state.phase = "final";
  },

  /** 同じ参加者のまま、始める前に戻す。 */
  again(state) {
    toLobby(state);
  },
};

// ---- 画面に送る内容 ----------------------------------------------------------

function publicLeg(leg, now) {
  const { id, kind, overtime, duration, beats, braces, reportMs, hold } = leg;
  const round = (value) => Math.round(value * 100) / 100;
  return {
    id, kind, overtime, duration, beats, braces, reportMs,
    elapsed: now - leg.startAt,
    pos: position(leg),
    hold: perTeam((team) => round(hold[team])),
  };
}

function publicResult({ winner, crossed, overtime, pos, teams }) {
  return { winner, crossed, overtime, pos, teams };
}

function publicView(state, { now }) {
  const { phase, target, score, leg, result } = state;
  const played = score.red + score.white;
  return {
    phase, target, score,
    legNo: phase === "result" && result.winner ? played : played + 1,
    champion: phase === "result" || phase === "final" ? champion(state) : null,
    leg: leg && publicLeg(leg, now()),
    result: phase === "result" ? publicResult(result) : null,
  };
}

const views = {
  host: (state, connected, info) => ({
    ...publicView(state, info),
    practiced: state.practiced,
    interrupted: state.interrupted,
    players: state.players.map(({ id, name, team }) => ({ id, name, team, online: connected.has(id) })),
  }),
  projector: (state, _connectionId, info) => ({
    ...publicView(state, info),
    interrupted: state.interrupted,
    players: state.players.map(({ id, name, team }) => ({ id, name, team })),
  }),
  /** 引き合う間は毎秒4回、全員に届くので、名簿を入れない。 */
  player(state, deviceId, info) {
    const me = state.players.find((p) => p.id === deviceId);
    const { taps = 0, beat = 0 } = (state.phase === "result" && state.result.members.get(deviceId)) || {};
    return { ...publicView(state, info), me: me ? { name: me.name, team: me.team, taps, beat } : null };
  },
};

const timers = {
  tick: {
    at: (state) => (state.phase === "playing" ? state.leg.tickAt : null),
    run: tick,
  },
};

/** 途中で止まった1本は、届いていない連打があるので、続けずにやり直す。 */
function restoreState(saved) {
  if (!Array.isArray(saved?.players) || !saved.score) throw new Error("形が正しくありません");
  if (saved.phase === "playing") cancelLeg(saved);
  return saved;
}

export const game = { createState, hostActions, playerActions, views, timers, restoreState };

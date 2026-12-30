/** ゲームの決まり。通信のことは知らない。 */
import { GameError } from "party-kit/server";
import {
  FIRST_INTRO_MS, HURRY_MS, INTRO_MS, LIMIT_MAX, LIMIT_MIN, MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, PICK_MS,
  RESUME_MS, ROUNDS_DEFAULT, ROUNDS_MAX, ROUNDS_MIN, SECOND_POINTS, TWISTS, TWO_MAX_PLAYERS, WIN_POINTS,
} from "../shared/constants.mjs";
import { makeHighlights } from "./highlights.mjs";

const PHASES = ["lobby", "intro", "pick", "reveal", "result", "final"];
/** 時間で次へ進む場面。 */
const TIMED = ["intro", "pick", "reveal"];

const fail = (message, code) => {
  throw new GameError(message, code);
};

function requirePhase(state, ...phases) {
  if (!phases.includes(state.phase)) fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
}

function requireRound(state, roundId) {
  if (state.round?.id !== roundId) fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
}

function parseText(value, max, label) {
  if (typeof value !== "string" || value.length > max * 4) fail(`${label}は${max}文字までです`);
  const text = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  if (!text) fail(`${label}を入力してください`);
  if ([...text].length > max) fail(`${label}は${max}文字までです`);
  return text;
}

const createState = () => ({
  phase: "lobby",
  /** deviceId は端末の公開ID。id は参加登録ごとの番号で、外した人が入り直すと変わる。 */
  players: [],
  lastPlayerId: 0,
  totalRounds: ROUNDS_DEFAULT,
  twists: true,
  /** 次の勝者に足す点。 */
  carry: 0,
  round: null,
  lastRoundId: 0,
  /** 終わった回。振り返りと、決まりの選び方に使う。 */
  history: [],
  /** 次に自動で進む時刻。進まない場面では null。 */
  dueAt: null,
  /** サーバーを起動し直して、誰かが戻るのを待っている間だけ true。 */
  paused: false,
});

/* ---- 回の始まり ---- */

/** 人数の半分を目安にする。2つ選ぶ回は札が2倍出るので、広くする。 */
export function limitFor(count, twist) {
  const limit = twist === "two" ? Math.ceil(count * 0.8) + 2 : Math.ceil(count / 2);
  return Math.min(LIMIT_MAX, Math.max(LIMIT_MIN, limit));
}

/** 前の回に勝った数。勝者がいなければ null。 */
const lastWinNumber = (state) => state.history.at(-1)?.winner?.number ?? null;

/** その回の決まり。使った回数の少ないものから選び、続けて同じものは出さない。 */
export function pickTwist(state, number, count, random = Math.random) {
  if (!state.twists || number === 1) return "normal";
  if (number === state.totalRounds) return "double";
  const banned = lastWinNumber(state);
  const usable = ["reverse", "ban", "two"].filter((twist) =>
    twist === "ban" ? banned !== null && banned <= limitFor(count, "ban") : twist !== "two" || count <= TWO_MAX_PLAYERS);
  // 7回以上のときと、選べる決まりが少ないときは、いつもの決まりも混ぜる。
  if (state.totalRounds >= 7 || usable.length < 2) usable.push("normal");
  const used = state.history.slice(1).map((past) => past.twist);
  const fresh = usable.filter((twist) => twist !== used.at(-1));
  const pool = fresh.length > 0 ? fresh : usable;
  const times = (twist) => used.filter((past) => past === twist).length;
  const least = Math.min(...pool.map(times));
  const choices = pool.filter((twist) => times(twist) === least);
  return choices[Math.floor(random() * choices.length)];
}

/** いまつながっている参加者。 */
const onlinePlayers = (state, connected) => state.players.filter((p) => connected.has(p.deviceId));

function startRound(state, context) {
  const number = (state.round?.number ?? 0) + 1;
  // 全員が切れているときは、登録した人数で考える。
  const count = onlinePlayers(state, context.connected).length || state.players.length;
  const twist = pickTwist(state, number, count);
  state.round = {
    id: ++state.lastRoundId,
    number,
    twist,
    limit: limitFor(count, twist),
    banned: twist === "ban" ? lastWinNumber(state) : null,
    /** 参加者の id → 選んだ数。 */
    picks: new Map(),
    /** 締め切ったときの選んだ人。あとで人を外しても、開票の途中で札が変わらないようにする。 */
    entries: null,
    opened: 0,
    outcome: null,
  };
  state.phase = "intro";
  state.dueAt = context.now() + (number === 1 ? FIRST_INTRO_MS : INTRO_MS);
}

/* ---- 開票 ---- */

const picksPerPlayer = (round) => (round.twist === "two" ? 2 : 1);

/** めくる順。勝ちに遠い数からめくり、最後に一番強い数が残る。 */
function openOrder({ limit, twist, banned }) {
  const numbers = Array.from({ length: limit }, (_, i) => i + 1).filter((n) => n !== banned);
  return twist === "reverse" ? numbers : numbers.reverse();
}

const holdersOf = (round, number) => round.entries.filter((entry) => entry.numbers.includes(number));

/** めくった札だけで決めた順位。1人につき、いちばん強い数だけを数える。 */
function rankOpened(round) {
  const ranking = [];
  for (const number of openOrder(round).slice(0, round.opened).reverse()) {
    const holders = holdersOf(round, number);
    if (holders.length === 1 && !ranking.some((r) => r.id === holders[0].id)) {
      ranking.push({ id: holders[0].id, name: holders[0].name, number });
    }
  }
  return ranking;
}

/** 次の札までの間。終わりに近いほどためて、だれもいない札は早く送る。 */
function pauseAfter(round) {
  const order = openOrder(round);
  const rest = order.length - round.opened;
  if (rest === 0) return 2400;
  const taken = holdersOf(round, order[round.opened - 1]).length > 0;
  if (rest < 5) return taken ? 2100 : 1000;
  return taken ? 1400 : 550;
}

function closePick(state, context) {
  const { round } = state;
  round.entries = state.players
    .filter((p) => round.picks.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, numbers: round.picks.get(p.id) }));
  if (round.entries.length <= 1) {
    finishRound(state);
    return;
  }
  state.phase = "reveal";
  state.dueAt = context.now() + 1800;
}

function openCard(state, context) {
  const { round } = state;
  if (round.opened >= openOrder(round).length) {
    finishRound(state);
    return;
  }
  round.opened += 1;
  state.dueAt = context.now() + pauseAfter(round);
}

const prizes = (state, round) => {
  const times = round.twist === "double" ? 2 : 1;
  return { win: WIN_POINTS * times + state.carry, second: SECOND_POINTS * times };
};

function finishRound(state) {
  const { round } = state;
  const isVoid = round.entries.length <= 1;
  const [first, second] = isVoid ? [] : rankOpened(round);
  const prize = prizes(state, round);
  const award = (placed, points) => {
    if (!placed) return null;
    const player = state.players.find((p) => p.id === placed.id);
    if (player) player.score += points;
    return { ...placed, points };
  };
  const winner = award(first, prize.win);
  // 無効の回では、持ち越しは増えも減りもしない。
  const carried = state.carry;
  if (winner) state.carry = 0;
  else if (!isVoid) state.carry += WIN_POINTS;
  round.outcome = {
    void: isVoid,
    entryCount: round.entries.length,
    winner,
    second: award(second, prize.second),
    carry: state.carry,
    carried,
  };
  state.history.push({ number: round.number, twist: round.twist, void: isVoid, winner, entries: round.entries });
  state.phase = "result";
  state.dueAt = null;
}

/** 時間が来たとき、または司会者が早送りしたときに、1つ先へ進める。 */
function advance(state, context) {
  if (state.phase === "intro") {
    state.phase = "pick";
    state.dueAt = context.now() + PICK_MS;
  } else if (state.phase === "pick") {
    closePick(state, context);
  } else if (state.phase === "reveal") {
    openCard(state, context);
  }
}

/** つながっている全員が選び終えたら、残り時間を縮める。 */
function hurryIfReady(state, context) {
  if (state.phase !== "pick" || state.paused) return;
  const need = picksPerPlayer(state.round);
  const online = onlinePlayers(state, context.connected);
  if (online.length === 0 || !online.every((p) => state.round.picks.get(p.id)?.length === need)) return;
  state.dueAt = Math.min(state.dueAt, context.now() + HURRY_MS);
}

/* ---- 操作 ---- */

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.deviceId === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseText(name, NAME_MAX, "ニックネーム");
    if (state.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    state.players.push({ id: `p${++state.lastPlayerId}`, deviceId, name: text, score: 0 });
  },

  /** 選んだ数をまとめて送る。締め切りまで何度でも変えられる。 */
  pick(state, { roundId, numbers }, deviceId, context) {
    const player = state.players.find((p) => p.deviceId === deviceId) ?? fail("先に参加登録をしてください");
    // 通信が遅れて、次の回に前の回の数が入るのを防ぐ。
    if (state.phase !== "pick" || state.round.id !== roundId) fail("締め切りました", "bad_phase");
    const { limit, banned } = state.round;
    const max = picksPerPlayer(state.round);
    if (!Array.isArray(numbers) || numbers.length < 1 || numbers.length > max) fail(`数は${max}つまで選べます`);
    if (!numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= limit)) fail(`1から${limit}までの数を選んでください`);
    if (numbers.includes(banned)) fail(`${banned}は、この回では使えません`);
    if (new Set(numbers).size !== numbers.length) fail("同じ数は選べません");
    state.round.picks.set(player.id, [...numbers].sort((a, b) => a - b));
    hurryIfReady(state, context);
  },
};

const isRounds = (value) => Number.isInteger(value) && value >= ROUNDS_MIN && value <= ROUNDS_MAX;

const hostActions = {
  configure(state, { twists }) {
    requirePhase(state, "lobby");
    if (typeof twists !== "boolean") fail("選べない値です");
    state.twists = twists;
  },

  /** 途中でも変えられる。最後の回は得点2倍で終わっているので、そのあとは増やせない。 */
  set_rounds(state, { totalRounds }) {
    requirePhase(state, "lobby", "result");
    const done = state.round?.number ?? 0;
    if (done >= state.totalRounds) fail("最後の回は終わりました");
    const min = Math.max(ROUNDS_MIN, done + 1);
    if (!isRounds(totalRounds) || totalRounds < min) fail(`回数は${min}〜${ROUNDS_MAX}回にしてください`);
    state.totalRounds = totalRounds;
  },

  start(state, _payload, context) {
    requirePhase(state, "lobby");
    if (state.players.length < MIN_PLAYERS) fail(`${MIN_PLAYERS}人から始められます`);
    startRound(state, context);
  },

  /** 早送り。自動で進むのと重なったら、もう進んでいるので何もしない。 */
  skip(state, { roundId, phase, opened }, context) {
    requirePhase(state, ...TIMED, "result");
    requireRound(state, roundId);
    if (state.phase !== phase || state.round.opened !== opened) return;
    state.paused = false;
    advance(state, context);
  },

  /** 残りの札を全部めくる。 */
  openAll(state, { roundId }, context) {
    requirePhase(state, "reveal", "result");
    requireRound(state, roundId);
    if (state.phase === "result") return;
    state.paused = false;
    state.round.opened = openOrder(state.round).length;
    state.dueAt = context.now() + pauseAfter(state.round);
  },

  next(state, { roundId }, context) {
    requirePhase(state, "result");
    requireRound(state, roundId);
    if (state.round.number >= state.totalRounds) fail("最後の回は終わりました");
    startRound(state, context);
  },

  /** 総合結果へ。途中の回でも終われる。 */
  finish(state) {
    requirePhase(state, "result");
    state.phase = "final";
  },

  replay(state) {
    requirePhase(state, "final");
    for (const player of state.players) player.score = 0;
    Object.assign(state, { phase: "lobby", round: null, history: [], carry: 0 });
  },

  remove(state, { playerId }, context) {
    if (!state.players.some((p) => p.id === playerId)) fail("参加者が見つかりません");
    state.players = state.players.filter((p) => p.id !== playerId);
    if (state.phase === "pick") {
      state.round.picks.delete(playerId);
      hurryIfReady(state, context);
    }
  },
};

/** 起動し直したあとは、誰かが戻ってから時間を数え直す。切れた人は待たない。 */
function onConnectionChange(state, { connected }, context) {
  if (!connected) {
    hurryIfReady(state, context);
  } else if (state.paused) {
    state.paused = false;
    state.dueAt = context.now() + (state.phase === "pick" ? RESUME_MS : 3000);
  }
}

const timers = {
  step: {
    at: (state) => (state.paused ? null : state.dueAt),
    run: advance,
  },
};

/* ---- 画面へ届く内容 ---- */

function standings(state) {
  return state.players
    .map(({ id, name, score }) => ({ id, name, score, rank: 1 + state.players.filter((p) => p.score > score).length }))
    .sort((a, b) => a.rank - b.rank);
}

/** めくった札だけに中身を入れる。 */
function openCards(round) {
  const opened = new Set(openOrder(round).slice(0, round.opened));
  return Array.from({ length: round.limit }, (_, i) => {
    const number = i + 1;
    if (!opened.has(number)) return { number, open: false };
    const names = holdersOf(round, number).map((entry) => entry.name);
    return { number, open: true, count: names.length, names };
  });
}

const placedView = (placed) => placed && { name: placed.name, number: placed.number, points: placed.points };

function roundView(state, info) {
  const { round, phase } = state;
  const order = openOrder(round);
  const revealing = phase === "reveal" && round.opened > 0;
  const lastNumber = revealing ? order[round.opened - 1] : null;
  const leader = revealing ? rankOpened(round)[0] : null;
  // 結果が出たあとは、その回の点を見せる。持ち越しは次の回のものに変わっているため。
  const prize = round.outcome ? prizes({ carry: round.outcome.carried }, round) : prizes(state, round);
  return {
    id: round.id,
    number: round.number,
    isLast: round.number >= state.totalRounds,
    twist: round.twist,
    limit: round.limit,
    banned: round.banned,
    picksPerPlayer: picksPerPlayer(round),
    prize: prize.win,
    secondPrize: prize.second,
    carried: round.outcome ? round.outcome.carried : state.carry,
    onlineCount: onlinePlayers(state, info.connected).length,
    pickedCount: round.picks.size,
    opened: round.opened,
    openTotal: order.length,
    last: lastNumber && { number: lastNumber, count: holdersOf(round, lastNumber).length },
    leader: leader ? { name: leader.name, number: leader.number } : null,
    outcome: round.outcome && {
      void: round.outcome.void,
      entryCount: round.outcome.entryCount,
      winner: placedView(round.outcome.winner),
      second: placedView(round.outcome.second),
      carry: round.outcome.carry,
    },
  };
}

/** 全員に見せてよい情報。 */
function publicView(state, info) {
  const counting = (state.phase === "intro" || state.phase === "pick") && !state.paused;
  return {
    phase: state.phase,
    totalRounds: state.totalRounds,
    twists: state.twists,
    playerCount: state.players.length,
    leftMs: counting ? Math.max(0, state.dueAt - info.now()) : null,
    round: state.round && roundView(state, info),
  };
}

/** 本人の札。めくられるまで、かぶったかどうかは入れない。 */
function myCards(state, player) {
  const { round } = state;
  const numbers = (round.entries ? round.entries.find((e) => e.id === player.id)?.numbers : round.picks.get(player.id)) ?? [];
  const opened = new Set(openOrder(round).slice(0, round.opened));
  return numbers.map((number) => {
    if (!opened.has(number)) return { number, state: "hidden", withNames: [], withCount: 0 };
    const others = holdersOf(round, number).filter((entry) => entry.id !== player.id);
    return {
      number,
      state: others.length > 0 ? "clash" : "alone",
      withNames: others.slice(0, 2).map((entry) => entry.name),
      withCount: others.length,
    };
  });
}

function myView(state, player) {
  const { round } = state;
  const place = round?.entries ? rankOpened(round).findIndex((r) => r.id === player.id) + 1 : 0;
  const { winner, second } = round?.outcome ?? {};
  const mine = [winner, second].find((placed) => placed?.id === player.id);
  return {
    name: player.name,
    score: player.score,
    rank: 1 + state.players.filter((p) => p.score > player.score).length,
    cards: round ? myCards(state, player) : [],
    place: place || null,
    gained: round?.outcome ? (mine?.points ?? 0) : null,
  };
}

const views = {
  host: (state, connected, info) => ({
    ...publicView(state, info),
    players: state.players.map(({ id, deviceId, name, score }) => ({
      id, name, score, online: connected.has(deviceId), picked: state.round?.picks.has(id) ?? false,
    })),
  }),
  projector: (state, _connectionId, info) => ({
    ...publicView(state, info),
    players: state.players.map(({ id, deviceId, name }) => ({
      id, name, online: info.connected.has(deviceId), picked: state.round?.picks.has(id) ?? false,
    })),
    cards: state.round?.entries ? openCards(state.round) : null,
    standings: ["result", "final"].includes(state.phase) ? standings(state) : null,
    highlights: state.phase === "final" ? makeHighlights(state) : null,
  }),
  player(state, deviceId, info) {
    const player = state.players.find((p) => p.deviceId === deviceId);
    return { ...publicView(state, info), me: player ? myView(state, player) : null };
  },
};

/** 保存したファイルの形が違うときは例外を投げ、party-kit に退避を任せる。 */
function restoreState(saved) {
  const isCount = (value) => Number.isInteger(value) && value >= 0;
  const isText = (value) => typeof value === "string" && value.length > 0;
  const isNumbers = (value) => Array.isArray(value) && value.length > 0 && value.every((n) => isCount(n) && n >= 1 && n <= LIMIT_MAX);
  const isEntries = (value) => Array.isArray(value) && value.every((e) => isText(e?.id) && isText(e.name) && isNumbers(e.numbers));
  const isRound = (round) =>
    isCount(round?.id) && isCount(round.number) && Object.hasOwn(TWISTS, round.twist) && isCount(round.opened) &&
    isCount(round.limit) && round.limit <= LIMIT_MAX && (round.banned === null || isCount(round.banned)) &&
    round.picks instanceof Map && [...round.picks.values()].every(isNumbers) &&
    (["intro", "pick"].includes(saved.phase) ? round.entries === null : isEntries(round.entries)) &&
    (["result", "final"].includes(saved.phase) ? isCount(round.outcome?.carry) : round.outcome === null);
  const ok =
    PHASES.includes(saved?.phase) &&
    isCount(saved.lastPlayerId) && isCount(saved.lastRoundId) && isCount(saved.carry) &&
    isRounds(saved.totalRounds) && typeof saved.twists === "boolean" &&
    Array.isArray(saved.players) && saved.players.every((p) => isText(p?.id) && isText(p.deviceId) && isText(p.name) && isCount(p.score)) &&
    Array.isArray(saved.history) && saved.history.every((past) => Object.hasOwn(TWISTS, past?.twist) && isEntries(past.entries)) &&
    (saved.phase === "lobby" ? saved.round === null : isRound(saved.round));
  if (!ok) throw new Error("保存された状態の形が正しくありません");
  return { ...saved, paused: TIMED.includes(saved.phase) };
}

export const game = { createState, hostActions, playerActions, views, timers, onConnectionChange, restoreState };

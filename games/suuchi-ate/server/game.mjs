/** ゲームの決まり。通信のことは知らない。 */
import { GameError } from "party-kit/server";
import {
  ANSWER_MS, CATEGORIES, DECIMALS_MAX, EXTEND_MS, HURRY_MS, MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, NEEDLE_MS,
  POLL_MIN, POLL_MS, ROUNDS_DEFAULT, ROUNDS_MAX, ROUNDS_MIN, TOPIC_MAX, UNIT_MAX, VALUE_MAX,
} from "../shared/constants.mjs";
import { decimalsOf } from "../shared/number.mjs";
import { QUESTIONS } from "./questions.mjs";
import { rankPlayers, scoreGuesses } from "./scoring.mjs";

const PICKING = ["lobby", "ranking", "void"];

const fail = (message, code) => {
  throw new GameError(message, code);
};

function requirePhase(state, ...phases) {
  if (!phases.includes(state.phase)) fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
}

function parseText(value, max, label) {
  if (typeof value !== "string" || value.length > max * 4) fail(`${label}は${max}文字までです`);
  const text = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  if (!text) fail(`${label}を入力してください`);
  if ([...text].length > max) fail(`${label}は${max}文字までです`);
  return text;
}

/** 数として正しいか、問題に合う範囲と桁かを確かめる。 */
function parseValue(value, { measure, decimals, negative, percent }) {
  if (typeof value !== "number" || !Number.isFinite(value)) fail("数を入力してください");
  if (Math.abs(value) > VALUE_MAX) fail("数が大きすぎます。1兆までにしてください");
  if (Math.abs(value - Number(value.toFixed(decimals))) > 1e-9 * Math.max(1, Math.abs(value))) {
    fail(decimals === 0 ? "小数は使えません" : `小数は${decimals}桁までです`);
  }
  if (measure === "ratio" && value <= 0) fail("0より大きい数にしてください");
  if (value < 0 && !negative) fail("0以上の数にしてください");
  if (percent && value > 100) fail("0〜100の数にしてください");
  return value + 0;
}

const createState = () => ({
  phase: "lobby",
  total: ROUNDS_DEFAULT,
  categories: CATEGORIES.map(({ id }) => id),
  /** id は端末の公開ID。 */
  players: [],
  /** この部屋で出した問題の id。もう一度遊ぶときも残す。 */
  used: new Set(),
  /** この回で出した分野。おまかせで片寄らないようにする。 */
  asked: [],
  /** 数えた問題の数。 */
  completed: 0,
  lastRoundId: 0,
  round: null,
  voidReason: null,
});

// ---- 進行 ----------------------------------------------------------------

/** 締め切って、予想を並べる。 */
function closeAnswers(state) {
  state.round.endsAt = null;
  state.phase = "spread";
}

/** 自分のことへの答えを集計する。集計したら、だれが何と答えたかは捨てる。 */
function closePoll(state, now) {
  const { round } = state;
  const answers = [...round.poll.values()];
  round.poll = null;
  if (answers.length < POLL_MIN) return voidRound(state, "few");
  round.question.answer = Math.round((answers.filter(Boolean).length / answers.length) * 100);
  round.question.note = `答えた${answers.length}人を集計しました。`;
  round.endsAt = now + ANSWER_MS;
  state.phase = "answering";
}

/** 数えない回にする。 */
function voidRound(state, reason) {
  state.round = null;
  state.voidReason = reason;
  state.phase = "void";
}

const answersOf = (state) => (state.phase === "poll" ? state.round.poll : state.round.guesses);

/** つながっている全員が答えたら、残りを短くする。 */
function hurryIfDone(state, info) {
  if (state.phase !== "poll" && state.phase !== "answering") return;
  const answers = answersOf(state);
  const online = state.players.filter((p) => info.connected.has(p.id));
  if (online.length === 0 || answers.size === 0 || !online.every((p) => answers.has(p.id))) return;
  state.round.endsAt = Math.min(state.round.endsAt, info.now() + HURRY_MS);
}

function startRound(state, question, info) {
  if (state.players.length === 0) fail("参加者がいません");
  if (state.completed === 0 && state.players.length < MIN_PLAYERS) fail(`${MIN_PLAYERS}人以上で始められます`);
  const isPoll = Boolean(question.pollText);
  if (isPoll && state.players.length < POLL_MIN) fail(`ここだけの問題は、${POLL_MIN}人以上のときに出せます`);
  const number = state.completed + 1;
  state.round = {
    id: ++state.lastRoundId,
    number,
    isFinal: number === state.total,
    question: { ...question, decimals: isPoll ? 0 : decimalsOf(question.answer) },
    poll: isPoll ? new Map() : null,
    guesses: new Map(),
    endsAt: info.now() + (isPoll ? POLL_MS : ANSWER_MS),
    results: null,
    revealedAt: null,
  };
  state.asked.push(question.category);
  state.voidReason = null;
  state.phase = isPoll ? "poll" : "answering";
}

/** まだ出していない問題から、この回で少ない分野を先に選ぶ。選んだ分野が尽きたら、ほかの分野から出す。 */
function pickQuestion(state) {
  const open = QUESTIONS.filter((q) => !state.used.has(q.id) && (!q.pollText || state.players.length >= POLL_MIN));
  const chosen = open.filter((q) => state.categories.includes(q.category));
  const pool = chosen.length > 0 ? chosen : open;
  if (pool.length === 0) fail("内蔵の問題を使い切りました。自作の問題を出すか、新しい部屋を作ってください");
  const count = (category) => state.asked.filter((c) => c === category).length;
  const least = Math.min(...pool.map((q) => count(q.category)));
  const fresh = pool.filter((q) => count(q.category) === least);
  // 問題の数が多い分野に片寄らないように、先に分野を選ぶ。
  const categories = [...new Set(fresh.map((q) => q.category))];
  const category = categories[Math.floor(Math.random() * categories.length)];
  const inCategory = fresh.filter((q) => q.category === category);
  return inCategory[Math.floor(Math.random() * inCategory.length)];
}

function parseCustom({ text, unit, answer, measure }) {
  if (measure !== "diff" && measure !== "ratio") fail("測り方を選んでください");
  const question = {
    id: null,
    category: "custom",
    text: parseText(text, TOPIC_MAX, "問題"),
    unit: typeof unit === "string" && !unit.trim() ? "" : parseText(unit, UNIT_MAX, "単位"),
    note: "",
    measure,
    negative: measure === "diff",
    percent: false,
  };
  return { ...question, answer: parseValue(answer, { ...question, decimals: DECIMALS_MAX }) };
}

// ---- 操作 ----------------------------------------------------------------

function requirePlayer(state, deviceId) {
  if (!state.players.some((p) => p.id === deviceId)) fail("先に参加登録をしてください");
}

/** 通信が遅れて、次の問題に前の問題の答えが入るのを防ぐ。 */
function requireOpen(state, phase, roundId, info) {
  if (state.phase !== phase || state.round.id !== roundId || info.now() >= state.round.endsAt) {
    fail("締め切られました", "bad_phase");
  }
}

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.id === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseText(name, NAME_MAX, "ニックネーム");
    if (state.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    state.players.push({ id: deviceId, name: text, score: 0 });
  },

  /** 「ここだけの問題」で、自分のことを答える。 */
  poll(state, { roundId, yes }, deviceId, info) {
    requirePlayer(state, deviceId);
    requireOpen(state, "poll", roundId, info);
    if (typeof yes !== "boolean") fail("はい か いいえ を選んでください");
    state.round.poll.set(deviceId, yes);
    hurryIfDone(state, info);
  },

  guess(state, { roundId, value }, deviceId, info) {
    requirePlayer(state, deviceId);
    requireOpen(state, "answering", roundId, info);
    state.round.guesses.set(deviceId, parseValue(value, state.round.question));
    hurryIfDone(state, info);
  },
};

const hostActions = {
  /** 問題の数。途中でも変えられるが、終わった問題より少なくはできない。 */
  set_total(state, { total }) {
    requirePhase(state, ...PICKING);
    const min = Math.max(ROUNDS_MIN, state.completed + 1);
    if (!Number.isInteger(total) || total < min || total > ROUNDS_MAX) fail(`問題の数は${min}〜${ROUNDS_MAX}問にしてください`);
    state.total = total;
  },

  set_categories(state, { categories }) {
    requirePhase(state, "lobby");
    if (!Array.isArray(categories) || !CATEGORIES.some(({ id }) => categories.includes(id))) fail("分野を1つは選んでください");
    state.categories = CATEGORIES.map(({ id }) => id).filter((id) => categories.includes(id));
  },

  /** 次の問題を出す。questionId も custom もなければ、おまかせ。 */
  next(state, { questionId, custom }, info) {
    requirePhase(state, ...PICKING);
    let question;
    if (custom && typeof custom === "object") {
      question = parseCustom(custom);
    } else if (questionId !== undefined) {
      question = QUESTIONS.find((q) => q.id === questionId);
      if (!question) fail("問題が見つかりません");
      if (state.used.has(question.id)) fail("この部屋で、もう出した問題です");
    } else {
      question = pickQuestion(state);
    }
    startRound(state, question, info);
    if (question.id) state.used.add(question.id);
  },

  /** 時間を待たずに締め切る。 */
  close(state, _payload, info) {
    requirePhase(state, "poll", "answering");
    if (state.phase === "poll") closePoll(state, info.now());
    else closeAnswers(state);
  },

  extend(state, _payload, info) {
    requirePhase(state, "poll", "answering");
    state.round.endsAt = Math.max(state.round.endsAt, info.now()) + EXTEND_MS;
  },

  /** この問題をやめて、数えずに次へ進む。 */
  skip(state) {
    requirePhase(state, "poll", "answering", "spread");
    voidRound(state, "skipped");
  },

  reveal(state, _payload, info) {
    requirePhase(state, "spread");
    const { round } = state;
    const guesses = [...round.guesses].map(([id, value]) => ({ id, value }));
    round.results = scoreGuesses(guesses, round.question, round.isFinal ? 2 : 1);
    for (const { id, points } of round.results) state.players.find((p) => p.id === id).score += points;
    round.revealedAt = info.now();
    state.completed = round.number;
    state.phase = "reveal";
  },

  /** 発表のあと、順位か総合結果へ進む。 */
  ranking(state) {
    requirePhase(state, "reveal");
    state.phase = state.round.isFinal ? "final" : "ranking";
  },

  /** 予定の回数より早く終わる。 */
  finish(state) {
    requirePhase(state, "ranking", "void");
    if (state.completed === 0) fail("まだ1問も終わっていません");
    state.phase = "final";
  },

  restart(state) {
    requirePhase(state, "final");
    for (const player of state.players) player.score = 0;
    Object.assign(state, { phase: "lobby", completed: 0, asked: [], round: null, voidReason: null });
  },

  remove(state, { playerId }, info) {
    if (!state.players.some((p) => p.id === playerId)) fail("参加者が見つかりません");
    state.players = state.players.filter((p) => p.id !== playerId);
    if (state.round) {
      state.round.poll?.delete(playerId);
      state.round.guesses.delete(playerId);
      state.round.results &&= state.round.results.filter((r) => r.id !== playerId);
    }
    hurryIfDone(state, info);
  },
};

const timers = {
  deadline: {
    at: (state) => state.round?.endsAt ?? null,
    run(state, { now }) {
      if (state.phase === "poll") closePoll(state, now());
      else if (state.phase === "answering") closeAnswers(state);
    },
  },
};

/** 答えていない人が切れたら、残りの人だけで締め切れるようにする。 */
function onConnectionChange(state, { connected }, info) {
  if (!connected) hurryIfDone(state, info);
}

// ---- 画面へ送る内容 -------------------------------------------------------

/** 全員に見せてよい情報。正解は発表するまで、ほかの人の答えは人数だけ。 */
function publicView(state, info) {
  const { phase, players, round } = state;
  const { question } = round ?? {};
  return {
    phase,
    playerCount: players.length,
    total: state.total,
    categories: state.categories,
    voidReason: state.voidReason,
    round: round && {
      id: round.id,
      number: round.number,
      isFinal: round.isFinal,
      question: {
        category: question.category,
        text: phase === "poll" ? question.pollText : question.text,
        unit: question.unit,
        measure: question.measure,
        decimals: question.decimals,
        negative: question.negative,
        percent: question.percent,
      },
      remainingMs: round.endsAt === null ? null : Math.max(0, round.endsAt - info.now()),
      doneCount: answersOf(state).size,
      answer: round.results && {
        value: question.answer,
        note: question.note,
        needleMs: Math.max(0, round.revealedAt + NEEDLE_MS - info.now()),
      },
    },
  };
}

const hasDone = (state, id) => (state.round ? answersOf(state).has(id) : false);

const views = {
  host: (state, connected, info) => ({
    ...publicView(state, info),
    completed: state.completed,
    players: state.players.map(({ id, name, score }) => ({ id, name, score, online: connected.has(id), done: hasDone(state, id) })),
    list: PICKING.includes(state.phase)
      ? QUESTIONS.map(({ id, category, text, unit, answer, measure }) => ({ id, category, text, unit, answer, measure, used: state.used.has(id) }))
      : null,
    secret: state.round?.question.answer ?? null,
  }),

  projector(state, _connectionId, info) {
    const { phase, players, round } = state;
    const results = new Map(round?.results?.map((r) => [r.id, r]));
    const nameOf = new Map(players.map((p) => [p.id, p.name]));
    return {
      ...publicView(state, info),
      players: players.map(({ id, name }) => ({ id, name, done: hasDone(state, id) })),
      guesses:
        phase === "spread" || phase === "reveal"
          ? [...round.guesses].map(([id, value]) => ({
              id, value, name: nameOf.get(id), place: results.get(id)?.place ?? null, points: results.get(id)?.points ?? null,
            }))
          : null,
      ranking: phase === "ranking" || phase === "final" ? rankPlayers(players) : null,
    };
  },

  player(state, deviceId, info) {
    const { round } = state;
    const me = rankPlayers(state.players).find((p) => p.id === deviceId);
    const result = round?.results?.find((r) => r.id === deviceId);
    return {
      ...publicView(state, info),
      me: me
        ? {
            name: me.name,
            score: me.score,
            rank: me.rank,
            yes: round?.poll?.get(deviceId) ?? null,
            guess: round?.guesses.get(deviceId) ?? null,
            result: result ? { place: result.place, points: result.points, exact: result.exact } : null,
          }
        : null,
    };
  },
};

export const game = { createState, hostActions, playerActions, timers, onConnectionChange, views };

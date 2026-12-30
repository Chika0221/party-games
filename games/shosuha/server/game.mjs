/** ゲームの決まり。通信のことは知らない。 */
import { randomInt } from "node:crypto";
import { GameError } from "party-kit/server";
import {
  ANSWER_MS, CLOSED_MS, MAX_PLAYERS, MAX_QUESTIONS, MIN_PLAYERS, NAME_MAX, OPTION_MAX, QUESTION_MAX, REVERSE_AFTER, WINNERS_MAX,
  countMs,
} from "../shared/constants.mjs";
import { TOPICS } from "../shared/topics.mjs";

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

/** 絵文字は1つまで。なければ空にし、画面では ○ と △ だけを出す。 */
function parseEmoji(value) {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || value.length > 40) fail("絵文字は1つだけ入れてください");
  const [first, ...rest] = [...new Intl.Segmenter("ja").segment(value.trim())].map((item) => item.segment);
  if (!first) return "";
  if (rest.length > 0 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first)) fail("絵文字は1つだけ入れてください");
  return first;
}

const createState = () => ({
  phase: "lobby",
  phaseAt: 0,
  /** 今の場面が自動で終わる時刻。なければ null。 */
  until: null,
  /** id は端末の公開ID。outAt は脱落した問題の番号。 */
  players: [],
  round: null,
  /** 出題を取り消したときに戻る、1つ前の問題。 */
  previous: null,
  lastRoundId: 0,
  /** 続けて脱落者が出なかった問題の数。 */
  quiet: 0,
  reviveUsed: false,
  usedTopicIds: new Set(),
});

const living = (state) => state.players.filter((p) => p.alive);
const isOver = (state) =>
  state.phase === "result" && (living(state).length <= WINNERS_MAX || state.round.number >= MAX_QUESTIONS);

function goTo(state, phase, info, ms = null) {
  state.phase = phase;
  state.phaseAt = info.now();
  state.until = ms === null ? null : state.phaseAt + ms;
}

// ---- 参加者の操作 --------------------------------------------------------

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.id === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseText(name, NAME_MAX, "ニックネーム");
    if (state.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    // 1問目の締め切りまでは生存者、そのあとは予想だけの参加になる。
    const alive = state.phase === "lobby" || (state.phase === "question" && state.round.number === 1);
    state.players.push({ id: deviceId, name: text, alive, points: 0, outAt: null });
  },

  /** 生存者には自分の回答、脱落者には「どちらが少数になるか」の予想。 */
  choose(state, { roundId, side }, deviceId) {
    const player = state.players.find((p) => p.id === deviceId);
    if (!player) fail("先に参加登録をしてください");
    // 通信が遅れて、次の問題に前の問題の回答が入るのを防ぐ。
    if (state.phase !== "question" || state.round.id !== roundId) fail("この問題は締め切られました", "bad_phase");
    if (side !== "a" && side !== "b") fail("AかBを選んでください");
    state.round.choices.set(deviceId, side);
  },
};

// ---- 開票 ----------------------------------------------------------------

/**
 * 締め切った時点で結果を確定する。生存と得点へ反映するのは、開票が終わる settle のとき。
 * あとから参加者を外しても、人数は数え直さない。
 */
function closeRound(state, info) {
  const { round } = state;
  const pick = (side) => living(state).filter((p) => (round.choices.get(p.id) ?? null) === side).map((p) => p.id);
  const ids = { a: pick("a"), b: pick("b"), none: pick(null) };
  const [a, b] = [ids.a.length, ids.b.length];
  const kind = a + b === 0 ? "void" : a === 0 || b === 0 ? "same" : a === b ? "tie" : "split";
  const minority = kind === "split" ? (a < b ? "a" : "b") : null;
  const survive = minority && round.reversed ? (minority === "a" ? "b" : "a") : minority;
  const outs = kind === "void" ? [] : [...ids.none, ...(survive ? ids[survive === "a" ? "b" : "a"] : [])];
  const hits = state.players
    .filter((p) => !p.alive && minority && round.choices.get(p.id) === minority)
    .map((p) => p.id);
  round.result = {
    ...ids,
    outs: new Set(outs),
    hits: new Set(hits),
    outcome: { kind, a, b, none: ids.none.length, survive, outCount: outs.length, hitCount: hits.length },
  };
  goTo(state, "closed", info, CLOSED_MS);
}

function settle(state, info) {
  const { result, number } = state.round;
  for (const player of state.players) {
    if (result.outs.has(player.id)) Object.assign(player, { alive: false, outAt: number });
    if (result.hits.has(player.id)) player.points += 1;
  }
  // 誰も答えなかった問題は、続けて数える対象にしない。
  if (result.outs.size > 0) state.quiet = 0;
  else if (result.outcome.kind !== "void") state.quiet += 1;
  goTo(state, "result", info);
}

const timers = {
  step: {
    at: (state) => state.until,
    run(state, context) {
      if (state.phase === "question") return closeRound(state, context);
      const { kind, a, b } = state.round.result.outcome;
      if (state.phase === "closed" && kind !== "void") return goTo(state, "count", context, countMs(Math.max(a, b)));
      settle(state, context);
    },
  },
};

// ---- 司会者の操作 --------------------------------------------------------

function takeTopic(state, { topicId, custom }) {
  if (custom && typeof custom === "object") {
    return {
      id: null,
      question: parseText(custom.question, QUESTION_MAX, "お題"),
      a: { emoji: parseEmoji(custom.emojiA), text: parseText(custom.a, OPTION_MAX, "Aの答え") },
      b: { emoji: parseEmoji(custom.emojiB), text: parseText(custom.b, OPTION_MAX, "Bの答え") },
    };
  }
  const unused = TOPICS.filter((topic) => !state.usedTopicIds.has(topic.id));
  if (topicId === undefined) {
    return unused[randomInt(Math.max(1, unused.length))] ?? fail("お題を出し切りました。その場で作って出してください");
  }
  return unused.find((topic) => topic.id === topicId) ?? fail("そのお題は使えません。ほかのお題を選んでください");
}

function reviveCount(state) {
  if (state.phase !== "result" || state.reviveUsed || isOver(state)) return 0;
  const alive = living(state).length;
  return Math.min(Math.max(1, alive), state.players.length - alive);
}

function requireRound(state, roundId) {
  if (state.round?.id !== roundId) fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
}

const hostActions = {
  start(state, input, info) {
    requirePhase(state, "lobby", "result");
    if (isOver(state)) fail("決着がつきました。優勝者を発表してください", "bad_phase");
    if (state.phase === "lobby" && state.players.length < MIN_PLAYERS) fail(`${MIN_PLAYERS}人から始められます`);
    const topic = takeTopic(state, input);
    if (topic.id !== null) state.usedTopicIds.add(topic.id);
    state.previous = state.round;
    state.lastRoundId += 1;
    state.round = {
      id: state.lastRoundId,
      number: (state.round?.number ?? 0) + 1,
      reversed: state.quiet >= REVERSE_AFTER,
      topic,
      /** 参加者の id → "a" か "b"。締め切りまで本人以外に見せない。 */
      choices: new Map(),
      result: null,
      revived: [],
    };
    goTo(state, "question", info, ANSWER_MS);
  },

  /** 生存者が全員答えたら、時間を待たずに締め切れる。 */
  close(state, { roundId }, info) {
    requirePhase(state, "question");
    requireRound(state, roundId);
    if (living(state).some((p) => !state.round.choices.has(p.id))) fail("まだ答えていない生存者がいます");
    closeRound(state, info);
  },

  /** 出題をやめて、1つ前の場面へ戻る。問題の数には入れない。 */
  cancel(state, { roundId }) {
    requirePhase(state, "question");
    requireRound(state, roundId);
    state.round = state.previous;
    state.previous = null;
    state.phase = state.round ? "result" : "lobby";
    state.phaseAt = 0;
    state.until = null;
  },

  revive(state, { roundId }, info) {
    requirePhase(state, "result");
    requireRound(state, roundId);
    const count = reviveCount(state);
    if (count === 0) fail("今は敗者復活を使えません");
    const picked = state.players
      .filter((p) => !p.alive && info.connected.has(p.id))
      .map((player) => ({ player, lot: randomInt(2 ** 32) }))
      .sort((x, y) => y.player.points - x.player.points || x.lot - y.lot)
      .slice(0, count)
      .map(({ player }) => player);
    if (picked.length === 0) fail("つながっている脱落者がいません");
    for (const player of picked) Object.assign(player, { alive: true, outAt: null });
    state.round.revived = picked.map((p) => p.id);
    state.reviveUsed = true;
  },

  finish(state, _input, info) {
    if (!isOver(state)) fail("まだ決着がついていません", "bad_phase");
    goTo(state, "final", info);
  },

  replay(state) {
    requirePhase(state, "final");
    const { players, usedTopicIds, lastRoundId } = state;
    Object.assign(state, createState(), {
      players: players.map(({ id, name }) => ({ id, name, alive: true, points: 0, outAt: null })),
      usedTopicIds,
      lastRoundId,
    });
  },

  remove(state, { playerId }, info) {
    if (!state.players.some((p) => p.id === playerId)) fail("参加者が見つかりません");
    state.players = state.players.filter((p) => p.id !== playerId);
    state.round?.choices.delete(playerId);
    // 回答中に2人以下になると少数が決まらないので、そこで決着にする。
    if (state.phase === "question" && living(state).length <= WINNERS_MAX) goTo(state, "final", info);
  },
};

// ---- 画面へ送る内容 ------------------------------------------------------

const person = ({ id, name }) => ({ id, name });
/** 外した人を除いて、id を名札に直す。 */
const people = (state, ids) => state.players.filter((p) => ids.includes(p.id)).map(person);

/** 全員に見せてよい情報。回答と予想は、締め切るまで人数だけを入れる。 */
function publicView(state, info) {
  const { phase, players, round } = state;
  const alive = living(state);
  const over = isOver(state);
  const answeredCount = round ? alive.filter((p) => round.choices.has(p.id)).length : 0;
  return {
    phase,
    playerCount: players.length,
    aliveCount: alive.length,
    leftMs: state.until === null ? null : Math.max(0, state.until - info.now()),
    elapsedMs: info.now() - state.phaseAt,
    round: round && {
      id: round.id,
      number: round.number,
      reversed: round.reversed,
      question: round.topic.question,
      a: round.topic.a,
      b: round.topic.b,
      answeredCount,
      guesserCount: players.length - alive.length,
      guessedCount: round.choices.size - answeredCount,
      outcome: phase === "result" ? round.result.outcome : null,
    },
    nextReversed: phase === "result" && !over && state.quiet >= REVERSE_AFTER,
    over,
    revived: phase === "result" ? people(state, round.revived) : [],
  };
}

/** 読みの達人。1点も取った人がいなければ、いない。 */
function masters(state) {
  const best = Math.max(0, ...state.players.map((p) => p.points));
  return { best, list: best > 0 ? state.players.filter((p) => p.points === best) : [] };
}

function resultOf({ phase, round }, player) {
  if (phase !== "result") return null;
  if (round.revived.includes(player.id)) return "revived";
  if (round.result.outs.has(player.id)) return "out";
  if (player.alive) return "safe";
  if (round.result.hits.has(player.id)) return "hit";
  return round.choices.has(player.id) ? "miss" : "none";
}

const views = {
  host: (state, connected, info) => ({
    ...publicView(state, info),
    players: state.players.map(({ id, name, alive, points }) => ({ id, name, alive, points, online: connected.has(id) })),
    usedTopicIds: [...state.usedTopicIds],
    reviveCount: reviveCount(state),
    reviveUsed: state.reviveUsed,
  }),

  projector(state, _connectionId, info) {
    const { phase, round } = state;
    const opened = phase === "count" || phase === "result";
    const { best, list } = phase === "final" ? masters(state) : { best: 0, list: [] };
    return {
      ...publicView(state, info),
      people: (phase === "lobby" ? state.players : phase === "result" || phase === "final" ? living(state) : []).map(person),
      ballots: opened
        ? {
            a: people(state, round.result.a),
            b: people(state, round.result.b),
            none: people(state, round.result.none),
            aCount: round.result.outcome.a,
            bCount: round.result.outcome.b,
          }
        : null,
      masters: list.map(person),
      masterPoints: best,
    };
  },

  player(state, deviceId, info) {
    const me = state.players.find((p) => p.id === deviceId);
    return {
      ...publicView(state, info),
      me: me
        ? {
            name: me.name,
            alive: me.alive,
            points: me.points,
            choice: state.round?.choices.get(me.id) ?? null,
            result: resultOf(state, me),
            outAt: me.outAt,
            master: state.phase === "final" && masters(state).list.includes(me),
          }
        : null,
    };
  },
};

/** 止まっている間に時間切れになると、答えられなかった人が落ちてしまう。回答の時間は、起動し直した時点から数え直す。 */
function restoreState(saved) {
  if (!Array.isArray(saved?.players) || typeof saved.phase !== "string") throw new Error("部屋の形が正しくありません");
  if (saved.phase === "question") saved.until = Date.now() + ANSWER_MS;
  return saved;
}

export const game = { createState, hostActions, playerActions, timers, views, restoreState };

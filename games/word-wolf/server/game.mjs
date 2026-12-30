/** ゲームの決まり。通信のことは知らない。 */
import { randomInt } from "node:crypto";
import { GameError } from "party-kit/server";
import {
  EXTEND_MS, GROUP_SIZE_DEFAULT, GROUP_SIZES, GUESS_MAX, GUESS_MS, MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, POINTS,
  TALK_LEFT_MAX_MS, TALK_MINUTES, TALK_MINUTES_DEFAULT, TWO_WOLVES_FROM, VOTE_MS, WORD_MAX, groupSizes,
} from "../shared/constants.mjs";
import { TOPICS, matchesWord, normalizeWord } from "../shared/topics.mjs";

const PHASES = ["lobby", "words", "talk", "vote", "guess", "judge", "result", "final"];
/** 回の途中。 */
const PLAYING = ["words", "talk", "vote", "guess", "judge"];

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

function parseChoice(value, choices) {
  if (!choices.includes(value)) fail("選べない値です");
  return value;
}

function shuffled(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const createState = () => ({
  phase: "lobby",
  /** id は端末の公開ID。 */
  players: [],
  groupSize: GROUP_SIZE_DEFAULT,
  talkMinutes: TALK_MINUTES_DEFAULT,
  /** 次の回で組を替えるか。 */
  shuffle: false,
  /** 前の回の組。参加者の id の配列。 */
  seats: [],
  /** 出したお題の key。 */
  used: new Set(),
  lastRoundId: 0,
  /** 結果まで終えた回の数。 */
  played: 0,
  /**
   * 今の回。words は { citizen, wolf }、groups は { members: [{ id, name }], wolves: [id], found, result }。
   * votes は投票した人 → 相手、guesses は見つかったウルフ → { text, auto, correct }。
   */
  round: null,
});

// ---- 組分けとお題 ----------------------------------------------------------

/** 前の組をなるべく残す。人数の決まりに合わなくなるなら、全員で組み直す。 */
function makeSeats(state) {
  const ids = state.players.map((p) => p.id);
  const sizes = groupSizes(ids.length, state.groupSize);
  if (!state.shuffle && state.seats.length === sizes.length) {
    const seats = state.seats.map((seat) => seat.filter((id) => ids.includes(id)));
    const seated = new Set(seats.flat());
    for (const id of ids.filter((id) => !seated.has(id))) {
      seats.reduce((a, b) => (b.length < a.length ? b : a)).push(id);
    }
    const counts = seats.map((seat) => seat.length);
    if (Math.min(...counts) >= MIN_PLAYERS && Math.max(...counts) - Math.min(...counts) <= 1) return seats;
  }
  const deck = shuffled(ids);
  return sizes.map((size) => deck.splice(0, size));
}

function drawTopic(state) {
  let rest = TOPICS.filter((topic) => !state.used.has(topic.key));
  if (rest.length === 0) {
    state.used.clear();
    rest = TOPICS;
  }
  const topic = rest[randomInt(rest.length)];
  state.used.add(topic.key);
  return topic.words;
}

function parseCustom(custom) {
  if (!Array.isArray(custom) || custom.length !== 2) fail("言葉を2つ入力してください");
  const texts = custom.map((value) => parseText(value, WORD_MAX, "言葉"));
  const keys = texts.map(normalizeWord);
  if (keys.includes("")) fail("記号だけの言葉は使えません");
  if (keys[0] === keys[1]) fail("2つの言葉が同じです。違う言葉にしてください");
  return texts.map((text) => ({ text, yomi: null, aliases: [] }));
}

// ---- 回の進行 --------------------------------------------------------------

const has = (group, id) => group.members.some((m) => m.id === id);
const groupOf = (round, id) => round?.groups.find((group) => has(group, id));

/** 人が減って、もう勝負にならない組。 */
function isDrawn({ members, wolves }) {
  return members.length < MIN_PLAYERS || wolves.length === 0 || members.length - wolves.length <= wolves.length;
}

/** 最多票の全員がウルフなら、見つかった。 */
export function isCaught(targets, wolves) {
  const counts = new Map();
  for (const id of targets) counts.set(id, (counts.get(id) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  return most > 0 && [...counts].every(([id, count]) => count < most || wolves.includes(id));
}

const votesIn = (round, group) => group.members.filter((m) => round.votes.has(m.id)).map((m) => round.votes.get(m.id));

/** 逆転の答えを入れられるウルフ。 */
const guessers = (round) => round.groups.filter((g) => g.found && !isDrawn(g)).flatMap((g) => g.wolves);

function enter(state, phase, startsAt = null, lengthMs = 0) {
  state.phase = phase;
  state.round.startedAt = startsAt;
  state.round.endsAt = startsAt === null ? null : startsAt + lengthMs;
}

const startVote = (state, now) => enter(state, "vote", now, VOTE_MS);

function closeVote(state, now) {
  const { round } = state;
  for (const group of round.groups) group.found = isCaught(votesIn(round, group), group.wolves);
  if (guessers(round).length > 0) enter(state, "guess", now, GUESS_MS);
  else enter(state, "judge");
}

/** 待つ相手がいなくなったら、先へ進める。 */
function skipIfDone(state) {
  const { round, phase } = state;
  if (["words", "talk", "vote"].includes(phase) && round.groups.every(isDrawn)) {
    for (const group of round.groups) group.found = false;
    enter(state, "judge");
  } else if (phase === "guess" && guessers(round).every((id) => round.guesses.has(id))) {
    enter(state, "judge");
  }
}

function settle(round, group) {
  const drawn = isDrawn(group);
  const reversed = group.found && group.wolves.some((id) => round.guesses.get(id)?.correct);
  const outcome = drawn ? "draw" : !group.found ? "escaped" : reversed ? "reversed" : "caught";
  const nameOf = (id) => group.members.find((m) => m.id === id)?.name ?? null;
  const targets = votesIn(round, group);
  return {
    outcome,
    members: group.members.map(({ id, name }) => {
      const wolf = group.wolves.includes(id);
      const target = round.votes.get(id);
      let points = 0;
      if (!drawn && wolf && outcome !== "caught") points = POINTS.wolfWins;
      if (!drawn && !wolf) {
        points = (outcome === "caught" ? POINTS.citizensWin : 0) + (group.wolves.includes(target) ? POINTS.goodVote : 0);
      }
      return { id, name, wolf, points, votes: targets.filter((t) => t === id).length, votedFor: nameOf(target) };
    }),
    guesses: group.wolves.filter((id) => round.guesses.has(id)).map((id) => {
      const { text, correct } = round.guesses.get(id);
      return { name: nameOf(id), text, correct };
    }),
  };
}

// ---- 操作 ------------------------------------------------------------------

/** 自分の組を返す。前の回への操作と、引き分けになった組の操作は断る。 */
function requireSeat(state, roundId, id, ...phases) {
  if (!state.players.some((p) => p.id === id)) fail("先に参加登録をしてください");
  if (!phases.includes(state.phase) || state.round.id !== roundId) fail("締め切られました", "bad_phase");
  const group = groupOf(state.round, id) ?? fail("次の回から参加できます");
  if (isDrawn(group)) fail("この組は引き分けになりました");
  return group;
}

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.id === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseText(name, NAME_MAX, "ニックネーム");
    if (state.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    state.players.push({ id: deviceId, name: text, score: 0 });
  },

  /** 言葉を見たことを、司会者に知らせる。 */
  seen(state, { roundId }, deviceId) {
    requireSeat(state, roundId, deviceId, "words", "talk", "vote");
    state.round.seen.add(deviceId);
  },

  vote(state, { roundId, targetId }, deviceId) {
    const group = requireSeat(state, roundId, deviceId, "vote");
    if (targetId === deviceId) fail("自分には投票できません");
    if (!has(group, targetId)) fail("同じ組の人を選んでください");
    state.round.votes.set(deviceId, targetId);
  },

  guess(state, { roundId, text }, deviceId) {
    requireSeat(state, roundId, deviceId, "guess");
    const { round } = state;
    if (!guessers(round).includes(deviceId)) fail("この画面ではできない操作です", "forbidden");
    if (round.guesses.has(deviceId)) fail("答えは1回だけです");
    const answer = parseText(text, GUESS_MAX, "答え");
    const auto = matchesWord(answer, round.words.citizen);
    round.guesses.set(deviceId, { text: answer, auto, correct: auto });
    skipIfDone(state);
  },
};

const hostActions = {
  configure(state, { groupSize, talkMinutes, shuffle }) {
    requirePhase(state, "lobby", "result");
    const next = {
      groupSize: parseChoice(groupSize ?? state.groupSize, GROUP_SIZES),
      talkMinutes: parseChoice(talkMinutes ?? state.talkMinutes, TALK_MINUTES),
      shuffle: parseChoice(shuffle ?? state.shuffle, [true, false]),
    };
    Object.assign(state, next);
  },

  /** 組を分けて、言葉を配る。custom があれば、その2語を使う。 */
  start(state, { custom }, { connected }) {
    requirePhase(state, "lobby", "result");
    if (state.players.length < MIN_PLAYERS) fail(`${MIN_PLAYERS}人から始められます`);
    const pair = shuffled(custom === undefined ? drawTopic(state) : parseCustom(custom));
    state.seats = makeSeats(state);
    const groups = state.seats.map((seat) => {
      // 切断中の人がウルフになると話が進まないので、つながっている人から先に選ぶ。
      const deck = shuffled(seat).sort((a, b) => Number(connected.has(b)) - Number(connected.has(a)));
      return {
        members: seat.map((id) => ({ id, name: state.players.find((p) => p.id === id).name })),
        wolves: deck.slice(0, seat.length >= TWO_WOLVES_FROM ? 2 : 1),
        found: null,
        result: null,
      };
    });
    state.round = {
      id: ++state.lastRoundId, number: state.played + 1, custom: custom !== undefined,
      words: { citizen: pair[0], wolf: pair[1] },
      groups, seen: new Set(), votes: new Map(), guesses: new Map(), startedAt: null, endsAt: null,
    };
    state.phase = "words";
  },

  talk(state, _payload, { now }) {
    requirePhase(state, "words");
    enter(state, "talk", now(), state.talkMinutes * 60_000);
  },

  extend(state, _payload, { now }) {
    requirePhase(state, "talk");
    if (state.round.endsAt + EXTEND_MS - now() > TALK_LEFT_MAX_MS) fail("これ以上はのばせません");
    state.round.endsAt += EXTEND_MS;
  },

  endTalk(state, _payload, { now }) {
    requirePhase(state, "talk");
    startVote(state, now());
  },

  closeVote(state, _payload, { now }) {
    requirePhase(state, "vote");
    closeVote(state, now());
  },

  closeGuess(state) {
    requirePhase(state, "guess");
    enter(state, "judge");
  },

  /** 自動の答え合わせを直す。 */
  judge(state, { playerId, correct }) {
    requirePhase(state, "judge");
    const guess = state.round.guesses.get(playerId) ?? fail("答えが見つかりません");
    guess.correct = parseChoice(correct, [true, false]);
  },

  reveal(state) {
    requirePhase(state, "judge");
    for (const group of state.round.groups) {
      group.result = settle(state.round, group);
      for (const { id, points } of group.result.members) {
        const player = state.players.find((p) => p.id === id);
        if (player) player.score += points;
      }
    }
    state.played += 1;
    state.phase = "result";
  },

  /** 言葉がばれたときなどに、この回をなかったことにする。得点は変わらない。 */
  cancel(state) {
    requirePhase(state, ...PLAYING);
    state.round = null;
    state.phase = "lobby";
  },

  finish(state) {
    requirePhase(state, "result");
    state.phase = "final";
  },

  /** 同じ参加者のまま、得点を0に戻す。出したお題は覚えておく。 */
  restart(state) {
    requirePhase(state, "final");
    for (const player of state.players) player.score = 0;
    Object.assign(state, { phase: "lobby", round: null, played: 0, seats: [] });
  },

  remove(state, { playerId }) {
    if (!state.players.some((p) => p.id === playerId)) fail("参加者が見つかりません");
    state.players = state.players.filter((p) => p.id !== playerId);
    const { round } = state;
    if (!PLAYING.includes(state.phase)) return;
    for (const group of round.groups) {
      group.members = group.members.filter((m) => m.id !== playerId);
      group.wolves = group.wolves.filter((id) => id !== playerId);
    }
    round.seen.delete(playerId);
    round.guesses.delete(playerId);
    for (const [voter, target] of round.votes) {
      if (voter === playerId || target === playerId) round.votes.delete(voter);
    }
    skipIfDone(state);
  },
};

// ---- 時間 ------------------------------------------------------------------

const timers = {
  phase: {
    at: ({ round }) => round?.endsAt ?? null,
    run(state, { now }) {
      if (state.phase === "talk") startVote(state, now());
      else if (state.phase === "vote") closeVote(state, now());
      else if (state.phase === "guess") enter(state, "judge");
    },
  },
};

// ---- 画面へ送る内容 ----------------------------------------------------------

const toWord = ({ text, yomi }) => ({ text, yomi });

export function rank(players) {
  return players
    .map(({ id, name, score }) => ({ id, name, score, rank: 1 + players.filter((p) => p.score > score).length }))
    .sort((a, b) => a.rank - b.rank);
}

/** 組のようす。だれがウルフか、だれに投票したかは、結果発表まで入れない。 */
function groupCard(state, index) {
  const { round } = state;
  const group = round.groups[index];
  const count = (ids) => group.members.filter((m) => ids.has(m.id)).length;
  return {
    index,
    members: group.members.map(({ id, name }) => ({ id, name })),
    wolfCount: group.wolves.length,
    drawn: isDrawn(group),
    seen: count(round.seen),
    voted: count(round.votes),
    found: group.found,
    guessDone: group.wolves.every((id) => round.guesses.has(id)),
    result: group.result,
  };
}

const groupCards = (state) => state.round?.groups.map((_, index) => groupCard(state, index)) ?? [];

/** 全員に見せてよい情報。withWords は、司会者が判定するときだけ使う。 */
function publicView(state, now, withWords = false) {
  const { phase, players, round } = state;
  const active = round?.groups.filter((g) => !isDrawn(g)).flatMap((g) => g.members) ?? [];
  const running = round && round.endsAt !== null;
  return {
    phase,
    playerCount: players.length,
    clock: running
      ? { leftMs: Math.max(0, round.endsAt - now), elapsedMs: now - round.startedAt, totalMs: round.endsAt - round.startedAt }
      : null,
    round: round && {
      id: round.id, number: round.number, custom: round.custom,
      total: active.length,
      seen: active.filter((m) => round.seen.has(m.id)).length,
      voted: active.filter((m) => round.votes.has(m.id)).length,
      words: withWords || phase === "result" || phase === "final"
        ? { citizen: toWord(round.words.citizen), wolf: toWord(round.words.wolf) }
        : null,
    },
  };
}

function judgements({ phase, round }) {
  if (phase !== "judge") return [];
  return round.groups.flatMap((group, index) =>
    !group.found || isDrawn(group) ? [] : group.wolves.map((id) => {
      const guess = round.guesses.get(id);
      return {
        playerId: id, name: group.members.find((m) => m.id === id).name, group: index,
        text: guess?.text ?? null, correct: guess?.correct ?? false, auto: guess?.auto ?? false,
      };
    }));
}

const views = {
  host: (state, connected, info) => ({
    ...publicView(state, info.now(), state.phase === "judge"),
    settings: { groupSize: state.groupSize, talkMinutes: state.talkMinutes, shuffle: state.shuffle },
    groups: groupCards(state),
    players: state.players.map(({ id, name, score }) => {
      const group = state.round?.groups.findIndex((g) => has(g, id)) ?? -1;
      return {
        id, name, score, online: connected.has(id), group: group < 0 ? null : group,
        seen: state.round?.seen.has(id) ?? false, voted: state.round?.votes.has(id) ?? false,
      };
    }),
    judgements: judgements(state),
    topicsLeft: TOPICS.length - state.used.size,
  }),

  projector: (state, _connectionId, info) => ({
    ...publicView(state, info.now()),
    players: state.players.map(({ id, name }) => ({ id, name })),
    groups: groupCards(state),
    standings: state.phase === "final" ? rank(state.players) : null,
  }),

  player(state, deviceId, info) {
    const { phase, round } = state;
    const me = rank(state.players).find((p) => p.id === deviceId);
    const index = me && round ? round.groups.findIndex((g) => has(g, deviceId)) : -1;
    const group = round?.groups[index];
    const wolf = group?.wolves.includes(deviceId);
    return {
      ...publicView(state, info.now()),
      me: me
        ? {
            ...me,
            word: group ? toWord(wolf ? round.words.wolf : round.words.citizen) : null,
            seen: round?.seen.has(deviceId) ?? false,
            vote: round?.votes.get(deviceId) ?? null,
            canGuess: phase === "guess" && guessers(round).includes(deviceId),
            guess: round?.guesses.get(deviceId)?.text ?? null,
          }
        : null,
      group: group ? groupCard(state, index) : null,
    };
  },
};

/** 保存したファイルの形が違うときは例外を投げ、party-kit に退避を任せる。 */
function restoreState(saved) {
  const isText = (value) => typeof value === "string" && value.length > 0;
  const isCount = (value) => Number.isInteger(value) && value >= 0;
  const isTime = (value) => value === null || Number.isFinite(value);
  const isWord = (word) => isText(word?.text) && Array.isArray(word.aliases);
  const isGroup = (group) =>
    Array.isArray(group?.members) && group.members.every((m) => isText(m?.id) && isText(m.name)) &&
    Array.isArray(group.wolves) && group.wolves.every((id) => has(group, id)) &&
    (["result", "final"].includes(saved.phase) ? Array.isArray(group.result?.members) : group.result === null);
  const isRound = (round) =>
    isCount(round?.id) && isCount(round.number) && isWord(round.words?.citizen) && isWord(round.words.wolf) &&
    Array.isArray(round.groups) && round.groups.every(isGroup) &&
    round.seen instanceof Set && round.votes instanceof Map && round.guesses instanceof Map &&
    isTime(round.startedAt) && isTime(round.endsAt) &&
    (!["talk", "vote", "guess"].includes(saved.phase) || round.endsAt !== null);
  const ok =
    PHASES.includes(saved?.phase) &&
    GROUP_SIZES.includes(saved.groupSize) && TALK_MINUTES.includes(saved.talkMinutes) && typeof saved.shuffle === "boolean" &&
    Array.isArray(saved.players) && saved.players.every((p) => isText(p?.id) && isText(p.name) && isCount(p.score)) &&
    Array.isArray(saved.seats) && saved.seats.every(Array.isArray) &&
    saved.used instanceof Set && isCount(saved.lastRoundId) && isCount(saved.played) &&
    (saved.phase === "lobby" ? saved.round === null : isRound(saved.round));
  if (!ok) throw new Error("保存された状態の形が正しくありません");
  return saved;
}

export const game = { createState, hostActions, playerActions, timers, views, restoreState };

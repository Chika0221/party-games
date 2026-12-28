/**
 * ゲームの決まりごと。通信（Socket.IO）を知らない純粋なロジックだけを置く。
 *
 * 部屋・認証・再接続・保存は party-kit が受け持つ。room は party-kit が部屋ごとに持つ状態。
 * room には全員の YES/NO が入っている。外へ出してよいのは
 * build*View が組み立てたものだけで、room そのものを送ってはいけない。
 */
import { randomBytes } from "node:crypto";
import { GameError } from "party-kit/server";
import {
  GENERATIONS,
  MAX_CUSTOM_TOPICS,
  MAX_PLAYERS,
  MAX_PLAYERS_PER_DEVICE,
  NAME_MAX,
  ROUNDS_DEFAULT,
  ROUNDS_MAX,
  ROUNDS_MIN,
  SMALL_GROUP_MAX,
  TOPIC_MAX,
  TOPIC_RAW_MAX,
} from "../shared/constants.mjs";
import { stripRuby } from "../shared/ruby.mjs";
import { BUILTIN_TOPICS } from "./topics.mjs";

export const PHASES = new Set([
  "lobby",
  "answering",
  "closed",
  "reveal_count",
  "reveal_winners",
  "reveal_generations",
  "ranking",
  "final_third",
  "final_second",
  "finished",
]);

const fail = (code, message) => {
  throw new GameError(message, code);
};

// ---- 計算 ----------------------------------------------------------------

/**
 * 予想と実際の人数から点数を決める。
 * @param {{ id: string, guess: number }[]} guesses
 * @returns {{ id: string, guess: number, diff: number, place: "exact"|"near"|"next"|null, points: number }[]}
 */
export function scoreGuesses(guesses, yesCount, multiplier = 1) {
  const diffs = guesses.map(({ guess }) => Math.abs(guess - yesCount));
  const [near, next] = [...new Set(diffs)].filter((diff) => diff > 0).sort((a, b) => a - b);
  return guesses.map(({ id, guess }, index) => {
    const diff = diffs[index];
    const [place, base] =
      diff === 0 ? ["exact", 5] : diff === near ? ["near", 3] : diff === next ? ["next", 1] : [null, 0];
    return { id, guess, diff, place, points: base * multiplier };
  });
}

/** 同点は同順位（1位, 1位, 3位）。同点どうしは参加した順に並べる。 */
export function rankPlayers(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  let rank = 0;
  return sorted.map((player, index) => {
    if (index === 0 || player.score !== sorted[index - 1].score) rank = index + 1;
    return { id: player.id, name: player.name, score: player.score, rank };
  });
}

/**
 * 世代別の人数。少人数の世代は隣とまとめ、1グループしか残らなければ null。
 * 回答者がいない世代は最初から外す。
 * @param {{ generation: string, yes: boolean }[]} answers
 * @returns {{ generations: string[], total: number, yes: number }[] | null}
 */
export function groupGenerations(answers) {
  const groups = GENERATIONS.map(({ id }) => {
    const own = answers.filter((answer) => answer.generation === id);
    return { generations: [id], total: own.length, yes: own.filter((answer) => answer.yes).length };
  }).filter((group) => group.total > 0);

  while (groups.length > 1) {
    const small = groups.findIndex((group) => group.total <= SMALL_GROUP_MAX);
    if (small === -1) break;
    // 両隣がいるときは人数の少ない方とまとめ、残るグループ数を多くする。
    const before = groups[small - 1];
    const after = groups[small + 1];
    const left = !after || (before && before.total <= after.total) ? small - 1 : small;
    const [a, b] = groups.slice(left, left + 2);
    groups.splice(left, 2, {
      generations: [...a.generations, ...b.generations],
      total: a.total + b.total,
      yes: a.yes + b.yes,
    });
  }
  return groups.length > 1 ? groups : null;
}

// ---- 入力の検証 ----------------------------------------------------------

/** 制御文字や、表示の向きを変える文字を取り除く。 */
const cleanText = (value) =>
  value
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();

function parseName(room, value, exceptId = null) {
  if (typeof value !== "string" || value.length > 200) fail("bad_name", "ニックネームを入力してください");
  const name = cleanText(value);
  const length = [...name].length;
  if (length === 0) fail("bad_name", "ニックネームを入力してください");
  if (length > NAME_MAX) fail("bad_name", `ニックネームは${NAME_MAX}文字までです`);
  if (room.players.some((player) => player.id !== exceptId && player.name === name)) {
    fail("name_taken", "同じニックネームの人がいます。別の名前にしてください");
  }
  return name;
}

function parseRounds(value) {
  if (!Number.isInteger(value) || value < ROUNDS_MIN || value > ROUNDS_MAX) {
    fail("bad_rounds", `問題数は${ROUNDS_MIN}〜${ROUNDS_MAX}で指定してください`);
  }
  return value;
}

function parseTopic(value) {
  if (typeof value !== "string") fail("bad_topic", "お題を入力してください");
  const text = cleanText(value);
  const length = [...stripRuby(text)].length;
  if (length === 0) fail("bad_topic", "お題を入力してください");
  if (length > TOPIC_MAX) fail("bad_topic", `お題は${TOPIC_MAX}文字までです`);
  if (text.length > TOPIC_RAW_MAX) fail("bad_topic", "ふりがなが長すぎます");
  return text;
}

// ---- 部屋と参加者 --------------------------------------------------------

const newPlayerId = () => randomBytes(6).toString("base64url");

function createState({ totalRounds = ROUNDS_DEFAULT }) {
  return {
    totalRounds: parseRounds(totalRounds),
    phase: "lobby",
    /** deviceId は端末の公開ID。1台を何人かで使うので、参加者の id とは別にする。 */
    players: [],
    customTopics: [],
    usedTopicIds: new Set(),
    roundsCompleted: 0,
    round: null,
    lastRoundId: 0,
    lastTopicId: 0,
  };
}

function join(room, { name, generation }, deviceId) {
  if (!GENERATIONS.some((item) => item.id === generation)) {
    fail("bad_generation", "世代を選んでください");
  }
  if (room.players.length >= MAX_PLAYERS) fail("room_full", "この部屋は満員です");
  if (room.players.filter((player) => player.deviceId === deviceId).length >= MAX_PLAYERS_PER_DEVICE) {
    fail("device_full", `1台で参加できるのは${MAX_PLAYERS_PER_DEVICE}人までです`);
  }
  room.players.push({ id: newPlayerId(), deviceId, name: parseName(room, name), generation, score: 0 });
}

function answer(room, input, deviceId) {
  const player = room.players.find((item) => item.id === input.playerId && item.deviceId === deviceId);
  if (!player) fail("not_your_player", "この端末の参加者ではありません");
  if (room.phase !== "answering" || room.round.id !== input.roundId) {
    fail("closed", "この問題は締め切られました");
  }
  if (typeof input.yes !== "boolean") fail("bad_answer", "YESかNOを選んでください");
  if (!Number.isInteger(input.guess) || input.guess < 0 || input.guess > room.players.length) {
    fail("bad_guess", `予想は0〜${room.players.length}人で入力してください`);
  }
  room.round.answers.set(player.id, { yes: input.yes, guess: input.guess });
}

// ---- 司会者の操作 --------------------------------------------------------

function allTopics(room) {
  return [...room.customTopics, ...BUILTIN_TOPICS];
}

function startTopic(room, { topicId }) {
  if (room.phase !== "lobby" && room.phase !== "ranking") fail("bad_phase", "今はお題を出せません");
  if (room.roundsCompleted >= room.totalRounds) fail("bad_phase", "すべての問題が終わりました");
  if (room.players.length === 0) fail("no_players", "参加者がまだいません");
  const topic = allTopics(room).find((item) => item.id === topicId);
  if (!topic) fail("bad_topic", "お題が見つかりません");

  const number = room.roundsCompleted + 1;
  room.round = {
    id: ++room.lastRoundId,
    number,
    isFinal: number === room.totalRounds,
    topic: { ...topic },
    firstUse: !room.usedTopicIds.has(topic.id),
    answers: new Map(),
    result: null,
  };
  room.usedTopicIds.add(topic.id);
  room.phase = "answering";
}

/**
 * 締め切った時点で結果を確定する。あとから参加者を削除しても人数を数え直さない。
 * 数え直すと、人数の差から削除した人の YES/NO が分かってしまう。
 */
function closeRound(room) {
  const { round } = room;
  if (round.answers.size === 0) fail("no_answers", "まだ誰も回答していません");
  const answered = room.players
    .filter((player) => round.answers.has(player.id))
    .map((player) => ({ id: player.id, generation: player.generation, ...round.answers.get(player.id) }));
  const yesCount = answered.filter((answer) => answer.yes).length;
  round.result = {
    yesCount,
    answeredCount: answered.length,
    memberIds: new Set(room.players.map((player) => player.id)),
    scores: scoreGuesses(answered, yesCount, round.isFinal ? 2 : 1),
    generations: groupGenerations(answered),
  };
  // 集計が済んだ個人の YES/NO は、もう必要ないので捨てる。
  for (const id of round.answers.keys()) round.answers.set(id, null);
  room.roundsCompleted = round.number;
  room.phase = "closed";
}

function cancelRound(room) {
  if (room.round.firstUse) room.usedTopicIds.delete(room.round.topic.id);
  room.round = null;
  room.phase = room.roundsCompleted === 0 ? "lobby" : "ranking";
}

const NEXT_PHASE = {
  closed: "reveal_count",
  reveal_count: "reveal_winners",
  reveal_winners: "reveal_generations",
  reveal_generations: "ranking",
  final_third: "final_second",
  final_second: "finished",
};

/** 最終結果の途中の場面と、そこで発表する順位。 */
const FINAL_RANKS = { final_third: 3, final_second: 2 };

/** 最終結果の場面へ移る。同点などで該当者のいない順位は飛ばす。 */
function goToFinal(room, first = "final_third") {
  const ranks = new Set(rankPlayers(room.players).map(({ rank }) => rank));
  let phase = first;
  while (phase !== "finished" && !ranks.has(FINAL_RANKS[phase])) phase = NEXT_PHASE[phase];
  room.round = null;
  room.phase = phase;
}

function advance(room) {
  const next = NEXT_PHASE[room.phase];
  if (!next) fail("bad_phase", "今は次へ進めません");
  // 最終問題のあとにランキングを出すと優勝者が先に分かるので、そのまま最終結果の発表に入る。
  if (next === "ranking" && room.round.isFinal) return goToFinal(room);
  if (room.phase in FINAL_RANKS) return goToFinal(room, next);
  if (next === "reveal_winners") {
    // 発表前に合計点から結果が分からないよう、ここで初めて加点する。
    for (const { id, points } of room.round.result.scores) {
      const player = room.players.find((item) => item.id === id);
      if (player) player.score += points;
    }
  }
  room.phase = next;
}

function requireAnswering(room, action) {
  if (room.phase !== "answering" || room.round.id !== action.roundId) {
    fail("bad_phase", "この問題はもう受付中ではありません");
  }
}

/** 次に追加するお題の id。司会者画面が、追加したお題をそのまま選べるように先に知らせる。 */
const nextTopicId = (room) => `c${room.lastTopicId + 1}`;

function findPlayer(room, id) {
  return room.players.find((player) => player.id === id) ?? fail("no_player", "参加者が見つかりません");
}

const hostActions = {
  start_topic: startTopic,
  close(room, action) {
    requireAnswering(room, action);
    closeRound(room);
  },
  cancel(room, action) {
    requireAnswering(room, action);
    cancelRound(room);
  },
  advance(room, action) {
    // 二度押しで発表を飛ばさないよう、押した時点の画面と一致するときだけ進める。
    if (action.from !== room.phase) fail("stale", "画面が切り替わりました。もう一度確認してください");
    advance(room);
  },
  finish(room) {
    if (room.phase !== "ranking") fail("bad_phase", "最終結果はランキングのあとに出せます");
    goToFinal(room);
  },
  replay(room) {
    if (room.phase !== "finished") fail("bad_phase", "今はやり直せません");
    for (const player of room.players) player.score = 0;
    room.roundsCompleted = 0;
    room.phase = "lobby";
  },
  set_rounds(room, { totalRounds }) {
    if (room.phase !== "lobby" && room.phase !== "ranking") fail("bad_phase", "今は問題数を変更できません");
    // 最終問題のあとに延ばすと、得点2倍の問題が2回になる。
    if (room.phase === "ranking" && room.roundsCompleted >= room.totalRounds) {
      fail("bad_phase", "最終問題のあとは問題数を変更できません");
    }
    const value = parseRounds(totalRounds);
    if (value <= room.roundsCompleted) fail("bad_rounds", "終わった問題より少なくはできません");
    room.totalRounds = value;
  },
  add_topic(room, { text }) {
    if (room.customTopics.length >= MAX_CUSTOM_TOPICS) fail("too_many_topics", "追加できるお題の上限です");
    const topic = { id: nextTopicId(room), text: parseTopic(text) };
    room.lastTopicId += 1;
    room.customTopics.unshift(topic);
  },
  remove_topic(room, { topicId }) {
    const index = room.customTopics.findIndex((topic) => topic.id === topicId);
    if (index === -1) fail("bad_topic", "追加したお題だけ削除できます");
    room.customTopics.splice(index, 1);
  },
  rename_player(room, { playerId, name }) {
    const player = findPlayer(room, playerId);
    player.name = parseName(room, name, player.id);
  },
  remove_player(room, { playerId }) {
    const player = findPlayer(room, playerId);
    room.players.splice(room.players.indexOf(player), 1);
    if (room.phase === "answering") room.round.answers.delete(player.id);
  },
};

// ---- 受信者ごとの公開状態 ------------------------------------------------

const COUNT_PHASES = new Set(["reveal_count", "reveal_winners", "reveal_generations", "ranking"]);
const SCORE_PHASES = new Set(["reveal_winners", "reveal_generations", "ranking"]);

/** 手元の端末に、本人の予想だけを見せる場面。 */
const GUESS_PHASES = new Set(["closed", "reveal_count"]);

/** 最終問題の加点から優勝の発表まで、合計点は誰にも送らない。順位が先に分かってしまう。 */
const hidesScores = (room) =>
  room.phase in FINAL_RANKS || Boolean(room.round?.isFinal && SCORE_PHASES.has(room.phase));

/** 今の場面までに発表した順位だけ。 */
function announcedRanking(room) {
  if (room.phase === "ranking" || room.phase === "finished") return rankPlayers(room.players);
  const from = FINAL_RANKS[room.phase];
  return from ? rankPlayers(room.players).filter(({ rank }) => rank >= from && rank <= 3) : null;
}

const hasAnswered = (room, player) => room.round?.answers.has(player.id) ?? false;

/** どの受信者に送ってもよい共通部分。 */
function buildCommon(room, { code }) {
  const { round } = room;
  return {
    code,
    phase: room.phase,
    playerCount: room.players.length,
    totalRounds: room.totalRounds,
    roundsCompleted: room.roundsCompleted,
    round: round && {
      id: round.id,
      number: round.number,
      isFinal: round.isFinal,
      topicText: round.topic.text,
      answeredCount: round.result?.answeredCount ?? round.answers.size,
    },
  };
}

/** 大画面と司会者画面に出す発表内容。まだ発表していない項目は null。 */
function buildReveal(room) {
  const result = room.round?.result;
  const show = (allowed, value) => (result && allowed ? value() : null);
  return {
    yesCount: show(COUNT_PHASES.has(room.phase), () => result.yesCount),
    winners: show(room.phase === "reveal_winners", () =>
      result.scores.flatMap(({ id, guess, place, points }) => {
        const player = room.players.find((item) => item.id === id);
        return place && player ? [{ id, name: player.name, guess, place, points }] : [];
      }),
    ),
    generations: show(room.phase === "reveal_generations", () => ({
      groups:
        result.generations?.map(({ generations, total, yes }) => ({ generations: [...generations], total, yes })) ??
        null,
    })),
    ranking: announcedRanking(room),
  };
}

function buildProjectorView(room, _connectionId, info) {
  return {
    role: "projector",
    ...buildCommon(room, info),
    ...buildReveal(room),
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      answered: hasAnswered(room, player),
    })),
  };
}

/** @param {Set<string>} connected 接続中の端末の deviceId。画面には真偽値だけを送る。 */
function buildHostView(room, connected, info) {
  return {
    role: "host",
    ...buildCommon(room, info),
    ...buildReveal(room),
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      score: hidesScores(room) ? null : player.score,
      answered: hasAnswered(room, player),
      connected: connected.has(player.deviceId),
    })),
    topics: allTopics(room).map(({ id, text }) => ({
      id,
      text,
      used: room.usedTopicIds.has(id),
      custom: id.startsWith("c"),
    })),
    nextTopicId: nextTopicId(room),
  };
}

/** 発表を待つ間の、本人の予想。当たり外れが分かるものは入れない。 */
function buildOwnGuess(room, player) {
  const result = room.round?.result;
  if (!result || !GUESS_PHASES.has(room.phase)) return null;
  const score = result.scores.find((item) => item.id === player.id);
  if (score) return { status: "answered", guess: score.guess };
  return { status: result.memberIds.has(player.id) ? "missed" : "late", guess: null };
}

function buildOwnResult(room, player) {
  const result = room.round?.result;
  if (!result || !SCORE_PHASES.has(room.phase)) return null;
  const score = result.scores.find((item) => item.id === player.id);
  if (score) return { status: "answered", guess: score.guess, place: score.place, points: score.points };
  return { status: result.memberIds.has(player.id) ? "missed" : "late", guess: null, place: null, points: 0 };
}

/** 参加者の端末には、その端末に登録した人のことだけを送る。本人の YES/NO も送り返さない。 */
function buildPlayerView(room, deviceId, info) {
  const ranking = room.phase === "ranking" || room.phase === "finished" ? rankPlayers(room.players) : [];
  return {
    role: "player",
    ...buildCommon(room, info),
    // 大画面のカウントアップより先に手元で答えが見えないよう、1つ後の場面から送る。
    yesCount: room.round?.result && SCORE_PHASES.has(room.phase) ? room.round.result.yesCount : null,
    me: room.players
      .filter((player) => player.deviceId === deviceId)
      .map((player) => ({
        id: player.id,
        name: player.name,
        score: hidesScores(room) ? null : player.score,
        answered: hasAnswered(room, player),
        ownGuess: buildOwnGuess(room, player),
        result: buildOwnResult(room, player),
        rank: ranking.find((item) => item.id === player.id)?.rank ?? null,
      })),
  };
}

// ---- 復元 ----------------------------------------------------------------

const isText = (value) => typeof value === "string" && value.length > 0;
const isCount = (value) => Number.isInteger(value) && value >= 0;

function check(ok) {
  if (!ok) throw new Error("保存された状態の形が正しくありません");
}

/** ファイルから戻した状態が、続きから遊べる形かを確かめる。 */
function restoreState(room) {
  check(room && PHASES.has(room.phase));
  check([room.totalRounds, room.roundsCompleted, room.lastRoundId, room.lastTopicId].every(isCount));
  check([room.players, room.customTopics].every(Array.isArray) && room.usedTopicIds instanceof Set);
  check(
    room.players.every(
      (player) => [player?.id, player?.deviceId, player?.name, player?.generation].every(isText) && isCount(player.score),
    ),
  );
  check(room.customTopics.every((topic) => isText(topic?.id) && isText(topic.text)));

  const { round } = room;
  const settled = ["closed", "reveal_count", "reveal_winners", "reveal_generations"].includes(room.phase);
  check(round || (!settled && room.phase !== "answering"));
  if (round) {
    check(isCount(round.id) && isCount(round.number) && isText(round.topic?.text) && round.answers instanceof Map);
    check(!settled || round.result);
    if (round.result) check(round.result.memberIds instanceof Set && Array.isArray(round.result.scores));
  }
  return room;
}

export const game = {
  createState,
  hostActions,
  playerActions: { join, answer },
  views: { host: buildHostView, projector: buildProjectorView, player: buildPlayerView },
  restoreState,
};

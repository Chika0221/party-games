/** ゲームの決まり。通信のことは知らない。 */
import { randomInt } from "node:crypto";
import { GameError } from "party-kit/server";
import {
  EXTEND_MS, GENRE_MAX, GRACE_MS, GROUP_SIZE_DEFAULT, GROUP_SIZES, GUESS_MAX, GUESS_MS, LAPS, MAX_PLAYERS, MIN_PLAYERS,
  NAME_MAX, OFFLINE_MS, POINTS, ROUNDS_DEFAULT, ROUNDS_MAX, ROUNDS_MIN, TALK_LEFT_MAX_MS, TALK_MS, TURN_MS, VOTE_MS, WORD_MAX, groupSizes,
} from "../shared/constants.mjs";
import { strokeProblem } from "../shared/stroke.mjs";
import { TOPICS, matchesWord, normalizeWord } from "../shared/topics.mjs";

const PHASES = ["lobby", "brief", "draw", "talk", "vote", "guess", "judge", "show", "result", "final"];
/** 勝負の途中。ここまでは、人が減ると結果が変わる。 */
const PLAYING = ["brief", "draw", "talk", "vote", "guess", "judge"];
/** 答えを明かしたあと。 */
const REVEALED = ["show", "result", "final"];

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
  totalRounds: ROUNDS_DEFAULT,
  /** 次の回で組を替えるか。 */
  shuffle: false,
  /** 前の回の組。参加者の id の配列。 */
  seats: [],
  /** 出したお題。 */
  used: new Set(),
  lastRoundId: 0,
  /** 結果まで終えた回の数。 */
  played: 0,
  /**
   * 今の回。votes は投票した人 → 相手、guesses は見つかったニセ画家 → { text, auto, correct }。
   * groups は {
   *   members: [{ id, name, no }] 描く順, forger: id, hidden,
   *   queue: [id] 残りの番（先頭がいま描く人）, turnNo, turn: { startedAt, endsAt } | null,
   *   strokes: [{ no, points, erased }], found, result }。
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

/** ニセ画家と描く順を決める。ニセ画家は、1番目にはならない。 */
function makeGroup(state, seat, connected) {
  const deck = shuffled(seat);
  // 切断中の人がニセ画家になると勝負にならないので、つながっている人から先に選ぶ。
  const forger = deck.find((id) => connected.has(id)) ?? deck[0];
  const order = shuffled(seat.filter((id) => id !== forger));
  order.splice(1 + randomInt(order.length), 0, forger);
  return {
    members: order.map((id, i) => ({ id, name: state.players.find((p) => p.id === id).name, no: i + 1 })),
    forger, hidden: false,
    queue: Array.from({ length: LAPS }, () => order).flat(), turnNo: 0, turn: null,
    strokes: [], found: null, result: null,
  };
}

function drawTopic(state) {
  let rest = TOPICS.filter(({ word }) => !state.used.has(word.text));
  if (rest.length === 0) {
    state.used.clear();
    rest = TOPICS;
  }
  const topic = rest[randomInt(rest.length)];
  state.used.add(topic.word.text);
  return topic;
}

function parseCustom(custom) {
  const genre = parseText(custom?.genre, GENRE_MAX, "ジャンル");
  const text = parseText(custom?.word, WORD_MAX, "お題");
  const key = normalizeWord(text);
  if (!key) fail("記号だけのお題は使えません");
  if (normalizeWord(genre).includes(key)) fail("ジャンルは全員に見えます。お題を入れないでください");
  return { genre, word: { text, yomi: null, aliases: [] } };
}

/** いま選べる回数の下限。終わった回より少なくはできない。変えられない場面では null。 */
function roundsMin({ phase, played, totalRounds }) {
  if (phase === "lobby") return ROUNDS_MIN;
  return phase === "result" && played < totalRounds ? played + 1 : null;
}

// ---- 回の進行 --------------------------------------------------------------

const has = (group, id) => group.members.some((m) => m.id === id);
const groupOf = (round, id) => round?.groups.find((group) => has(group, id));

/** 人が減って、もう勝負にならない組。 */
const isDrawn = (group) => group.members.length < MIN_PLAYERS || !has(group, group.forger);

/** 最多票が1人だけで、それがニセ画家なら、見つかった。 */
export function isCaught(targets, forger) {
  const counts = new Map();
  for (const id of targets) counts.set(id, (counts.get(id) ?? 0) + 1);
  const most = counts.get(forger) ?? 0;
  return most > 0 && [...counts].every(([id, count]) => id === forger || count < most);
}

const votesIn = (round, group) => group.members.filter((m) => round.votes.has(m.id)).map((m) => round.votes.get(m.id));

/** 逆転の答えを入れられるニセ画家。 */
const guessers = (round) => round.groups.filter((g) => g.found && !isDrawn(g)).map((g) => g.forger);

function enter(state, phase, startsAt = null, lengthMs = 0) {
  state.phase = phase;
  state.round.startedAt = startsAt;
  state.round.endsAt = startsAt === null ? null : startsAt + lengthMs;
}

/** 列の先頭の人の番を始める。だれもいなければ、その組は描き終わり。 */
function startTurn(group, { now, connected }) {
  if (group.queue.length === 0) {
    group.turn = null;
    return;
  }
  const length = connected.has(group.queue[0]) ? TURN_MS : OFFLINE_MS;
  group.turnNo += 1;
  group.turn = { startedAt: now(), endsAt: now() + length + GRACE_MS };
}

function endTurn(group, info) {
  group.queue.shift();
  startTurn(group, info);
}

function closeVote(state, now) {
  const { round } = state;
  for (const group of round.groups) group.found = !isDrawn(group) && isCaught(votesIn(round, group), group.forger);
  if (guessers(round).length > 0) enter(state, "guess", now, GUESS_MS);
  else enter(state, "judge");
}

function startTalk(state, now) {
  for (const group of state.round.groups) group.turn = null;
  enter(state, "talk", now, TALK_MS);
}

/** 待つ相手がいなくなったら、先へ進める。 */
function skipIfDone(state, now) {
  const { round, phase } = state;
  if (["brief", "draw", "talk", "vote"].includes(phase) && round.groups.every(isDrawn)) {
    for (const group of round.groups) Object.assign(group, { found: false, turn: null });
    enter(state, "judge");
  } else if (phase === "draw" && round.groups.every((group) => isDrawn(group) || group.turn === null)) {
    startTalk(state, now);
  } else if (phase === "guess" && guessers(round).every((id) => round.guesses.has(id))) {
    enter(state, "judge");
  }
}

function settle(round, group) {
  const forger = group.members.find((m) => m.id === group.forger);
  const guess = group.found ? round.guesses.get(group.forger) : undefined;
  const outcome = isDrawn(group) ? "draw" : !group.found ? "escaped" : guess?.correct ? "reversed" : "caught";
  const targets = votesIn(round, group);
  return {
    outcome,
    forger: forger ? { no: forger.no, name: forger.name } : null,
    members: group.members.map(({ id, name }) => {
      const isForger = id === group.forger;
      const target = round.votes.get(id);
      let points = 0;
      if (outcome !== "draw" && isForger) points = outcome === "caught" ? 0 : POINTS[outcome];
      if (outcome !== "draw" && !isForger) {
        points = (outcome === "caught" ? POINTS.paintersWin : 0) + (target === group.forger ? POINTS.goodVote : 0);
      }
      return {
        id, name, forger: isForger, points, votes: targets.filter((t) => t === id).length,
        votedFor: group.members.find((m) => m.id === target)?.name ?? null,
      };
    }),
    guess: guess ? { text: guess.text, correct: guess.correct } : null,
  };
}

/** 全部の組を見せ終わったら、得点を足す。除幕の途中では、点の増え方から結果が分かってしまう。 */
function finishShow(state) {
  for (const { id, points } of state.round.groups.flatMap((group) => group.result.members)) {
    const player = state.players.find((p) => p.id === id);
    if (player) player.score += points;
  }
  state.played += 1;
  state.round.showIndex = null;
  state.phase = "result";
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

/** 司会者が選んだ組。絵を片付けるのは、描き始めてから次の回まで、いつでもできる。 */
function requirePicture(state, index) {
  if (!state.round || state.phase === "final") fail("絵がありません", "bad_phase");
  return state.round.groups[Number.isInteger(index) ? index : -1] ?? fail("組が見つかりません");
}

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.id === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseText(name, NAME_MAX, "ニックネーム");
    if (state.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    state.players.push({ id: deviceId, name: text, score: 0 });
  },

  /** お題を見たことを、司会者に知らせる。 */
  seen(state, { roundId }, deviceId) {
    requireSeat(state, roundId, deviceId, "brief", "draw", "talk", "vote");
    state.round.seen.add(deviceId);
  },

  /** 決定した1筆。turn は番の通し番号で、前の番の線が遅れて届いても混ざらないようにする。 */
  stroke(state, { roundId, turn, points }, deviceId, info) {
    const group = requireSeat(state, roundId, deviceId, "draw");
    if (!group.turn || group.queue[0] !== deviceId || group.turnNo !== turn) fail("いまは、あなたの番ではありません", "bad_phase");
    const problem = strokeProblem(points);
    if (problem) fail(problem);
    group.strokes.push({ no: group.members.find((m) => m.id === deviceId).no, points: [...points], erased: false });
    endTurn(group, info);
    skipIfDone(state, info.now());
  },

  vote(state, { roundId, targetId }, deviceId) {
    const group = requireSeat(state, roundId, deviceId, "vote");
    if (targetId === deviceId) fail("自分には投票できません");
    if (!has(group, targetId)) fail("同じ組の人を選んでください");
    state.round.votes.set(deviceId, targetId);
  },

  guess(state, { roundId, text }, deviceId, { now }) {
    requireSeat(state, roundId, deviceId, "guess");
    const { round } = state;
    if (!guessers(round).includes(deviceId)) fail("この画面ではできない操作です", "forbidden");
    if (round.guesses.has(deviceId)) fail("答えは1回だけです");
    const answer = parseText(text, GUESS_MAX, "答え");
    const auto = matchesWord(answer, round.topic.word);
    round.guesses.set(deviceId, { text: answer, auto, correct: auto });
    skipIfDone(state, now());
  },
};

const hostActions = {
  configure(state, { groupSize, shuffle }) {
    requirePhase(state, "lobby", "result");
    const next = {
      groupSize: parseChoice(groupSize ?? state.groupSize, GROUP_SIZES),
      shuffle: parseChoice(shuffle ?? state.shuffle, [true, false]),
    };
    Object.assign(state, next);
  },

  set_rounds(state, { totalRounds }) {
    const min = roundsMin(state) ?? fail("いまは回数を変えられません", "bad_phase");
    if (!Number.isInteger(totalRounds) || totalRounds < min || totalRounds > ROUNDS_MAX) fail(`回数は${min}〜${ROUNDS_MAX}回で選んでください`);
    state.totalRounds = totalRounds;
  },

  /** 組を分けて、お題を配る。custom があれば、そのお題を使う。 */
  start(state, { custom }, { connected }) {
    requirePhase(state, "lobby", "result");
    if (state.played >= state.totalRounds) fail("最後の回が終わりました。合計の順位を発表してください", "bad_phase");
    if (state.players.length < MIN_PLAYERS) fail(`${MIN_PLAYERS}人から始められます`);
    const topic = custom === undefined ? drawTopic(state) : parseCustom(custom);
    state.seats = makeSeats(state);
    state.round = {
      id: ++state.lastRoundId, number: state.played + 1, custom: custom !== undefined, topic,
      groups: state.seats.map((seat) => makeGroup(state, seat, connected)),
      seen: new Set(), votes: new Map(), guesses: new Map(), startedAt: null, endsAt: null, showIndex: null,
    };
    state.phase = "brief";
  },

  draw(state, _payload, info) {
    requirePhase(state, "brief");
    enter(state, "draw");
    for (const group of state.round.groups) if (!isDrawn(group)) startTurn(group, info);
  },

  /** 止まっている組の、いまの番を飛ばす。 */
  skip(state, { group: index, turn }, info) {
    requirePhase(state, "draw");
    const group = requirePicture(state, index);
    if (!group.turn || group.turnNo !== turn) fail("もう次の人の番になっています", "bad_phase");
    endTurn(group, info);
    skipIfDone(state, info.now());
  },

  /** 描き終わっていない組があっても、話し合いへ進める。 */
  talk(state, _payload, { now }) {
    requirePhase(state, "draw");
    startTalk(state, now());
  },

  extend(state, _payload, { now }) {
    requirePhase(state, "talk");
    if (state.round.endsAt + EXTEND_MS - now() > TALK_LEFT_MAX_MS) fail("これ以上はのばせません");
    state.round.endsAt += EXTEND_MS;
  },

  endTalk(state, _payload, { now }) {
    requirePhase(state, "talk");
    enter(state, "vote", now(), VOTE_MS);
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

  /** 結果を決めて、A組の除幕を始める。 */
  reveal(state) {
    requirePhase(state, "judge");
    for (const group of state.round.groups) group.result = settle(state.round, group);
    state.round.showIndex = 0;
    state.phase = "show";
  },

  /** 次の組を見せる。from は、二度押しで組を飛ばさないための確認。 */
  next(state, { from }) {
    requirePhase(state, "show");
    if (from !== state.round.showIndex) fail("もう次の組になっています", "bad_phase");
    if (from + 1 < state.round.groups.length) state.round.showIndex += 1;
    else finishShow(state);
  },

  /** 残りの組を飛ばして、全部の絵を並べる。 */
  showAll(state) {
    requirePhase(state, "show");
    finishShow(state);
  },

  /** 絵をまるごと、大画面に出さない。 */
  hide(state, { group, hidden }) {
    requirePicture(state, group).hidden = parseChoice(hidden, [true, false]);
  },

  /** 1筆だけ消す。司会者以外のどの画面からも消える。 */
  erase(state, { group, index, erased }) {
    const stroke = requirePicture(state, group).strokes[Number.isInteger(index) ? index : -1] ?? fail("線が見つかりません");
    stroke.erased = parseChoice(erased, [true, false]);
  },

  /** お題がばれたときなどに、この回をなかったことにする。得点は変わらない。 */
  cancel(state) {
    requirePhase(state, ...PLAYING);
    state.round = null;
    state.phase = "lobby";
  },

  /** 合計の順位を発表する。最後の回の前でも、ここで終われる。 */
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

  remove(state, { playerId }, info) {
    if (!state.players.some((p) => p.id === playerId)) fail("参加者が見つかりません");
    state.players = state.players.filter((p) => p.id !== playerId);
    if (!PLAYING.includes(state.phase)) return;
    const { round } = state;
    const group = groupOf(round, playerId);
    if (!group) return;
    const drawing = group.turn !== null && group.queue[0] === playerId;
    group.members = group.members.filter((m) => m.id !== playerId);
    group.queue = group.queue.filter((id) => id !== playerId);
    if (isDrawn(group)) group.turn = null;
    else if (drawing) startTurn(group, info);
    round.seen.delete(playerId);
    round.guesses.delete(playerId);
    for (const [voter, target] of round.votes) {
      if (voter === playerId || target === playerId) round.votes.delete(voter);
    }
    skipIfDone(state, info.now());
  },
};

// ---- 時間と接続 --------------------------------------------------------------

const timers = {
  phase: {
    at: ({ round }) => round?.endsAt ?? null,
    run(state, { now }) {
      if (state.phase === "talk") enter(state, "vote", now(), VOTE_MS);
      else if (state.phase === "vote") closeVote(state, now());
      else if (state.phase === "guess") enter(state, "judge");
    },
  },
  /** 組ごとの番。いちばん早い締め切りだけを待つ。 */
  turns: {
    at({ phase, round }) {
      const ends = phase === "draw" ? round.groups.flatMap((g) => (g.turn ? [g.turn.endsAt] : [])) : [];
      return ends.length > 0 ? Math.min(...ends) : null;
    },
    run(state, info) {
      for (const group of state.round.groups) if (group.turn && group.turn.endsAt <= info.now()) endTurn(group, info);
      skipIfDone(state, info.now());
    },
  },
};

/** 自分の番に切断した人は短く待つ。戻ってきたら、元の締め切りに戻す。 */
function onConnectionChange(state, { role, id, connected }, { now }) {
  if (role !== "player" || state.phase !== "draw") return;
  const group = groupOf(state.round, id);
  if (!group?.turn || group.queue[0] !== id) return;
  group.turn.endsAt = connected
    ? group.turn.startedAt + TURN_MS + GRACE_MS
    : Math.min(group.turn.endsAt, now() + OFFLINE_MS + GRACE_MS);
}

// ---- 画面へ送る内容 ----------------------------------------------------------

const toWord = ({ text, yomi }) => ({ text, yomi });

export function rank(players) {
  return players
    .map(({ id, name, score }) => ({ id, name, score, rank: 1 + players.filter((p) => p.score > score).length }))
    .sort((a, b) => a.rank - b.rank);
}

/** 司会者には消した線も送る。ほかの画面には、残した線だけを送る。 */
function strokesFor(group, forHost) {
  return group.strokes
    .map(({ no, points, erased }, index) => ({ index, no, points, ...(forHost && { erased }) }))
    .filter(({ index }) => forHost || !group.strokes[index].erased);
}

/** 組のようす。ニセ画家と投票の中身は、除幕まで入れない。strokes は呼ぶ側が決める。 */
function groupCard(state, index, now, strokes) {
  const { round, phase } = state;
  const group = round.groups[index];
  const count = (ids) => group.members.filter((m) => ids.has(m.id)).length;
  const { turn, queue, members } = group;
  const turnsTotal = members.length * LAPS;
  return {
    index,
    members: members.map(({ id, name, no }) => ({ id, name, no })),
    drawn: isDrawn(group),
    hidden: group.hidden,
    seen: count(round.seen),
    voted: count(round.votes),
    turnsDone: turnsTotal - queue.length,
    turnsTotal,
    turn: turn && {
      no: group.turnNo, playerId: queue[0], nextId: queue[1] ?? null,
      lap: LAPS - Math.ceil(queue.length / members.length) + 1,
      clock: { leftMs: Math.max(0, turn.endsAt - GRACE_MS - now), totalMs: TURN_MS },
    },
    strokes,
    found: group.found,
    guessDone: round.guesses.has(group.forger),
    result: REVEALED.includes(phase) ? group.result : null,
  };
}

/** 全員に見せてよい情報。word は、司会者と除幕のあとだけ入れる。 */
function publicView(state, now, isHost = false) {
  const { phase, players, round } = state;
  const active = round?.groups.filter((g) => !isDrawn(g)).flatMap((g) => g.members) ?? [];
  const running = round && round.endsAt !== null;
  return {
    phase,
    playerCount: players.length,
    totalRounds: state.totalRounds,
    groupCount: round?.groups.length ?? 0,
    clock: running ? { leftMs: Math.max(0, round.endsAt - now), totalMs: round.endsAt - round.startedAt } : null,
    round: round && {
      id: round.id, number: round.number, custom: round.custom, genre: round.topic.genre,
      total: active.length,
      seen: active.filter((m) => round.seen.has(m.id)).length,
      voted: active.filter((m) => round.votes.has(m.id)).length,
      word: isHost || REVEALED.includes(phase) ? toWord(round.topic.word) : null,
      showIndex: round.showIndex,
    },
  };
}

function judgements({ phase, round }) {
  if (phase !== "judge") return [];
  return round.groups.flatMap((group, index) => {
    if (!group.found || isDrawn(group)) return [];
    const guess = round.guesses.get(group.forger);
    return [{
      playerId: group.forger, name: group.members.find((m) => m.id === group.forger).name, group: index,
      text: guess?.text ?? null, correct: guess?.correct ?? false, auto: guess?.auto ?? false,
    }];
  });
}

/** 大画面に出す組。絵が入るのは、除幕と結果の場面だけ。 */
function projectorCards(state, now) {
  const { phase, round } = state;
  if (!round || phase === "final") return [];
  const shown = phase === "show" ? [round.showIndex] : round.groups.keys().toArray();
  const open = phase === "show" || phase === "result";
  return shown.map((i) => groupCard(state, i, now, open && !round.groups[i].hidden ? strokesFor(round.groups[i], false) : null));
}

const views = {
  host: (state, connected, info) => ({
    ...publicView(state, info.now(), true),
    settings: { groupSize: state.groupSize, shuffle: state.shuffle },
    groups: state.round?.groups.map((group, i) => groupCard(state, i, info.now(), strokesFor(group, true))) ?? [],
    players: state.players.map(({ id, name, score }) => {
      const group = state.round?.groups.findIndex((g) => has(g, id)) ?? -1;
      return {
        id, name, score, online: connected.has(id), group: group < 0 ? null : group,
        seen: state.round?.seen.has(id) ?? false, voted: state.round?.votes.has(id) ?? false,
      };
    }),
    judgements: judgements(state),
    roundsMin: roundsMin(state),
    topicsLeft: TOPICS.length - state.used.size,
  }),

  projector: (state, _connectionId, info) => ({
    ...publicView(state, info.now()),
    players: state.phase === "lobby" ? state.players.map(({ id, name }) => ({ id, name })) : [],
    groups: projectorCards(state, info.now()),
    standings: state.phase === "final" ? rank(state.players) : null,
  }),

  player(state, deviceId, info) {
    const { phase, round } = state;
    const me = rank(state.players).find((p) => p.id === deviceId);
    const index = me && round ? round.groups.findIndex((g) => has(g, deviceId)) : -1;
    const group = round?.groups[index];
    const isForger = group?.forger === deviceId;
    // 除幕の前に手元で結果が見えないよう、自分の組の結果は最後にまとめて送る。
    const card = group && groupCard(state, index, info.now(), ["draw", "talk", "vote", "guess", "result"].includes(phase) ? strokesFor(group, false) : null);
    return {
      ...publicView(state, info.now()),
      me: me
        ? {
            ...me,
            role: group ? (isForger ? "forger" : "painter") : null,
            word: group && !isForger ? toWord(round.topic.word) : null,
            seen: round?.seen.has(deviceId) ?? false,
            vote: round?.votes.get(deviceId) ?? null,
            canGuess: phase === "guess" && guessers(round).includes(deviceId),
            guess: round?.guesses.get(deviceId)?.text ?? null,
          }
        : null,
      group: card ? { ...card, result: phase === "show" ? null : card.result } : null,
    };
  },
};

/** 保存したファイルの形が違うときは例外を投げ、party-kit に退避を任せる。 */
function restoreState(saved) {
  const isText = (value) => typeof value === "string" && value.length > 0;
  const isCount = (value) => Number.isInteger(value) && value >= 0;
  const isTime = (value) => value === null || Number.isFinite(value);
  const isStroke = (stroke) => isCount(stroke?.no) && strokeProblem(stroke.points) === null && typeof stroke.erased === "boolean";
  const isGroup = (group) =>
    Array.isArray(group?.members) && group.members.every((m) => isText(m?.id) && isText(m.name) && isCount(m.no)) &&
    isText(group.forger) && typeof group.hidden === "boolean" &&
    Array.isArray(group.queue) && (group.queue.every((id) => has(group, id)) || !PLAYING.includes(saved.phase)) && isCount(group.turnNo) &&
    (group.turn === null || (saved.phase === "draw" && group.queue.length > 0 && Number.isFinite(group.turn?.startedAt) && Number.isFinite(group.turn.endsAt))) &&
    Array.isArray(group.strokes) && group.strokes.every(isStroke) &&
    (REVEALED.includes(saved.phase) ? Array.isArray(group.result?.members) : group.result === null);
  const isRound = (round) =>
    isCount(round?.id) && isCount(round.number) &&
    isText(round.topic?.genre) && isText(round.topic.word?.text) && Array.isArray(round.topic.word.aliases) &&
    Array.isArray(round.groups) && round.groups.every(isGroup) &&
    round.seen instanceof Set && round.votes instanceof Map && round.guesses instanceof Map &&
    isTime(round.startedAt) && isTime(round.endsAt) &&
    (!["talk", "vote", "guess"].includes(saved.phase) || round.endsAt !== null) &&
    (saved.phase === "show" ? isCount(round.showIndex) && round.showIndex < round.groups.length : round.showIndex === null);
  const ok =
    PHASES.includes(saved?.phase) &&
    GROUP_SIZES.includes(saved.groupSize) && typeof saved.shuffle === "boolean" &&
    isCount(saved.totalRounds) && saved.totalRounds >= ROUNDS_MIN && saved.totalRounds <= ROUNDS_MAX &&
    Array.isArray(saved.players) && saved.players.every((p) => isText(p?.id) && isText(p.name) && isCount(p.score)) &&
    Array.isArray(saved.seats) && saved.seats.every(Array.isArray) &&
    saved.used instanceof Set && isCount(saved.lastRoundId) && isCount(saved.played) &&
    (saved.phase === "lobby" ? saved.round === null : isRound(saved.round));
  if (!ok) throw new Error("保存された状態の形が正しくありません");
  return saved;
}

export const game = { createState, hostActions, playerActions, timers, onConnectionChange, views, restoreState };

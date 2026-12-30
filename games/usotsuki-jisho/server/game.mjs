/** ゲームの決まり。通信のことは知らない。 */
import { randomInt } from "node:crypto";
import { GameError } from "party-kit/server";
import {
  BEST_MAX,
  FAKE_MAX,
  FOOLED_MAX,
  GRACE_MS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NAME_MAX,
  OPTIONS_MIN,
  PICK_MAX,
  POINT_HIT,
  POINT_SAME,
  ROUNDS_DEFAULT,
  ROUNDS_MAX,
  ROUNDS_MIN,
  VOTING_MS,
  WORD_MAX,
  WRITING_MS,
  YOMI_MAX,
} from "../shared/constants.mjs";
import { WORDS } from "./words.mjs";

const PHASES = ["lobby", "writing", "check", "voting", "reveal", "best", "scores", "final"];
const LETTERS = "ABCDEF";
/** 起動し直したとき、締め切りまでに少なくとも残す時間。 */
const RESTART_MS = 20_000;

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

/** 空白と句読点の違いを無視して比べるための形。 */
const keyOf = (text) => text.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\s]/gu, "");

/** 意味の文。「。」の有無で本物が分からないよう、終わりの「。」は全部外す。 */
function parseMeaning(value, label) {
  const text = parseText(value, FAKE_MAX, label);
  if (!keyOf(text)) fail(`${label}を文字で入力してください`);
  return text.replace(/[。．\s]+$/u, "");
}

function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const findPlayer = (state, id) => state.players.find((player) => player.id === id);

// ---- 言葉 ----------------------------------------------------------------

/** まだ出していない言葉を1つ選ぶ。全部出したら最初に戻す。 */
function chooseWord(used, exceptId = null) {
  let rest = WORDS.filter(({ id }) => !used.has(id) && id !== exceptId);
  if (rest.length === 0) {
    used.clear();
    rest = WORDS.filter(({ id }) => id !== exceptId);
  }
  return { ...rest[randomInt(rest.length)] };
}

// ---- 進行 ----------------------------------------------------------------

function createState() {
  const usedWords = new Set();
  return {
    phase: "lobby",
    totalRounds: ROUNDS_DEFAULT,
    /** id は端末の公開ID。picked は、うそが選択肢に選ばれた回数。 */
    players: [],
    usedWords,
    next: chooseWord(usedWords),
    /** 終わった回の数。 */
    completed: 0,
    lastRoundId: 0,
    round: null,
  };
}

function startRound(state, { now }) {
  const number = state.completed + 1;
  state.round = {
    id: ++state.lastRoundId,
    number,
    isFinal: number === state.totalRounds,
    word: state.next,
    endsAt: now() + WRITING_MS,
    /** 参加者の id → うそ。 */
    fakes: new Map(),
    /** 同じ文をまとめたうそ。作者が入っているので、そのまま送らない。 */
    groups: [],
    options: [],
    votes: new Map(),
    /** めくる順。 */
    order: [],
    revealed: 0,
    best: [],
    gains: new Map(),
  };
  state.usedWords.add(state.next.id);
  state.next = chooseWord(state.usedWords, state.next.id);
  state.phase = "writing";
}

function closeWriting(state) {
  const { round } = state;
  const realKey = keyOf(round.word.meaning);
  const groups = new Map();
  for (const [id, text] of round.fakes) {
    const key = keyOf(text);
    const group = groups.get(key) ?? { text, authors: [], status: key === realKey ? "same" : "ok" };
    group.authors.push(id);
    groups.set(key, group);
  }
  // 書いた順が分からないように混ぜてから、番号を付ける。
  round.groups = shuffle(groups.values()).map((group, index) => ({ id: `g${index + 1}`, ...group }));
  round.endsAt = null;
  state.phase = "check";
}

/** 選ばれた回数が少ない人のうそを先に、同じ回数ならランダムに選ぶ。 */
function pickGroups(state) {
  const count = ({ authors }) => Math.min(...authors.map((id) => findPlayer(state, id)?.picked ?? 0));
  return shuffle(state.round.groups.filter(({ status }) => status === "ok"))
    .sort((a, b) => count(a) - count(b))
    .slice(0, PICK_MAX);
}

function openVoting(state, { now }) {
  const { round } = state;
  const picked = pickGroups(state);
  for (const id of picked.flatMap(({ authors }) => authors)) {
    const player = findPlayer(state, id);
    if (player) player.picked += 1;
  }
  const options = [
    { kind: "real", text: round.word.meaning, authors: [] },
    ...picked.map(({ text, authors }) => ({ kind: "player", text, authors: [...authors] })),
  ];
  // 司会者が入れた言葉には編集部のうそがないので、ほかの言葉のものを借りる。
  const spare = [...shuffle(round.word.fakes), ...shuffle(WORDS.flatMap(({ fakes }) => fakes))];
  const keys = new Set([...options, ...round.groups].map(({ text }) => keyOf(text)));
  for (const text of spare) {
    if (options.length >= OPTIONS_MIN) break;
    if (keys.has(keyOf(text))) continue;
    keys.add(keyOf(text));
    options.push({ kind: "editor", text, authors: [] });
  }
  // 混ぜてから記号を付けるので、記号と並びから本物は分からない。
  round.options = shuffle(options).map((option, index) => ({ id: LETTERS[index], ...option }));
  const shown = new Set(picked.map(({ id }) => id));
  round.best = shuffle(round.groups.filter(({ id, status }) => status === "ok" && !shown.has(id)))
    .slice(0, BEST_MAX)
    .map(({ text, authors }) => ({ text, authors: [...authors] }));
  round.endsAt = now() + VOTING_MS;
  state.phase = "voting";
}

const votersOf = (round, optionId) => [...round.votes].filter(([, vote]) => vote === optionId).map(([id]) => id);

/** 締め切った時点で、めくる順と得点を決める。点は、本物をめくるまで足さない。 */
function closeVoting(state) {
  const { round } = state;
  const real = round.options.find(({ kind }) => kind === "real");
  const lies = shuffle(round.options.filter((option) => option !== real)).sort(
    (a, b) => votersOf(round, a.id).length - votersOf(round, b.id).length,
  );
  round.order = [...lies, real].map(({ id }) => id);
  const times = round.isFinal ? 2 : 1;
  const sameAuthors = new Set(round.groups.filter(({ status }) => status === "same").flatMap(({ authors }) => authors));
  for (const { id } of state.players) {
    const own = round.options.find(({ authors }) => authors.includes(id));
    const hit = round.votes.get(id) === real.id ? POINT_HIT * times : 0;
    const fooled = own ? Math.min(votersOf(round, own.id).length, FOOLED_MAX) * times : 0;
    const same = sameAuthors.has(id) ? POINT_SAME * times : 0;
    round.gains.set(id, { hit, fooled, same, total: hit + fooled + same });
  }
  round.endsAt = null;
  state.phase = "reveal";
}

const allRevealed = (round) => round.revealed > 0 && round.revealed === round.options.length;

function flip(state) {
  const { round } = state;
  round.revealed += 1;
  if (!allRevealed(round)) return;
  for (const player of state.players) player.score += round.gains.get(player.id)?.total ?? 0;
  state.completed = round.number;
}

const goToRanking = (state) => {
  state.phase = state.round.isFinal ? "final" : "scores";
};

/** 全員が済んだら、締め切りを早める。切断中の人は待たない。 */
function hurry(state, { now, connected }) {
  const { round, phase } = state;
  const done = phase === "writing" ? round.fakes : phase === "voting" ? round.votes : null;
  if (!done?.size) return;
  if (state.players.some(({ id }) => connected.has(id) && !done.has(id))) return;
  round.endsAt = Math.min(round.endsAt, now() + GRACE_MS);
}

// ---- 参加者の操作 --------------------------------------------------------

const playerActions = {
  join(state, { name }, deviceId) {
    if (findPlayer(state, deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseText(name, NAME_MAX, "ニックネーム");
    if (state.players.some((player) => player.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    state.players.push({ id: deviceId, name: text, score: 0, picked: 0 });
  },

  write(state, { roundId, text }, deviceId, context) {
    if (!findPlayer(state, deviceId)) fail("先に参加登録をしてください");
    // 通信が遅れて、次の回に前の回の文が入るのを防ぐ。
    if (state.phase !== "writing" || state.round.id !== roundId) fail("しめきりました", "bad_phase");
    state.round.fakes.set(deviceId, parseMeaning(text, "うその意味"));
    hurry(state, context);
  },

  vote(state, { roundId, optionId }, deviceId, context) {
    if (!findPlayer(state, deviceId)) fail("先に参加登録をしてください");
    if (state.phase !== "voting" || state.round.id !== roundId) fail("しめきりました", "bad_phase");
    const option = state.round.options.find(({ id }) => id === optionId);
    if (!option) fail("選択肢から選んでください");
    if (option.authors.includes(deviceId)) fail("自分のうそには投票できません");
    state.round.votes.set(deviceId, option.id);
    hurry(state, context);
  },
};

// ---- 司会者の操作 --------------------------------------------------------

/** 押した時点の画面と今の場面が同じかを確かめる。二度押しで場面を飛ばさない。 */
const stepOf = ({ phase, round }) => `${phase}-${round?.id ?? 0}-${round?.revealed ?? 0}`;
function requireStep(state, step) {
  if (step !== stepOf(state)) fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
}

const NEXT = {
  writing: closeWriting,
  check: openVoting,
  voting: closeVoting,
  reveal: (state) => (allRevealed(state.round) ? goToRanking(state) : flip(state)),
  best: goToRanking,
};

const hostActions = {
  /** 途中でも変えられる。終わった回より少なくはできない。 */
  set_rounds(state, { totalRounds }) {
    requirePhase(state, "lobby", "scores");
    const min = Math.max(ROUNDS_MIN, state.completed + 1);
    if (!Number.isInteger(totalRounds) || totalRounds < min || totalRounds > ROUNDS_MAX) fail(`回数は${min}〜${ROUNDS_MAX}回にしてください`);
    state.totalRounds = totalRounds;
  },

  shuffle_word(state) {
    requirePhase(state, "lobby", "scores");
    state.next = chooseWord(state.usedWords, state.next.id);
  },

  /** 司会者が言葉を作る。 */
  set_word(state, { word, yomi, meaning }) {
    requirePhase(state, "lobby", "scores");
    state.next = {
      id: "custom",
      word: parseText(word, WORD_MAX, "言葉"),
      yomi: parseText(yomi, YOMI_MAX, "よみ"),
      meaning: parseMeaning(meaning, "本物の意味"),
      fakes: [],
      note: "",
    };
  },

  start(state, { step }, context) {
    requirePhase(state, "lobby", "scores");
    requireStep(state, step);
    if (state.phase === "lobby" && state.players.length < MIN_PLAYERS) fail(`${MIN_PLAYERS}人そろうと始められます`);
    if (state.players.length === 0) fail("参加者がいません");
    startRound(state, context);
  },

  /** 次の場面へ。待っている人がいても締め切れる。 */
  next(state, { step }, context) {
    const go = NEXT[state.phase];
    if (!go) fail("今は次へ進めません", "bad_phase");
    requireStep(state, step);
    go(state, context);
  },

  mark(state, { groupId, status }) {
    requirePhase(state, "check");
    const group = state.round.groups.find(({ id }) => id === groupId);
    if (!group || !["ok", "out", "same"].includes(status)) fail("うそが見つかりません");
    group.status = status;
  },

  /** この言葉をやめて、同じ回をやり直す。 */
  skip_word(state) {
    requirePhase(state, "writing", "check");
    state.round = null;
    state.phase = state.completed === 0 ? "lobby" : "scores";
  },

  show_best(state) {
    requirePhase(state, "reveal");
    if (!allRevealed(state.round)) fail("本物をめくったあとに出せます", "bad_phase");
    if (state.round.best.length === 0) fail("ボツになったうそはありません");
    state.phase = "best";
  },

  finish(state) {
    requirePhase(state, "scores");
    state.phase = "final";
  },

  replay(state) {
    requirePhase(state, "final");
    for (const player of state.players) Object.assign(player, { score: 0, picked: 0 });
    state.completed = 0;
    state.round = null;
    state.phase = "lobby";
  },

  remove(state, { playerId }, context) {
    if (!findPlayer(state, playerId)) fail("参加者が見つかりません");
    state.players = state.players.filter(({ id }) => id !== playerId);
    const { round, phase } = state;
    if (!round) return;
    if (phase === "writing") round.fakes.delete(playerId);
    if (phase === "voting") round.votes.delete(playerId);
    if (phase === "check") {
      for (const group of round.groups) group.authors = group.authors.filter((id) => id !== playerId);
      round.groups = round.groups.filter(({ authors }) => authors.length > 0);
    }
    hurry(state, context);
  },
};

const timers = {
  deadline: {
    at: ({ phase, round }) => (phase === "writing" || phase === "voting" ? round.endsAt : null),
    run: (state, context) => NEXT[state.phase](state, context),
  },
};

// ---- 画面へ送る内容 ------------------------------------------------------

/** 点と順位を見せてよい場面。 */
const showsScores = ({ phase }) => phase === "scores" || phase === "final";

/** 同点は同順位（1位、1位、3位）。同点どうしは参加した順。 */
function rank(state) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  let current = 0;
  return sorted.map(({ id, name, score }, index) => {
    if (index === 0 || score !== sorted[index - 1].score) current = index + 1;
    return { id, name, score, gain: state.round?.gains.get(id)?.total ?? 0, rank: current };
  });
}

/** 外した人の名前は残さない。 */
const namesOf = (state, ids) => ids.flatMap((id) => findPlayer(state, id)?.name ?? []);

/** 全員に見せてよい情報。本物・作者・票は、めくるまで入れない。 */
function publicView(state, { now }) {
  const { phase, round } = state;
  const opened = new Set(phase === "voting" ? [] : round?.order.slice(0, round.revealed));
  return {
    phase,
    step: stepOf(state),
    totalRounds: state.totalRounds,
    playerCount: state.players.length,
    round: round && {
      id: round.id,
      number: round.number,
      isFinal: round.isFinal,
      word: round.word.word,
      yomi: round.word.yomi,
      msLeft: round.endsAt && Math.max(0, round.endsAt - now()),
      doneCount: (phase === "writing" ? round.fakes : round.votes).size,
      options: round.options.length
        ? round.options.map(({ id, text, kind, authors }) => ({
            id,
            text,
            result: opened.has(id)
              ? { kind, authors: namesOf(state, authors), voters: namesOf(state, votersOf(round, id)) }
              : null,
          }))
        : null,
      revealed: round.revealed,
      latest: round.order[round.revealed - 1] ?? null,
      note: allRevealed(round) ? round.word.note : "",
    },
    best:
      phase === "best" ? round.best.map(({ text, authors }) => ({ text, authors: namesOf(state, authors) })) : null,
    ranking: showsScores(state) ? rank(state) : null,
  };
}

const isDone = ({ phase, round }, id) =>
  phase === "writing" ? round.fakes.has(id) : phase === "voting" ? round.votes.has(id) : false;

const views = {
  host(state, connected, info) {
    const { phase, round } = state;
    const { word, yomi, meaning } = state.next;
    return {
      ...publicView(state, info),
      completed: state.completed,
      players: state.players.map(({ id, name, score }) => ({
        id,
        name,
        online: connected.has(id),
        done: isDone(state, id),
        score: showsScores(state) ? score : null,
      })),
      next: phase === "lobby" || phase === "scores" ? { word, yomi, meaning } : null,
      meaning: round && !showsScores(state) ? round.word.meaning : null,
      groups:
        phase === "check"
          ? round.groups.map(({ id, text, authors, status }) => ({ id, text, count: authors.length, status }))
          : null,
      bestCount: phase === "reveal" && allRevealed(round) ? round.best.length : 0,
    };
  },

  projector: (state, _connectionId, info) => ({
    ...publicView(state, info),
    players: state.players.map(({ id, name }) => ({ id, name, done: isDone(state, id) })),
  }),

  player(state, deviceId, info) {
    const { round } = state;
    const me = findPlayer(state, deviceId);
    return {
      ...publicView(state, info),
      me: me
        ? {
            name: me.name,
            text: round?.fakes.get(me.id) ?? null,
            own: round?.options.find(({ authors }) => authors.includes(me.id))?.id ?? null,
            vote: round?.votes.get(me.id) ?? null,
            gain: round && allRevealed(round) ? (round.gains.get(me.id) ?? null) : null,
            score: showsScores(state) ? me.score : null,
            rank: showsScores(state) ? rank(state).find(({ id }) => id === me.id).rank : null,
          }
        : null,
    };
  },
};

/** ファイルから戻す。止まっている間に締め切りを過ぎていても、少し時間を残す。 */
function restoreState(state) {
  const ok =
    PHASES.includes(state?.phase) &&
    Array.isArray(state.players) &&
    state.usedWords instanceof Set &&
    typeof state.next?.word === "string" &&
    (state.round
      ? state.round.fakes instanceof Map && state.round.votes instanceof Map && Array.isArray(state.round.options)
      : ["lobby", "scores", "final"].includes(state.phase));
  if (!ok) throw new Error("保存された状態の形が正しくありません");
  if (state.round?.endsAt) state.round.endsAt = Math.max(state.round.endsAt, Date.now() + RESTART_MS);
  return state;
}

export const game = { createState, hostActions, playerActions, timers, views, restoreState };

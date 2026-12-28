/** ゲームの決まり。通信のことは知らない。 */
import { GameError } from "party-kit/server";
import { ANSWER_MAX, MAX_PLAYERS, NAME_MAX, TOPIC_MAX } from "../shared/constants.mjs";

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

const createState = () => ({
  phase: "lobby",
  /** id は端末の公開ID。 */
  players: [],
  /** 今の回。answers は参加者の id → 回答。 */
  round: null,
});

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.id === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseText(name, NAME_MAX, "ニックネーム");
    if (state.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    state.players.push({ id: deviceId, name: text });
  },

  answer(state, { roundId, text }, deviceId) {
    if (!state.players.some((p) => p.id === deviceId)) fail("先に参加登録をしてください");
    // 通信が遅れて、次の回に前の回の回答が入るのを防ぐ。
    if (state.phase !== "answering" || state.round.id !== roundId) fail("回答は締め切られました", "bad_phase");
    state.round.answers.set(deviceId, parseText(text, ANSWER_MAX, "回答"));
  },
};

const hostActions = {
  start(state, { topic }) {
    requirePhase(state, "lobby", "reveal");
    if (state.players.length === 0) fail("まだ誰も参加していません");
    const text = parseText(topic, TOPIC_MAX, "お題");
    state.round = { id: (state.round?.id ?? 0) + 1, topic: text, answers: new Map() };
    state.phase = "answering";
  },

  reveal(state) {
    requirePhase(state, "answering");
    if (state.round.answers.size === 0) fail("まだ誰も回答していません");
    state.phase = "reveal";
  },

  remove(state, { playerId }) {
    if (!state.players.some((p) => p.id === playerId)) fail("参加者が見つかりません");
    state.players = state.players.filter((p) => p.id !== playerId);
    state.round?.answers.delete(playerId);
  },
};

/** 全員に見せてよい情報。回答は発表するまで入れない。 */
function publicView({ phase, players, round }) {
  return {
    phase,
    playerCount: players.length,
    round: round && {
      id: round.id,
      topic: round.topic,
      answeredCount: round.answers.size,
      answers:
        phase === "reveal"
          ? players
              .filter((p) => round.answers.has(p.id))
              .map((p) => ({ playerId: p.id, name: p.name, text: round.answers.get(p.id) }))
          : null,
    },
  };
}

const views = {
  host: (state, connected) => ({
    ...publicView(state),
    players: state.players.map(({ id, name }) => ({
      id,
      name,
      online: connected.has(id),
      answered: state.round?.answers.has(id) ?? false,
    })),
  }),
  projector: (state) => ({
    ...publicView(state),
    players: state.players.map(({ id, name }) => ({ id, name })),
  }),
  player(state, deviceId) {
    const me = state.players.find((p) => p.id === deviceId);
    return {
      ...publicView(state),
      me: me ? { name: me.name, answer: state.round?.answers.get(me.id) ?? null } : null,
    };
  },
};

export const game = { createState, hostActions, playerActions, views };

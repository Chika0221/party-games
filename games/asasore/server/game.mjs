/** ゲームの決まり。通信のことは知らない。 */
import { GameError } from "party-kit/server";
import { ANSWER_MAX, MAX_PLAYERS, NAME_MAX, TOPIC_MAX } from "../shared/constants.mjs";

const STATUSES = ["thinking", "answered", "opened"];

const fail = (message, code) => {
  throw new GameError(message, code);
};

function parseText(value, max, label) {
  if (typeof value !== "string" || value.length > max * 4) fail(`${label}は${max}文字までです`);
  const text = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  if (!text) fail(`${label}を入力してください`);
  if ([...text].length > max) fail(`${label}は${max}文字までです`);
  return text;
}

function parseName(state, value, selfId) {
  const name = parseText(value, NAME_MAX, "名前");
  if (state.players.some((p) => p.id !== selfId && p.name === name)) fail("同じ名前の人がいます。別の名前にしてください");
  return name;
}

const findPlayer = (state, playerId) =>
  state.players.find((p) => p.id === playerId) ?? fail("参加者が見つかりません");
const findSelf = (state, deviceId) =>
  state.players.find((p) => p.id === deviceId) ?? fail("先に参加登録をしてください");

function clearAnswer(player) {
  player.answer = "";
  player.status = "thinking";
}

const createState = () => ({
  topic: "",
  roundId: 0,
  correctAnswer: null,
  /** 参加順。番号は並び順で決まる。id は端末の公開ID。 */
  players: [],
});

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.id === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    state.players.push({ id: deviceId, name: parseName(state, name), answer: "", status: "thinking" });
  },

  answer(state, { roundId, text }, deviceId) {
    const me = findSelf(state, deviceId);
    // 通信が遅れて、次のお題に前の回答が入るのを防ぐ。
    if (state.roundId !== roundId) fail("お題が変わりました。もう一度確かめてください", "bad_phase");
    if (me.status !== "thinking") fail("もう回答しています", "bad_phase");
    me.answer = parseText(text, ANSWER_MAX, "回答");
    me.status = "answered";
  },

  open(state, _payload, deviceId) {
    const me = findSelf(state, deviceId);
    if (me.status !== "answered") fail("オープンできる回答がありません", "bad_phase");
    me.status = "opened";
  },
};

const hostActions = {
  setTopic(state, { topic }) {
    state.topic = parseText(topic, TOPIC_MAX, "お題");
    state.roundId += 1;
    state.correctAnswer = null;
    state.players.forEach(clearAnswer);
  },

  openAll(state) {
    for (const player of state.players) if (player.status === "answered") player.status = "opened";
  },

  resetAll(state) {
    state.correctAnswer = null;
    state.players.forEach(clearAnswer);
  },

  resetPlayer(state, { playerId }) {
    clearAnswer(findPlayer(state, playerId));
  },

  setCorrect(state, { playerId }) {
    const player = findPlayer(state, playerId);
    if (player.status !== "opened") fail("オープンした回答だけを正解にできます", "bad_phase");
    state.correctAnswer = player.answer;
  },

  clearCorrect(state) {
    state.correctAnswer = null;
  },

  rename(state, { playerId, name }) {
    const player = findPlayer(state, playerId);
    player.name = parseName(state, name, player.id);
  },

  kick(state, { playerId }) {
    const player = findPlayer(state, playerId);
    state.players = state.players.filter((p) => p !== player);
  },
};

/** 本人以外に見せてよい情報。回答の本文は、オープンするまで司会者にも送らない。 */
const publicPlayer = ({ id, name, status, answer }, index) => ({
  id,
  number: index + 1,
  name,
  status,
  answer: status === "opened" ? answer : null,
});

const views = {
  host: ({ topic, correctAnswer, players }, connected) => ({
    topic,
    correctAnswer,
    players: players.map((player, index) => ({ ...publicPlayer(player, index), online: connected.has(player.id) })),
  }),
  projector: ({ topic, correctAnswer, players }) => ({ topic, correctAnswer, players: players.map(publicPlayer) }),
  player({ topic, roundId, players }, deviceId) {
    const index = players.findIndex((p) => p.id === deviceId);
    if (index < 0) return { topic, roundId, me: null };
    const { name, status, answer } = players[index];
    return { topic, roundId, me: { number: index + 1, name, status, answer } };
  },
};

/** 保存したファイルの形が違うときは例外を投げ、party-kit に退避を任せる。 */
function restoreState(saved) {
  const isText = (value) => typeof value === "string";
  const ok =
    isText(saved?.topic) &&
    Number.isInteger(saved.roundId) &&
    (saved.correctAnswer === null || isText(saved.correctAnswer)) &&
    Array.isArray(saved.players) &&
    saved.players.every((p) => isText(p?.id) && isText(p.name) && isText(p.answer) && STATUSES.includes(p.status));
  if (!ok) throw new Error("保存された状態の形が正しくありません");
  return saved;
}

export const game = { createState, hostActions, playerActions, views, restoreState };

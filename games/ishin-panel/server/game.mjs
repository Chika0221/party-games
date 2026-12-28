/** ゲームの決まり。通信のことは知らない。 */
import { GameError } from "party-kit/server";
import {
  MAX_PLAYERS, NAME_MAX, PANEL_COUNT, ROUNDS_DEFAULT, ROUNDS_MAX, ROUNDS_MIN,
  TEAMS_DEFAULT, TEAMS_MAX, TEAMS_MIN, TOPIC_MAX,
} from "../shared/constants.mjs";
import { BOARDS, TOPICS } from "../shared/content.mjs";

const PHASES = ["lobby", "answering", "closed", "reveal", "finished"];

const fail = (message, code) => {
  throw new GameError(message, code);
};

function requirePhase(room, ...phases) {
  if (!phases.includes(room.phase)) fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
}

function parseInteger(value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) fail("選べない値です");
  return value;
}

function parseText(value, max, label) {
  if (typeof value !== "string" || value.length > max * 4) fail(`${label}は${max}文字までです`);
  const text = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  if (!text) fail(`${label}を入力してください`);
  if ([...text].length > max) fail(`${label}は${max}文字までです`);
  return text;
}

const emptyOwners = () => Array(PANEL_COUNT).fill(null);

const createState = () => ({
  phase: "lobby",
  /** deviceId は端末の公開ID。id は参加登録ごとの番号で、外した人が入り直すと変わる。 */
  players: [], lastPlayerId: 0,
  teamCount: TEAMS_DEFAULT, totalRounds: ROUNDS_DEFAULT, board: 0,
  /** answers は参加者の id → パネル番号。 */
  owners: emptyOwners(), round: null, lastRoundId: 0, used: new Set(),
});

const teamSizes = (room) =>
  Array.from({ length: room.teamCount }, (_, team) => room.players.filter((p) => p.team === team).length);

function smallestTeam(room) {
  const sizes = teamSizes(room);
  return sizes.indexOf(Math.min(...sizes));
}

const playerActions = {
  join(room, { name }, deviceId) {
    if (room.phase === "finished") fail("ゲームは終わりました");
    if (room.players.some((p) => p.deviceId === deviceId)) fail("この端末は参加済みです");
    if (room.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseText(name, NAME_MAX, "ニックネーム");
    if (room.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    room.players.push({ id: `p${++room.lastPlayerId}`, deviceId, name: text, team: smallestTeam(room) });
  },
  answer(room, { roundId, panel }, deviceId) {
    const player = room.players.find((p) => p.deviceId === deviceId) ?? fail("先に参加登録をしてください");
    if (room.phase !== "answering" || room.round.id !== roundId) fail("回答は締め切られました", "bad_phase");
    room.round.answers.set(player.id, parseInteger(panel, 0, PANEL_COUNT - 1));
  },
};

/**
 * 1問の勝敗を決める。picks はチームごとの、選ばれたパネル番号の一覧（未回答は含めない）。
 * status: none 回答なし / split 票割れ / lost 競り負け / tie 相打ち / captured 獲得 / defended 守り
 */
export function resolveRound(owners, picks) {
  const teams = picks.map((list, team) => {
    const base = { team, answered: list.length, panel: null, votes: 0 };
    if (list.length === 0) return { ...base, status: "none" };
    const counts = new Map();
    for (const panel of list) counts.set(panel, (counts.get(panel) ?? 0) + 1);
    const votes = Math.max(...counts.values());
    const top = [...counts].filter(([, count]) => count === votes);
    if (top.length > 1) return { ...base, votes, status: "split" };
    return { ...base, panel: top[0][0], votes, status: "lost" };
  });
  const next = [...owners];
  for (const panel of new Set(teams.map((t) => t.panel).filter((p) => p !== null))) {
    const rivals = teams.filter((t) => t.panel === panel);
    // 割り算の誤差を避けるため、分母を掛け合わせて比べる。
    const best = rivals.filter((a) => rivals.every((b) => a.votes * b.answered >= b.votes * a.answered));
    if (best.length > 1) {
      for (const team of best) team.status = "tie";
    } else {
      best[0].status = owners[panel] === best[0].team ? "defended" : "captured";
      next[panel] = best[0].team;
    }
  }
  return { teams, owners: next };
}

export function scoreboard(room) {
  const counts = Array.from({ length: room.teamCount }, (_, team) => room.owners.filter((o) => o === team).length);
  return counts
    .map((panels, team) => ({ team, panels, rank: 1 + counts.filter((other) => other > panels).length }))
    .sort((a, b) => a.rank - b.rank || a.team - b.team);
}

function rebalance(room) {
  room.players.forEach((player, index) => {
    player.team = index % room.teamCount;
  });
}

function findPlayer(room, id) {
  return room.players.find((p) => p.id === id) ?? fail("参加者が見つかりません");
}

const hostActions = {
  configure(room, { teamCount, totalRounds, board }) {
    requirePhase(room, "lobby");
    const next = {
      teamCount: parseInteger(teamCount ?? room.teamCount, TEAMS_MIN, TEAMS_MAX),
      totalRounds: parseInteger(totalRounds ?? room.totalRounds, ROUNDS_MIN, ROUNDS_MAX),
      board: parseInteger(board ?? room.board, 0, BOARDS.length - 1),
    };
    const teamsChanged = next.teamCount !== room.teamCount;
    Object.assign(room, next);
    if (teamsChanged) rebalance(room);
  },
  move(room, { playerId, team }) {
    requirePhase(room, "lobby");
    findPlayer(room, playerId).team = parseInteger(team, 0, room.teamCount - 1);
  },
  remove(room, { playerId }) {
    const player = findPlayer(room, playerId);
    room.players = room.players.filter((p) => p !== player);
    if (room.phase !== "reveal") room.round?.answers.delete(player.id);
  },
  start(room, { topic }) {
    requirePhase(room, "lobby", "reveal");
    const number = (room.round?.number ?? 0) + 1;
    if (number > room.totalRounds) fail("最終問題は終わりました");
    if (room.phase === "lobby" && teamSizes(room).includes(0)) fail("どのチームにも1人以上必要です");
    const text = parseText(topic, TOPIC_MAX, "お題");
    room.used.add(text);
    room.round = { id: ++room.lastRoundId, number, topic: text, answers: new Map(), result: null };
    room.phase = "answering";
  },
  close(room) {
    requirePhase(room, "answering");
    if (room.round.answers.size === 0) fail("まだ誰も回答していません");
    room.phase = "closed";
  },
  reveal(room) {
    requirePhase(room, "closed");
    const picks = Array.from({ length: room.teamCount }, (_, team) =>
      room.players.filter((p) => p.team === team && room.round.answers.has(p.id)).map((p) => room.round.answers.get(p.id)));
    const { teams, owners } = resolveRound(room.owners, picks);
    const changed = owners.flatMap((owner, panel) => (owner === room.owners[panel] ? [] : [panel]));
    room.round.result = { teams, changed };
    room.owners = owners;
    room.phase = "reveal";
  },
  finish(room) {
    requirePhase(room, "reveal");
    room.phase = "finished";
  },
  restart(room) {
    requirePhase(room, "finished");
    Object.assign(room, { phase: "lobby", owners: emptyOwners(), round: null });
  },
};

/** 全員に見せてよい情報。選択と票数は、発表するまで入れない。 */
function publicView(room) {
  const { round } = room;
  return {
    phase: room.phase, teamCount: room.teamCount, totalRounds: room.totalRounds,
    words: BOARDS[room.board].words, owners: room.owners, scores: scoreboard(room),
    playerCount: room.players.length,
    round: round && {
      id: round.id, number: round.number, topic: round.topic,
      answeredCount: round.answers.size,
      result: round.result,
    },
  };
}

const roster = (room) => room.players.map(({ id, name, team }) => ({ id, name, team }));

const views = {
  host: (room, connected) => ({
    ...publicView(room),
    board: room.board,
    players: room.players.map((p) => ({ id: p.id, name: p.name, team: p.team, online: connected.has(p.deviceId) })),
    topics: TOPICS.map((text) => ({ text, used: room.used.has(text) })),
  }),
  projector: (room) => ({ ...publicView(room), players: roster(room) }),
  player(room, deviceId) {
    const me = room.players.find((p) => p.deviceId === deviceId);
    return {
      ...publicView(room),
      me: me ? { name: me.name, team: me.team, pick: room.round?.answers.get(me.id) ?? null } : null,
    };
  },
};

/** 保存したファイルの形が違うときは例外を投げ、party-kit に退避を任せる。 */
function restoreState(saved) {
  const isText = (value) => typeof value === "string" && value.length > 0;
  const isBelow = (value, count) => Number.isInteger(value) && value >= 0 && value < count;
  const isCount = (value) => isBelow(value, Infinity);
  const isPanel = (value) => isBelow(value, PANEL_COUNT);
  const isTeam = (value) => isBelow(value, saved.teamCount);
  const isResult = (result) =>
    Array.isArray(result?.teams) && result.teams.length === saved.teamCount &&
    result.teams.every((t) => isTeam(t?.team) && isCount(t.answered) && isCount(t.votes) && isText(t.status) && (t.panel === null || isPanel(t.panel))) &&
    Array.isArray(result.changed) && result.changed.every(isPanel);
  const isRound = (round) =>
    isCount(round?.id) && isCount(round.number) && isText(round.topic) &&
    round.answers instanceof Map && [...round.answers].every(([id, panel]) => isText(id) && isPanel(panel)) &&
    (["reveal", "finished"].includes(saved.phase) ? isResult(round.result) : round.result === null);
  const ok =
    PHASES.includes(saved?.phase) &&
    isCount(saved.lastPlayerId) && isCount(saved.lastRoundId) &&
    isBelow(saved.teamCount - TEAMS_MIN, TEAMS_MAX - TEAMS_MIN + 1) &&
    isBelow(saved.totalRounds - ROUNDS_MIN, ROUNDS_MAX - ROUNDS_MIN + 1) &&
    isBelow(saved.board, BOARDS.length) &&
    Array.isArray(saved.owners) && saved.owners.length === PANEL_COUNT && saved.owners.every((o) => o === null || isTeam(o)) &&
    Array.isArray(saved.players) && saved.players.every((p) => isText(p?.id) && isText(p.deviceId) && isText(p.name) && isTeam(p.team)) &&
    saved.used instanceof Set &&
    (saved.phase === "lobby" ? saved.round === null : isRound(saved.round));
  if (!ok) throw new Error("保存された状態の形が正しくありません");
  return saved;
}

export const game = { createState, hostActions, playerActions, views, restoreState };

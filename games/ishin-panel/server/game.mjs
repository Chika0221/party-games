/** ゲームの決まり。通信のことは知らない。 */
import {
  MAX_PLAYERS, NAME_MAX, PANEL_COUNT, ROUNDS_DEFAULT, ROUNDS_MAX, ROUNDS_MIN,
  TEAMS_DEFAULT, TEAMS_MAX, TEAMS_MIN, TOPIC_MAX,
} from "../shared/constants.mjs";
import { BOARDS, TOPICS } from "../shared/content.mjs";

const ROOM_TTL_MS = 6 * 60 * 60 * 1000;

export class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const fail = (message, code = "bad_request") => {
  throw new GameError(code, message);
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

export function createRoom({ code, hostToken, now }) {
  return {
    code, hostToken, phase: "lobby", players: [],
    teamCount: TEAMS_DEFAULT, totalRounds: ROUNDS_DEFAULT, board: 0,
    owners: emptyOwners(), round: null, lastRoundId: 0, used: new Set(), lastActivity: now,
  };
}

export const isExpired = (room, now) => now - room.lastActivity >= ROOM_TTL_MS;

const teamSizes = (room) =>
  Array.from({ length: room.teamCount }, (_, team) => room.players.filter((p) => p.team === team).length);

function smallestTeam(room) {
  const sizes = teamSizes(room);
  return sizes.indexOf(Math.min(...sizes));
}

export function addPlayer(room, { id, deviceToken, name }) {
  if (room.phase === "finished") fail("ゲームは終わりました");
  if (room.players.some((p) => p.deviceToken === deviceToken)) fail("この端末は参加済みです");
  if (room.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
  const text = parseText(name, NAME_MAX, "ニックネーム");
  if (room.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
  room.players.push({ id, deviceToken, name: text, team: smallestTeam(room) });
}

export function submitAnswer(room, deviceToken, { roundId, panel }) {
  const player = room.players.find((p) => p.deviceToken === deviceToken) ?? fail("先に参加登録をしてください");
  if (room.phase !== "answering" || room.round.id !== roundId) fail("回答は締め切られました", "bad_phase");
  room.round.answers.set(player.id, parseInteger(panel, 0, PANEL_COUNT - 1));
}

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

export function applyHostAction(room, action) {
  if (!action || typeof action !== "object" || !Object.hasOwn(hostActions, action.type)) fail("できない操作です");
  hostActions[action.type](room, action);
}

/** 全員に見せてよい情報。選択と票数は、発表するまで入れない。 */
function publicView(room) {
  const { round } = room;
  return {
    code: room.code, phase: room.phase, teamCount: room.teamCount, totalRounds: room.totalRounds,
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

export const buildProjectorView = (room) => ({ ...publicView(room), players: roster(room) });

export const buildHostView = (room, connected) => ({
  ...publicView(room),
  board: room.board,
  players: room.players.map((p) => ({ id: p.id, name: p.name, team: p.team, online: connected.has(p.deviceToken) })),
  topics: TOPICS.map((text) => ({ text, used: room.used.has(text) })),
});

export function buildPlayerView(room, deviceToken) {
  const me = room.players.find((p) => p.deviceToken === deviceToken);
  return {
    ...publicView(room),
    me: me ? { name: me.name, team: me.team, pick: room.round?.answers.get(me.id) ?? null } : null,
  };
}

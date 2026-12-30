/** ゲームの決まり。通信のことは知らない。種目ごとの決まりは events/ にある。 */
import { GameError } from "party-kit/server";
import { COUNTDOWN_MS, FINAL_REVEAL_MS, GRACE_MS, MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, TOP_ROWS } from "../shared/constants.mjs";
import { EVENTS } from "./events/index.mjs";
import { pointsFor, rankBy } from "./score.mjs";

const fail = (message, code) => {
  throw new GameError(message, code);
};

function requirePhase(state, ...phases) {
  if (!phases.includes(state.phase)) fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
}

function parseName(value) {
  if (typeof value !== "string" || value.length > NAME_MAX * 4) fail(`ニックネームは${NAME_MAX}文字までです`);
  const text = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  if (!text) fail("ニックネームを入力してください");
  if ([...text].length > NAME_MAX) fail(`ニックネームは${NAME_MAX}文字までです`);
  return text;
}

const createState = () => ({
  /** lobby → intro → countdown → play → result → standings → intro … → final */
  phase: "lobby",
  /** id は端末の公開ID。 */
  players: [],
  /** 色合わせを「濃さ合わせ」にするか。 */
  shade: false,
  /** 選んだ種目の並びと、今の位置。 */
  events: [],
  index: 0,
  /** 「準備OK」を押した人。 */
  ready: new Set(),
  /** 今の競技。records は 参加者の id → 記録（なければ null）。 */
  round: null,
  lastRoundId: 0,
  /** 終わった種目。得点は、いつもここから数え直す。 */
  results: [],
  /** 最終結果をスマホにも出す時刻と、出したか。 */
  opensAt: null,
  opened: false,
});

// ---- 進行 ----------------------------------------------------------------

function toIntro(state) {
  state.phase = "intro";
  state.ready = new Set();
  state.round = null;
}

function toLobby(state) {
  const { players, shade, lastRoundId } = state;
  Object.assign(state, createState(), { players, shade, lastRoundId });
}

function toFinal(state, now) {
  state.phase = "final";
  state.round = null;
  state.opensAt = now + FINAL_REVEAL_MS;
  state.opened = false;
}

const isLast = (state) => state.index >= state.events.length - 1;

/** 競技を締め切り、順位と得点を決める。 */
function closeRound(state) {
  const { round } = state;
  const event = EVENTS[round.eventId];
  const double = isLast(state);
  const entries = [...round.records].filter(([, record]) => record).map(([id, record]) => ({ id, record }));
  const ranked = rankBy(entries, ({ record }) => event.key(record, round.problem));
  state.results.push({
    eventId: round.eventId,
    shade: round.shade,
    double,
    rows: ranked.map(({ id, record, rank }) => ({
      id,
      rank,
      record,
      text: event.text(record, round.problem),
      plot: event.plot(record, round.problem),
      points: pointsFor(rank, ranked.length, double),
    })),
    absent: round.entrants.filter((id) => !round.records.get(id)),
    award: event.award(ranked, round.problem),
    answer: event.reveal?.(round.problem) ?? null,
  });
  state.round = null;
  state.phase = "result";
}

const playerActions = {
  join(state, { name }, deviceId) {
    if (state.players.some((p) => p.id === deviceId)) fail("この端末は参加済みです");
    if (state.players.length >= MAX_PLAYERS) fail("参加者がいっぱいです");
    const text = parseName(name);
    if (state.players.some((p) => p.name === text)) fail("同じ名前の人がいます。別の名前にしてください");
    state.players.push({ id: deviceId, name: text });
  },

  ready(state, _payload, deviceId) {
    requirePhase(state, "intro");
    if (!state.players.some((p) => p.id === deviceId)) fail("先に参加登録をしてください");
    state.ready.add(deviceId);
  },

  /** 記録は1種目に1回だけ。record が null なら「記録なし」で終わる。 */
  submit(state, { roundId, record }, deviceId, context) {
    const { round } = state;
    // 通信が遅れて、次の種目に前の記録が入るのを防ぐ。
    if (state.phase !== "play" || round.id !== roundId) fail("この種目は終わりました", "bad_phase");
    if (!round.entrants.includes(deviceId)) fail("次の種目から参加できます");
    if (round.records.has(deviceId)) fail("記録はもう届いています", "already_sent");
    if (record === null) {
      round.records.set(deviceId, null);
      return;
    }
    const elapsedMs = context.now() - round.startAt;
    const parsed =
      typeof record === "object" ? EVENTS[round.eventId].parse(record, { problem: round.problem, elapsedMs }) : null;
    if (!parsed) fail("記録を正しく測れませんでした", "bad_record");
    round.records.set(deviceId, parsed);
  },
};

const hostActions = {
  start(state, { events }) {
    requirePhase(state, "lobby");
    if (state.players.length < MIN_PLAYERS) fail(`${MIN_PLAYERS}人以上で始められます`);
    const known = Array.isArray(events) && events.every((id) => typeof id === "string" && Object.hasOwn(EVENTS, id));
    if (!known || events.length === 0 || new Set(events).size !== events.length) fail("種目を選んでください");
    state.events = [...events];
    toIntro(state);
  },

  /** 競技が始まる前なら、いつでも替えられる。 */
  shade(state, { on }) {
    requirePhase(state, "lobby", "intro", "standings");
    state.shade = on === true;
  },

  go(state, _payload, { now }) {
    requirePhase(state, "intro");
    if (state.players.length === 0) fail("まだ誰も参加していません");
    const eventId = state.events[state.index];
    state.lastRoundId += 1;
    state.round = {
      id: state.lastRoundId,
      eventId,
      shade: state.shade,
      problem: EVENTS[eventId].createProblem({ shade: state.shade }),
      entrants: state.players.map((p) => p.id),
      records: new Map(),
      startAt: now() + COUNTDOWN_MS,
    };
    state.phase = "countdown";
  },

  /** この種目をやらずに次へ。最後の種目なら最終結果へ、まだ何もしていなければ最初に戻る。 */
  skip(state, _payload, { now }) {
    requirePhase(state, "intro");
    state.events.splice(state.index, 1);
    if (state.index < state.events.length) toIntro(state);
    else if (state.results.length > 0) toFinal(state, now());
    else toLobby(state);
  },

  close(state) {
    requirePhase(state, "play");
    closeRound(state);
  },

  /** 通信の乱れなどで成り立たなかった種目を、得点を取り消してやり直す。 */
  redo(state) {
    requirePhase(state, "result");
    state.results.pop();
    toIntro(state);
  },

  standings(state) {
    requirePhase(state, "result");
    if (isLast(state)) fail("最後の種目です。最終結果へ進んでください", "bad_phase");
    state.phase = "standings";
  },

  next(state) {
    requirePhase(state, "standings");
    state.index += 1;
    toIntro(state);
  },

  final(state, _payload, { now }) {
    requirePhase(state, "result");
    if (!isLast(state)) fail("まだ種目が残っています", "bad_phase");
    toFinal(state, now());
  },

  /** 途中でやめるときも、もう一度遊ぶときも使う。参加者は残す。 */
  reset(state) {
    if (state.phase === "lobby") fail("画面が進んでいます。もう一度確かめてください", "bad_phase");
    toLobby(state);
  },

  remove(state, { playerId }) {
    if (!state.players.some((p) => p.id === playerId)) fail("参加者が見つかりません");
    state.players = state.players.filter((p) => p.id !== playerId);
    state.ready.delete(playerId);
    if (state.round) {
      state.round.entrants = state.round.entrants.filter((id) => id !== playerId);
      state.round.records.delete(playerId);
    }
    // ほかの人の得点は変えない。一覧からだけ消す。
    for (const result of state.results) {
      result.rows = result.rows.filter((row) => row.id !== playerId);
      result.absent = result.absent.filter((id) => id !== playerId);
      if (result.award?.id === playerId) result.award = null;
    }
  },
};

const timers = {
  go: {
    at: (state) => (state.phase === "countdown" ? state.round.startAt : null),
    run(state, { now }) {
      state.phase = "play";
      // サーバーが止まっていて遅れたときも、競技の時間は全部使えるようにする。
      state.round.startAt = now();
    },
  },
  close: {
    at: (state) => (state.phase === "play" ? state.round.startAt + EVENTS[state.round.eventId].limitMs + GRACE_MS : null),
    run: closeRound,
  },
  open: {
    at: (state) => (state.phase === "final" && !state.opened ? state.opensAt : null),
    run(state) {
      state.opened = true;
    },
  },
};

// ---- 画面へ送る内容 --------------------------------------------------------

/** 合計点の順位。まだ1つも終わっていない人も0点で入る。 */
function totals(state) {
  const points = new Map(state.players.map((p) => [p.id, { total: 0, gained: 0 }]));
  for (const { rows } of state.results) {
    for (const row of rows) points.get(row.id).total += row.points;
  }
  for (const row of state.results.at(-1)?.rows ?? []) points.get(row.id).gained = row.points;
  const rows = state.players.map(({ id, name }) => ({ id, name, ...points.get(id) }));
  return rankBy(rows, (row) => -row.total).map((row) => ({ ...row, total: row.total / 10, gained: row.gained / 10 }));
}

/** 全員に見せてよい情報。問題も、ほかの人の記録も入れない。 */
function publicView(state, now) {
  const { phase, players, round, events, index } = state;
  const eventId = events[index];
  const limitMs = eventId ? EVENTS[eventId].limitMs : 0;
  const leftMs =
    phase === "countdown" ? round.startAt - now : phase === "play" ? round.startAt + limitMs - now : null;
  return {
    phase,
    playerCount: players.length,
    shade: state.shade,
    event:
      phase === "lobby" || phase === "final"
        ? null
        : {
            id: eventId,
            shade: phase === "result" || phase === "standings" ? state.results.at(-1).shade : (round?.shade ?? state.shade),
            number: index + 1,
            total: events.length,
            double: isLast(state),
          },
    round: round && { id: round.id, entrantCount: round.entrants.length, doneCount: round.records.size },
    readyCount: state.ready.size,
    leftMs: leftMs === null ? null : Math.max(0, leftMs),
  };
}

/** 種目の結果。名前を付けて返す。 */
function resultView(state) {
  if (state.phase !== "result") return null;
  const { rows, absent, award, answer } = state.results.at(-1);
  const nameOf = (id) => state.players.find((p) => p.id === id).name;
  return {
    rows: rows.slice(0, TOP_ROWS).map((row) => ({ ...row, points: row.points / 10, name: nameOf(row.id) })),
    recordCount: rows.length,
    absentCount: absent.length,
    plots: rows.map((row) => row.plot),
    award: award && { title: award.title, text: award.text, name: nameOf(award.id) },
    answer,
  };
}

const rankingView = (state) => (state.phase === "standings" || state.phase === "final" ? totals(state) : null);

const views = {
  host: (state, connected, { now }) => ({
    ...publicView(state, now()),
    players: state.players.map(({ id, name }) => ({
      id,
      name,
      online: connected.has(id),
      ready: state.ready.has(id),
      done: state.round ? state.round.records.has(id) : false,
      waiting: state.round ? !state.round.entrants.includes(id) : false,
    })),
    result: resultView(state),
    ranking: rankingView(state),
  }),

  projector: (state, _connectionId, { now }) => ({
    ...publicView(state, now()),
    players: state.phase === "lobby" ? state.players : [],
    result: resultView(state),
    ranking: rankingView(state),
  }),

  player(state, deviceId, { now }) {
    const me = state.players.find((p) => p.id === deviceId);
    const base = { ...publicView(state, now()), problem: null, me: null };
    if (!me) return base;
    const { phase, round } = state;
    const entrant = Boolean(round?.entrants.includes(me.id));
    const record = round?.records.get(me.id);
    const last = phase === "result" ? state.results.at(-1) : null;
    const row = last?.rows.find(({ id }) => id === me.id);
    const total = totals(state).find(({ id }) => id === me.id);
    // 大画面で1位を出し終えるまで、最終順位は本人にも送らない。
    const showRank = phase === "standings" || (phase === "final" && state.opened);
    return {
      ...base,
      problem: phase === "play" && entrant && !round.records.has(me.id) ? round.problem : null,
      me: {
        name: me.name,
        ready: state.ready.has(me.id),
        entrant,
        done: round?.records.has(me.id) ?? false,
        recordText: record ? EVENTS[round.eventId].text(record, round.problem) : null,
        result: last && {
          took: Boolean(row) || last.absent.includes(me.id),
          rank: row?.rank ?? null,
          text: row?.text ?? null,
          points: (row?.points ?? 0) / 10,
          of: last.rows.length,
          record: row?.record ?? null,
          answer: last.answer,
        },
        total: phase === "final" && !state.opened ? null : total.total,
        rank: showRank ? total.rank : null,
      },
    };
  },
};

export const game = { createState, hostActions, playerActions, timers, views };

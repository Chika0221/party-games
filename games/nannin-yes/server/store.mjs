/**
 * 部屋の状態をファイルに残し、サーバーを再起動しても続きから遊べるようにする。
 *
 * ファイルには回答中の YES/NO とトークンが入る。本人（サーバーの実行ユーザー）だけが読める
 * 権限で書き、中身はログに出さない（JSON.parse の例外文にも中身が混ざるので出さない）。
 */
import { chmod, mkdir, open, readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { PHASES } from "./game.mjs";

const VERSION = 1;
const FILE_NAME = "rooms.json";
const SAVE_DELAY_MS = 200;
const RETRY_DELAY_MS = 5000;

// ---- 変換 ----------------------------------------------------------------

function packRoom(room) {
  const { round } = room;
  return {
    ...room,
    usedTopicIds: [...room.usedTopicIds],
    round: round && {
      ...round,
      answers: [...round.answers],
      result: round.result && { ...round.result, memberIds: [...round.result.memberIds] },
    },
  };
}

const isText = (value) => typeof value === "string" && value.length > 0;
const isCount = (value) => Number.isInteger(value) && value >= 0;

function check(ok) {
  if (!ok) throw new Error("保存された部屋の形が正しくありません");
}

function unpackRoom(data) {
  check(data && isText(data.code) && isText(data.hostToken) && PHASES.has(data.phase));
  check([data.totalRounds, data.roundsCompleted, data.lastRoundId, data.lastTopicId].every(isCount));
  check(Number.isFinite(data.lastActivity));
  check([data.players, data.customTopics, data.usedTopicIds].every(Array.isArray));
  check(
    data.players.every(
      (player) => [player?.id, player?.deviceToken, player?.name, player?.generation].every(isText) && isCount(player.score),
    ),
  );
  check(data.customTopics.every((topic) => isText(topic?.id) && isText(topic.text)));

  const { round } = data;
  const settled = ["closed", "reveal_count", "reveal_winners", "reveal_generations"].includes(data.phase);
  check(round || (!settled && data.phase !== "answering"));
  if (round) {
    check(isCount(round.id) && isCount(round.number) && isText(round.topic?.text) && Array.isArray(round.answers));
    check(!settled || round.result);
    check(!round.result || (Array.isArray(round.result.memberIds) && Array.isArray(round.result.scores)));
  }
  return {
    ...data,
    usedTopicIds: new Set(data.usedTopicIds),
    round: round && {
      ...round,
      answers: new Map(round.answers),
      result: round.result && { ...round.result, memberIds: new Set(round.result.memberIds) },
    },
  };
}

export const serializeRooms = (rooms) => JSON.stringify({ version: VERSION, rooms: [...rooms].map(packRoom) });

export function parseRooms(text) {
  const data = JSON.parse(text);
  check(data?.version === VERSION && Array.isArray(data.rooms));
  return data.rooms.map(unpackRoom);
}

// ---- ファイル ------------------------------------------------------------

/**
 * @param {{ dir: string, delayMs?: number, log?: (message: string) => void }} options
 */
export function createFileStore({ dir, delayMs = SAVE_DELAY_MS, log = console.error }) {
  const file = join(dir, FILE_NAME);
  const temporary = `${file}.tmp`;
  let enabled = true;
  /** まだ書いていない変更があるとき、最新の部屋を取り出す関数。 */
  let pending = null;
  let timer = null;
  let writing = null;
  let failing = false;

  async function load() {
    let text;
    try {
      text = await readFile(file, "utf8");
      return parseRooms(text);
    } catch (error) {
      if (error.code === "ENOENT") return [];
    }
    const kept = join(dir, `rooms.broken-${Date.now()}.json`);
    try {
      await rename(file, kept);
      log(`保存された部屋を読み込めません。空の状態で始めます。元のファイル: ${kept}`);
    } catch {
      // 退避できないまま保存すると、元のファイルを上書きしてしまう。
      enabled = false;
      log(`保存された部屋を読み込めず、退避もできません。今回は保存しません: ${file}`);
    }
    return [];
  }

  async function write(rooms) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const handle = await open(temporary, "w", 0o600);
    try {
      // 前回の書きかけが残っていると、作成時の権限の指定が効かない。
      await chmod(temporary, 0o600);
      await handle.writeFile(serializeRooms(rooms));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  }

  /** 1回だけ書く。成功したら true。失敗してもゲームは止めず、変更は次の保存に残す。 */
  async function writePending() {
    const getRooms = pending;
    pending = null;
    try {
      await write(getRooms());
      if (failing) log("部屋の保存が再開しました");
      failing = false;
      return true;
    } catch (error) {
      pending ??= getRooms;
      if (!failing) log(`部屋を保存できません（${error.code ?? "不明なエラー"}）。ゲームは続けられます: ${file}`);
      failing = true;
      return false;
    }
  }

  function arm(delay) {
    if (timer || writing) return;
    timer = setTimeout(async () => {
      timer = null;
      writing = writePending();
      const ok = await writing;
      writing = null;
      if (pending) arm(ok ? delayMs : RETRY_DELAY_MS);
    }, delay);
    timer.unref();
  }

  return {
    load,
    /** 変更を知らせる。続けて呼ばれた分は1回にまとめて書く。 */
    save(getRooms) {
      if (!enabled) return;
      pending = getRooms;
      arm(delayMs);
    },
    /** 終了前に、残っている変更を書き切る。 */
    async flush() {
      await writing;
      clearTimeout(timer);
      timer = null;
      while (pending && (await writePending()));
    },
  };
}

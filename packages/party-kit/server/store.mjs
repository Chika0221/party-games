/**
 * 部屋の状態をファイルに残し、サーバーを起動し直しても続きから遊べるようにする。
 *
 * ファイルには発表前の回答や司会者のトークンが入る。サーバーの実行ユーザーだけが読める権限で書き、
 * 中身はログに出さない（JSON.parse の例外文にも中身が混ざるので出さない）。
 */
import { chmod, mkdir, open, readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { CODE_ALPHABET, CODE_LENGTH } from "../shared/index.mjs";

const VERSION = 1;
const FILE_NAME = "rooms.json";
const SAVE_DELAY_MS = 200;
const RETRY_DELAY_MS = 5000;

/** 司会者と参加者のトークンの形。 */
export const TOKEN_PATTERN = /^[\w-]{32}$/;
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** @typedef {{ code: string, hostToken: string, lastActivity: number, state: any }} SavedRoom */
/** @typedef {{ saveState?: (state: any) => unknown, restoreState?: (saved: any) => any }} Conversion */

// ---- 変換 ----------------------------------------------------------------

/** JSON にない値は { "$": 種類, v: 中身 } で表す。元から "$" を持つ物は、組の並びにして区別する。 */
const TAG = "$";

/** 保存できない値。文には型の名前だけを入れ、値は入れない。 */
class UnsupportedValueError extends Error {}

/** @param {unknown} value @returns {unknown} */
function encode(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : { [TAG]: "number", v: String(value) };
  if (value === undefined) return { [TAG]: "undefined" };
  if (Array.isArray(value)) return Array.from(value, encode);
  if (value instanceof Map) return { [TAG]: "map", v: [...value].map(([k, v]) => [encode(k), encode(v)]) };
  if (value instanceof Set) return { [TAG]: "set", v: [...value].map(encode) };
  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === Object.prototype || prototype === null) {
      const entries = Object.entries(value).map(([k, v]) => [k, encode(v)]);
      return Object.hasOwn(value, TAG) ? { [TAG]: "object", v: entries } : Object.fromEntries(entries);
    }
  }
  const type = typeof value === "object" ? value.constructor?.name : typeof value;
  throw new UnsupportedValueError(`${type} は保存できません。game.saveState で普通の値に直してください`);
}

/** @param {any} value @returns {any} */
function decode(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(decode);
  if (!Object.hasOwn(value, TAG)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
  const { [TAG]: tag, v } = value;
  if (tag === "map") return new Map(v.map((/** @type {[any, any]} */ [k, item]) => [decode(k), decode(item)]));
  if (tag === "set") return new Set(v.map(decode));
  if (tag === "object") return Object.fromEntries(v.map((/** @type {[string, any]} */ [k, item]) => [k, decode(item)]));
  if (tag === "number") return Number(v);
  if (tag === "undefined") return undefined;
  throw new Error("保存された値の種類が正しくありません");
}

/** @param {unknown} ok @returns {asserts ok} */
function check(ok) {
  if (!ok) throw new Error("保存された部屋の形が正しくありません");
}

/** @param {Iterable<SavedRoom>} rooms @param {Conversion} [conversion] */
export function serializeRooms(rooms, { saveState = (state) => state } = {}) {
  return JSON.stringify({
    version: VERSION,
    rooms: [...rooms].map(({ code, hostToken, lastActivity, state }) => ({
      code,
      hostToken,
      lastActivity,
      state: encode(saveState(state)),
    })),
  });
}

/** @param {string} text @param {Conversion} [conversion] @returns {SavedRoom[]} */
export function parseRooms(text, { restoreState = (state) => state } = {}) {
  const data = JSON.parse(text);
  check(data?.version === VERSION && Array.isArray(data.rooms));
  const codes = new Set();
  return data.rooms.map((/** @type {any} */ room) => {
    check(typeof room?.code === "string" && CODE_PATTERN.test(room.code) && !codes.has(room.code));
    check(typeof room.hostToken === "string" && TOKEN_PATTERN.test(room.hostToken));
    check(Number.isFinite(room.lastActivity) && Object.hasOwn(room, "state"));
    codes.add(room.code);
    const state = restoreState(decode(room.state));
    check(state !== undefined && state !== null);
    return { code: room.code, hostToken: room.hostToken, lastActivity: room.lastActivity, state };
  });
}

// ---- ファイル ------------------------------------------------------------

/** @typedef {() => Iterable<SavedRoom>} GetRooms */

/**
 * @param {{ dir: string, delayMs?: number, log?: (message: string) => void } & Conversion} options
 */
export function createFileStore({ dir, delayMs = SAVE_DELAY_MS, log = console.error, saveState, restoreState }) {
  const file = join(dir, FILE_NAME);
  const temporary = `${file}.tmp`;
  let enabled = true;
  /** まだ書いていない変更があるとき、最新の部屋を取り出す関数。 @type {GetRooms | null} */
  let pending = null;
  /** @type {NodeJS.Timeout | null} */
  let timer = null;
  /** @type {Promise<boolean> | null} */
  let writing = null;
  let failing = false;

  /** @returns {Promise<SavedRoom[]>} */
  async function load() {
    try {
      return parseRooms(await readFile(file, "utf8"), { restoreState });
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error)?.code === "ENOENT") return [];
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

  /** @param {Iterable<SavedRoom>} rooms */
  async function write(rooms) {
    const text = serializeRooms(rooms, { saveState });
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const handle = await open(temporary, "w", 0o600);
    try {
      // 前回の書きかけが残っていると、作成時の権限の指定が効かない。
      await chmod(temporary, 0o600);
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  }

  /** 1回だけ書く。成功したら true。失敗してもゲームは止めず、変更は次の保存に残す。 */
  async function writePending() {
    const getRooms = /** @type {GetRooms} */ (pending);
    pending = null;
    try {
      await write(getRooms());
      if (failing) log("部屋の保存が再開しました");
      failing = false;
      return true;
    } catch (error) {
      pending ??= getRooms;
      const reason =
        error instanceof UnsupportedValueError
          ? error.message
          : (/** @type {NodeJS.ErrnoException} */ (error)?.code ?? "不明なエラー");
      if (!failing) log(`部屋を保存できません（${reason}）。ゲームは続けられます: ${file}`);
      failing = true;
      return false;
    }
  }

  /** @param {number} delay */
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
    /** 変更を知らせる。続けて呼ばれた分は1回にまとめて書く。 @param {GetRooms} getRooms */
    save(getRooms) {
      if (!enabled) return;
      pending = getRooms;
      arm(delayMs);
    },
    /** 終了前に、残っている変更を書き切る。 */
    async flush() {
      await writing;
      if (timer) clearTimeout(timer);
      timer = null;
      while (pending && (await writePending()));
    },
  };
}

/** Socket.IO とゲームの橋渡し。認証、部屋の保管、受信者ごとの送信を受け持つ。 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { CODE_ALPHABET, CODE_LENGTH, normalizeCode } from "../shared/index.mjs";
import { GameError } from "./error.mjs";
import { TOKEN_PATTERN } from "./store.mjs";

/** 最後の操作からこの時間がたった部屋は消す。 */
export const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const SWEEP_MS = 10 * 60 * 1000;
const MAX_ROOMS = 1000;
/** maxRooms を決めたゲームで、誰もつながっていない部屋を、次の部屋のために片付けてよくなるまでの時間。 */
export const EMPTY_ROOM_MS = 10 * 60 * 1000;
/** setTimeout に渡せる最長の時間。 */
const MAX_DELAY_MS = 2 ** 31 - 1;

const newToken = () => randomBytes(24).toString("base64url");

/**
 * 端末を表す公開用のID。トークンから一方向に作るので、他の人に見えても本人にはなりすませない。
 * @param {string} token
 */
const toDeviceId = (token) => createHash("sha256").update(token).digest("base64url").slice(0, 16);

/** @param {string} actual @param {unknown} given */
function sameToken(actual, given) {
  if (typeof given !== "string") return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** @typedef {Record<string, any>} Payload 届いた値。形は確かめていない */
/**
 * @typedef {object} RoomInfo 部屋のいまの様子
 * @property {string} code 部屋コード
 * @property {() => number} now いまの時刻（ミリ秒）
 * @property {Set<string>} connected 接続中の参加者の deviceId
 * @property {Set<string>} projectors 接続中の大画面の connectionId
 */
/**
 * @typedef {RoomInfo & { notify: (type: string, payload?: object) => void }} Context
 *   notify は、状態に残さない演出の合図を部屋の全員へ送る。秘密の情報を入れてはいけない
 */
/**
 * @template State
 * @typedef {object} Timer 時間で進む仕組み
 * @property {(state: State, info: RoomInfo) => number | null} at 次に run を呼ぶ時刻（ミリ秒）。不要なら null
 * @property {(state: State, context: Context) => void} run
 */
/**
 * @template State
 * @typedef {object} Game ゲームごとの決まり
 * @property {(options: Payload) => State} createState 部屋を作ったときの状態
 * @property {Record<string, (state: State, payload: Payload, context: Context) => void>} hostActions 司会者の操作
 * @property {Record<string, (state: State, payload: Payload, deviceId: string, context: Context) => void>} playerActions 参加者の操作
 * @property {Record<string, (state: State, payload: Payload, connectionId: string, context: Context) => void>} [projectorActions]
 *   大画面からの操作。大画面は部屋コードだけで誰でも開けるので、ゲームの進行は任せない
 * @property {{
 *   host: (state: State, connected: Set<string>, info: RoomInfo) => object,
 *   projector: (state: State, connectionId: string, info: RoomInfo) => object,
 *   player: (state: State, deviceId: string, info: RoomInfo) => object,
 * }} views 役割ごとに送る内容。connected は接続中の参加者の deviceId
 * @property {Record<string, Timer<State>>} [timers]
 * @property {(state: State, change: { role: "player" | "projector", id: string, connected: boolean }, context: Context) => void} [onConnectionChange]
 *   参加者か大画面がつながった・切れたとき。id は deviceId か connectionId。書いておくと、接続の増減も全員に配信する
 * @property {(state: State, info: RoomInfo) => void} [onClose] 部屋が消えたとき。サーバーの終了では呼ばない
 * @property {number} [maxRooms] 同時に作れる部屋の数
 * @property {(state: State) => unknown} [saveState] ファイルに残す形に直す。渡された state は書き換えない
 * @property {(saved: any) => State} [restoreState] saveState の結果から状態に戻す。形がおかしければ例外を投げる
 */
/**
 * @template State
 * @typedef {{ code: string, hostToken: string, lastActivity: number, state: State }} Room
 */
/** @typedef {{ code: string, role: "host" } | { code: string, role: "projector", connectionId: string } | { code: string, role: "player", deviceId: string }} Seat */
/** @typedef {ReturnType<typeof attachRooms>} Rooms */

/**
 * @template State
 * @param {import("socket.io").Server} io
 * @param {Game<State>} game
 * @param {{ now?: () => number, rooms?: Room<State>[], onChange?: (getRooms: () => Iterable<Room<State>>) => void }} [options]
 *   now はテスト用の時計。rooms は復元した部屋。onChange は部屋が変わるたびに呼ばれる
 */
export function attachRooms(io, game, { now = Date.now, rooms: restored = [], onChange = () => {} } = {}) {
  /** @type {Map<string, Room<State>>} */
  const rooms = new Map();
  /** 部屋コード → その部屋を見ているソケットと席。 @type {Map<string, Map<import("socket.io").Socket, Seat>>} */
  const members = new Map();
  /** @type {WeakMap<import("socket.io").Socket, Seat>} */
  const seats = new WeakMap();

  /** 誰もいなくなった時刻。誰かいる部屋は入っていない。 @type {Map<string, number>} */
  const emptySince = new Map();
  /** 動いているタイマー。部屋コード → 名前 → 予定。 @type {Map<string, Map<string, { at: number, timeout?: NodeJS.Timeout }>>} */
  const alarms = new Map();
  let stopped = false;

  const save = () => onChange(() => rooms.values());

  /** @param {string} code */
  const membersOf = (code) => members.get(code) ?? new Map();
  /** @param {Room<State>} room */
  const isExpired = (room) => now() - room.lastActivity >= ROOM_TTL_MS;

  /** 返事を返す相手がいない処理で、ゲームの例外がサーバーを落とさないようにする。 @param {string} label @param {() => void} task */
  function guard(label, task) {
    try {
      task();
    } catch (error) {
      console.error(`[${label}]`, error);
    }
  }

  /** @param {Room<State>} room @returns {RoomInfo} */
  function infoOf({ code }) {
    const connected = new Set();
    const projectors = new Set();
    for (const seat of membersOf(code).values()) {
      if (seat.role === "player") connected.add(seat.deviceId);
      if (seat.role === "projector") projectors.add(seat.connectionId);
    }
    return { code, now, connected, projectors };
  }

  /** @param {string} code */
  function clearAlarms(code) {
    for (const { timeout } of alarms.get(code)?.values() ?? []) clearTimeout(timeout);
    alarms.delete(code);
  }

  /** @param {Room<State>} room */
  function deleteRoom(room) {
    const { code } = room;
    const info = infoOf(room);
    rooms.delete(code);
    emptySince.delete(code);
    clearAlarms(code);
    for (const socket of membersOf(code).keys()) {
      seats.delete(socket);
      socket.emit("room_gone");
    }
    members.delete(code);
    save();
    guard("onClose", () => game.onClose?.(room.state, info));
  }

  function sweep() {
    for (const room of [...rooms.values()]) if (isExpired(room)) deleteRoom(room);
  }

  /** @param {unknown} value */
  function findRoom(value) {
    const room = rooms.get(normalizeCode(value));
    if (room && isExpired(room)) deleteRoom(room);
    else if (room) return room;
    throw new GameError("部屋が見つかりません", "room_not_found");
  }

  /** @param {Room<State>} room @param {Seat} seat @param {RoomInfo} [info] */
  function buildView(room, seat, info = infoOf(room)) {
    if (seat.role === "player") return game.views.player(room.state, seat.deviceId, info);
    if (seat.role === "projector") return game.views.projector(room.state, seat.connectionId, info);
    return game.views.host(room.state, info.connected, info);
  }

  /** @param {Room<State>} room @param {(seat: Seat) => boolean} [filter] */
  function broadcast(room, filter = () => true) {
    const info = infoOf(room);
    for (const [socket, seat] of membersOf(room.code)) {
      if (filter(seat)) socket.emit("state", buildView(room, seat, info));
    }
  }

  /** 状態が決めた時刻に合わせて、タイマーを掛け直す。時刻が同じなら、そのまま待つ。 @param {Room<State>} room */
  function arm(room) {
    if (!game.timers || stopped || rooms.get(room.code) !== room) return;
    const info = infoOf(room);
    const inRoom = alarms.get(room.code) ?? new Map();
    alarms.set(room.code, inRoom);
    for (const [name, timer] of Object.entries(game.timers)) {
      guard(`timers.${name}`, () => {
        const at = timer.at(room.state, info);
        const current = inRoom.get(name);
        if (current?.at === at) return;
        clearTimeout(current?.timeout);
        inRoom.delete(name);
        if (at === null || !Number.isFinite(at)) return;
        /** 鳴らしたあとも at を覚えておき、run が時刻を進めなかったときに鳴り続けないようにする。
         * @type {{ at: number, timeout?: NodeJS.Timeout }} */
        const alarm = { at };
        inRoom.set(name, alarm);
        const wait = () => {
          alarm.timeout = setTimeout(() => {
            // 少し早く呼ばれたときと、一度に待てる長さを超えるときは、残りを待つ。
            if (now() < at) wait();
            else guard(`timers.${name}`, () => change(room, (context) => timer.run(room.state, context)));
          }, Math.min(Math.max(0, at - now()), MAX_DELAY_MS));
          alarm.timeout.unref();
        };
        wait();
      });
    }
  }

  /** 状態を変え、保存・タイマー・配信までを行う。例外が出たら、何も送らない。
   * @param {Room<State>} room @param {(context: Context) => void} task */
  function change(room, task) {
    /** @type {{ type: string, payload: object }[]} */
    const notices = [];
    task({ ...infoOf(room), notify: (type, payload = {}) => notices.push({ type, payload }) });
    save();
    arm(room);
    broadcast(room);
    for (const socket of membersOf(room.code).keys()) {
      for (const notice of notices) socket.emit("notice", notice);
    }
  }

  /** 接続が増減しても変わるのは司会者画面だけなので、そこにだけ送る。 @param {Room<State>} room */
  const notifyHosts = (room) => broadcast(room, (seat) => seat.role === "host");

  /** 席が増減したあとに呼ぶ。同じ端末の別の画面が残っているときは、増減に数えない。
   * @param {Room<State>} room @param {Seat} seat @param {boolean} connected */
  function seatChanged(room, seat, connected) {
    if (seat.role === "host") return;
    const { role } = seat;
    const id = role === "player" ? seat.deviceId : seat.connectionId;
    const others = [...membersOf(room.code).values()].filter(
      (other) => other !== seat && other.role === "player" && role === "player" && other.deviceId === id,
    );
    const { onConnectionChange } = game;
    if (onConnectionChange && others.length === 0) {
      guard("onConnectionChange", () =>
        change(room, (context) => onConnectionChange(room.state, { role, id, connected }, context)),
      );
    } else if (role === "player") {
      guard("views.host", () => notifyHosts(room));
    }
  }

  /** @param {import("socket.io").Socket} socket */
  function leave(socket) {
    const seat = seats.get(socket);
    if (!seat) return;
    seats.delete(socket);
    const inRoom = membersOf(seat.code);
    inRoom.delete(socket);
    if (inRoom.size === 0) {
      members.delete(seat.code);
      emptySince.set(seat.code, now());
    }
    const room = rooms.get(seat.code);
    if (room) seatChanged(room, seat, false);
  }

  /** 上限まで部屋があるとき、使われていない部屋を片付けて場所を空ける。 */
  function makeSpace() {
    sweep();
    if (rooms.size < (game.maxRooms ?? MAX_ROOMS)) return;
    if (!game.maxRooms) throw new GameError("部屋がいっぱいです。あとで試してください", "busy");
    const [oldest] = [...emptySince].sort(([, a], [, b]) => a - b);
    const room = oldest && now() - oldest[1] >= EMPTY_ROOM_MS && rooms.get(oldest[0]);
    if (!room) {
      throw new GameError(
        "ほかの部屋を使っています。司会者が部屋を閉じるか、全員が画面を閉じて10分たつと作れます",
        "busy",
      );
    }
    deleteRoom(room);
  }

  /** @type {Record<string, (socket: import("socket.io").Socket, payload: Payload) => object | void>} */
  const handlers = {
    create_room(_socket, payload) {
      const state = game.createState(payload);
      makeSpace();
      let code;
      do {
        code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
      } while (rooms.has(code));
      const hostToken = newToken();
      const room = { code, hostToken, lastActivity: now(), state };
      rooms.set(code, room);
      emptySince.set(code, now());
      save();
      arm(room);
      return { room: code, token: hostToken };
    },

    /**
     * 参加者のトークンは、名前の登録より先に渡す。登録の返事だけが届かなかった場合も、
     * 端末が同じトークンを出し直せば復帰できる。
     */
    enter(socket, { room: code, role, token }) {
      const room = findRoom(code);
      /** @type {Seat} */
      let seat;
      let playerToken;
      if (role === "host") {
        if (!sameToken(room.hostToken, token)) {
          throw new GameError("この端末では司会者の操作はできません", "not_host");
        }
        seat = { code: room.code, role };
      } else if (role === "projector") {
        seat = { code: room.code, role, connectionId: socket.id };
      } else if (role === "player") {
        playerToken = typeof token === "string" && TOKEN_PATTERN.test(token) ? token : newToken();
        seat = { code: room.code, role, deviceId: toDeviceId(playerToken) };
      } else {
        throw new GameError("正しく送信できませんでした");
      }
      leave(socket);
      seats.set(socket, seat);
      const inRoom = members.get(room.code) ?? new Map();
      members.set(room.code, inRoom.set(socket, seat));
      emptySince.delete(room.code);
      seatChanged(room, seat, true);
      return { view: buildView(room, seat), ...(playerToken && { token: playerToken }) };
    },

    /** 権限は送られてきた値ではなく、enter で確かめた席で決める。 */
    action(socket, { type, payload }) {
      const seat = seats.get(socket);
      if (!seat) throw new GameError("部屋に入り直してください", "no_seat");
      const room = findRoom(seat.code);
      const input = payload && typeof payload === "object" ? payload : {};
      change(room, (context) => {
        if (seat.role === "host" && Object.hasOwn(game.hostActions, type)) {
          game.hostActions[type](room.state, input, context);
        } else if (seat.role === "player" && Object.hasOwn(game.playerActions, type)) {
          game.playerActions[type](room.state, input, seat.deviceId, context);
        } else if (seat.role === "projector" && game.projectorActions && Object.hasOwn(game.projectorActions, type)) {
          game.projectorActions[type](room.state, input, seat.connectionId, context);
        } else {
          throw new GameError("この画面ではできない操作です", "forbidden");
        }
        room.lastActivity = now();
      });
    },

    /** 司会者が同じゲームで部屋を作り直したとき、前の部屋の参加者と大画面に知らせる。
     * 前の部屋にまだ司会者の画面があれば、続けているかもしれないので知らせない。 */
    move_room(_socket, { room: code, token }) {
      const room = findRoom(code);
      if (!sameToken(room.hostToken, token)) throw new GameError("この端末では司会者の操作はできません", "not_host");
      const inRoom = [...membersOf(room.code)];
      if (inRoom.some(([, seat]) => seat.role === "host")) return;
      for (const [socket] of inRoom) socket.emit("room_moved");
    },

    close_room(socket) {
      const seat = seats.get(socket);
      if (!seat) throw new GameError("部屋に入り直してください", "no_seat");
      if (seat.role !== "host") throw new GameError("この画面ではできない操作です", "forbidden");
      deleteRoom(findRoom(seat.code));
    },
  };

  io.on("connection", (socket) => {
    for (const [event, handler] of Object.entries(handlers)) {
      socket.on(event, (payload, ack) => {
        const reply = typeof ack === "function" ? ack : () => {};
        try {
          if (!payload || typeof payload !== "object") throw new GameError("正しく送信できませんでした");
          reply({ ok: true, ...handler(socket, payload) });
        } catch (error) {
          if (error instanceof GameError) {
            reply({ ok: false, code: error.code, message: error.message });
          } else {
            console.error(`[${event}]`, error);
            reply({ ok: false, code: "internal", message: "処理できませんでした" });
          }
        }
      });
    }
    socket.on("disconnect", () => leave(socket));
  });

  for (const room of restored) {
    if (isExpired(room)) continue;
    rooms.set(room.code, room);
    emptySince.set(room.code, now());
  }
  if (rooms.size < restored.length) save();
  for (const room of rooms.values()) arm(room);

  const sweeper = setInterval(sweep, SWEEP_MS);
  sweeper.unref();

  return {
    sweep,
    /** 部屋コードと司会者のトークンが合うか。Socket.IO を通らない要求の認証に使う。 @param {unknown} code @param {unknown} token */
    isHost(code, token) {
      const room = rooms.get(normalizeCode(code));
      return Boolean(room && !isExpired(room) && sameToken(room.hostToken, token));
    },
    /**
     * Socket.IO を通らない処理から状態を変え、全員へ配信する。部屋がなければ何もせず false を返す。
     * @param {string} code
     * @param {(state: State, context: Context) => void} [task] 省くと、配信だけをする
     */
    update(code, task = () => {}) {
      const room = rooms.get(normalizeCode(code));
      if (!room || isExpired(room)) return false;
      change(room, (context) => task(room.state, context));
      room.lastActivity = now();
      return true;
    },
    /** タイマーを止める。 */
    stop() {
      stopped = true;
      clearInterval(sweeper);
      for (const code of [...alarms.keys()]) clearAlarms(code);
    },
  };
}

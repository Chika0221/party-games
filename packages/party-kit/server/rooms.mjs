/** Socket.IO とゲームの橋渡し。認証、部屋の保管、受信者ごとの送信を受け持つ。 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { CODE_ALPHABET, CODE_LENGTH, normalizeCode } from "../shared/index.mjs";
import { GameError } from "./error.mjs";

/** 最後の操作からこの時間がたった部屋は消す。 */
export const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const SWEEP_MS = 10 * 60 * 1000;
const MAX_ROOMS = 1000;

const TOKEN_PATTERN = /^[\w-]{32}$/;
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
 * @template State
 * @typedef {object} Game ゲームごとの決まり
 * @property {(options: Payload) => State} createState 部屋を作ったときの状態
 * @property {Record<string, (state: State, payload: Payload) => void>} hostActions 司会者の操作
 * @property {Record<string, (state: State, payload: Payload, deviceId: string) => void>} playerActions 参加者の操作
 * @property {{
 *   host: (state: State, connected: Set<string>) => object,
 *   projector: (state: State) => object,
 *   player: (state: State, deviceId: string) => object,
 * }} views 役割ごとに送る内容。connected は接続中の参加者の deviceId
 */
/**
 * @template State
 * @typedef {{ code: string, hostToken: string, lastActivity: number, state: State }} Room
 */
/** @typedef {{ code: string, role: "host" | "projector" } | { code: string, role: "player", deviceId: string }} Seat */

/**
 * @template State
 * @param {import("socket.io").Server} io
 * @param {Game<State>} game
 * @param {{ now?: () => number }} [options] now はテスト用の時計
 */
export function attachRooms(io, game, { now = Date.now } = {}) {
  /** @type {Map<string, Room<State>>} */
  const rooms = new Map();
  /** 部屋コード → その部屋を見ているソケットと席。 @type {Map<string, Map<import("socket.io").Socket, Seat>>} */
  const members = new Map();
  /** @type {WeakMap<import("socket.io").Socket, Seat>} */
  const seats = new WeakMap();

  /** @param {string} code */
  const membersOf = (code) => members.get(code) ?? new Map();
  /** @param {Room<State>} room */
  const isExpired = (room) => now() - room.lastActivity >= ROOM_TTL_MS;

  /** @param {string} code */
  function deleteRoom(code) {
    rooms.delete(code);
    for (const socket of membersOf(code).keys()) {
      seats.delete(socket);
      socket.emit("room_gone");
    }
    members.delete(code);
  }

  function sweep() {
    for (const room of [...rooms.values()]) if (isExpired(room)) deleteRoom(room.code);
  }

  /** @param {unknown} value */
  function findRoom(value) {
    const room = rooms.get(normalizeCode(value));
    if (room && isExpired(room)) deleteRoom(room.code);
    else if (room) return room;
    throw new GameError("部屋が見つかりません", "room_not_found");
  }

  /** @param {Room<State>} room @param {Seat} seat */
  function buildView(room, seat) {
    if (seat.role === "player") return game.views.player(room.state, seat.deviceId);
    if (seat.role === "projector") return game.views.projector(room.state);
    /** @type {Set<string>} */
    const connected = new Set();
    for (const other of membersOf(room.code).values()) if (other.role === "player") connected.add(other.deviceId);
    return game.views.host(room.state, connected);
  }

  /** @param {Room<State>} room @param {(seat: Seat) => boolean} [filter] */
  function broadcast(room, filter = () => true) {
    for (const [socket, seat] of membersOf(room.code)) {
      if (filter(seat)) socket.emit("state", buildView(room, seat));
    }
  }

  /** 接続が増減しても変わるのは司会者画面だけなので、そこにだけ送る。 @param {Room<State>} room */
  const notifyHosts = (room) => broadcast(room, (seat) => seat.role === "host");

  /** @param {import("socket.io").Socket} socket */
  function leave(socket) {
    const seat = seats.get(socket);
    if (!seat) return;
    seats.delete(socket);
    const inRoom = membersOf(seat.code);
    inRoom.delete(socket);
    if (inRoom.size === 0) members.delete(seat.code);
    const room = rooms.get(seat.code);
    if (room && seat.role === "player") notifyHosts(room);
  }

  /** @type {Record<string, (socket: import("socket.io").Socket, payload: Payload) => object | void>} */
  const handlers = {
    create_room(_socket, payload) {
      sweep();
      if (rooms.size >= MAX_ROOMS) throw new GameError("部屋がいっぱいです。あとで試してください", "busy");
      const state = game.createState(payload);
      let code;
      do {
        code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
      } while (rooms.has(code));
      const hostToken = newToken();
      rooms.set(code, { code, hostToken, lastActivity: now(), state });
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
        seat = { code: room.code, role };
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
      if (role === "player") notifyHosts(room);
      return { view: buildView(room, seat), ...(playerToken && { token: playerToken }) };
    },

    /** 権限は送られてきた値ではなく、enter で確かめた席で決める。 */
    action(socket, { type, payload }) {
      const seat = seats.get(socket);
      if (!seat) throw new GameError("部屋に入り直してください", "no_seat");
      const room = findRoom(seat.code);
      const input = payload && typeof payload === "object" ? payload : {};
      if (seat.role === "host" && Object.hasOwn(game.hostActions, type)) {
        game.hostActions[type](room.state, input);
      } else if (seat.role === "player" && Object.hasOwn(game.playerActions, type)) {
        game.playerActions[type](room.state, input, seat.deviceId);
      } else {
        throw new GameError("この画面ではできない操作です", "forbidden");
      }
      room.lastActivity = now();
      broadcast(room);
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

  const timer = setInterval(sweep, SWEEP_MS);
  timer.unref();
  return { sweep, stop: () => clearInterval(timer) };
}

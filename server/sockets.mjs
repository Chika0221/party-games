/** Socket.IO とゲームの橋渡し。認証、部屋の保管、受信者ごとの送信を受け持つ。 */
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { CODE_ALPHABET, CODE_LENGTH, normalizeCode } from "../shared/constants.mjs";
import {
  GameError,
  addPlayer,
  applyHostAction,
  buildHostView,
  buildPlayerView,
  buildProjectorView,
  createRoom,
  isExpired,
  submitAnswer,
} from "./game.mjs";

const MAX_ROOMS = 1000;
const SWEEP_MS = 10 * 60 * 1000;

const newToken = () => randomBytes(24).toString("base64url");
const TOKEN_PATTERN = /^[\w-]{32}$/;
const newPublicId = () => randomBytes(6).toString("base64url");

function sameToken(actual, given) {
  if (typeof given !== "string") return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * @param {import("socket.io").Server} io
 * @param {{ now?: () => number, rooms?: ReturnType<typeof createRoom>[], onChange?: (getRooms: () => Iterable<object>) => void }} [options]
 *   rooms は復元した部屋。onChange は部屋が変わるたびに呼ぶ（保存用）。
 * @returns {{ sweep: () => void, stop: () => void }}
 */
export function attachGame(io, { now = Date.now, rooms: restored = [], onChange = () => {} } = {}) {
  /** @type {Map<string, ReturnType<typeof createRoom>>} */
  const rooms = new Map(restored.map((room) => [room.code, room]));
  /** 部屋コード → その部屋を見ているソケット。 */
  const members = new Map();

  const membersOf = (code) => members.get(code) ?? new Set();

  const changed = () => onChange(() => rooms.values());

  function deleteRoom(code) {
    rooms.delete(code);
    changed();
    for (const socket of membersOf(code)) {
      socket.data.seat = null;
      socket.emit("room_gone");
    }
    members.delete(code);
  }

  function findRoom(value) {
    const room = rooms.get(normalizeCode(value));
    if (room && isExpired(room, now())) deleteRoom(room.code);
    else if (room) return room;
    throw new GameError("room_not_found", "部屋が見つかりません");
  }

  function findHostRoom(payload) {
    const room = findRoom(payload.room);
    if (!sameToken(room.hostToken, payload.token)) {
      throw new GameError("not_host", "この端末では司会者の操作はできません");
    }
    return room;
  }

  function connectedTokens(code) {
    const tokens = new Set();
    for (const { data } of membersOf(code)) {
      if (data.seat.role === "player") tokens.add(data.seat.deviceToken);
    }
    return tokens;
  }

  function buildView(room, seat) {
    if (seat.role === "host") return buildHostView(room, connectedTokens(room.code));
    if (seat.role === "projector") return buildProjectorView(room);
    return buildPlayerView(room, seat.deviceToken);
  }

  function broadcast(room) {
    for (const socket of membersOf(room.code)) socket.emit("state", buildView(room, socket.data.seat));
  }

  /** 接続が増減しても変わるのは司会者画面だけなので、そこにだけ送る。 */
  function notifyHosts(room) {
    for (const socket of membersOf(room.code)) {
      if (socket.data.seat.role === "host") socket.emit("state", buildView(room, socket.data.seat));
    }
  }

  function leave(socket) {
    const { seat } = socket.data;
    if (!seat) return;
    socket.data.seat = null;
    const set = membersOf(seat.code);
    set.delete(socket);
    if (set.size === 0) members.delete(seat.code);
    const room = rooms.get(seat.code);
    if (room && seat.role === "player") notifyHosts(room);
  }

  function enter(socket, room, seat) {
    leave(socket);
    socket.data.seat = { ...seat, code: room.code };
    if (!members.has(room.code)) members.set(room.code, new Set());
    members.get(room.code).add(socket);
    if (seat.role === "player") notifyHosts(room);
    return buildView(room, socket.data.seat);
  }

  function requirePlayerSeat(socket) {
    const { seat } = socket.data;
    if (seat?.role !== "player") throw new GameError("room_not_found", "部屋に入り直してください");
    return { room: findRoom(seat.code), seat };
  }

  function commit(room) {
    room.lastActivity = now();
    changed();
    broadcast(room);
  }

  const handlers = {
    create_room(_socket, { totalRounds }) {
      sweep();
      if (rooms.size >= MAX_ROOMS) throw new GameError("busy", "部屋がいっぱいです。あとで試してください");
      let code;
      do {
        code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
      } while (rooms.has(code));
      const room = createRoom({ code, hostToken: newToken(), totalRounds, now: now() });
      rooms.set(code, room);
      changed();
      return { room: code, token: room.hostToken };
    },

    enter_host(socket, payload) {
      return { view: enter(socket, findHostRoom(payload), { role: "host" }) };
    },

    enter_projector(socket, payload) {
      return { view: enter(socket, findRoom(payload.room), { role: "projector" }) };
    },

    /**
     * 端末トークンを登録より先に渡す。登録の返事だけが届かなかった場合も、
     * 端末が同じトークンを出し直せば復帰できる。
     */
    enter_player(socket, payload) {
      const room = findRoom(payload.room);
      const deviceToken = TOKEN_PATTERN.test(payload.deviceToken) ? payload.deviceToken : newToken();
      return { deviceToken, view: enter(socket, room, { role: "player", deviceToken }) };
    },

    join(socket, { name, generation }) {
      const { room, seat } = requirePlayerSeat(socket);
      addPlayer(room, { id: newPublicId(), deviceToken: seat.deviceToken, name, generation });
      commit(room);
    },

    answer(socket, payload) {
      const { room, seat } = requirePlayerSeat(socket);
      submitAnswer(room, seat.deviceToken, payload);
      commit(room);
    },

    host_action(_socket, payload) {
      const room = findHostRoom(payload);
      const result = applyHostAction(room, payload.action);
      commit(room);
      return result;
    },
  };

  function sweep() {
    for (const room of [...rooms.values()]) if (isExpired(room, now())) deleteRoom(room.code);
  }

  io.on("connection", (socket) => {
    socket.data.seat = null;
    for (const [event, handler] of Object.entries(handlers)) {
      socket.on(event, (payload, ack) => {
        const reply = typeof ack === "function" ? ack : () => {};
        try {
          if (!payload || typeof payload !== "object") throw new GameError("bad_request", "正しく送信できませんでした");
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

  // 止まっている間に期限が切れた部屋は、復元せずにファイルからも消す。
  sweep();
  const timer = setInterval(sweep, SWEEP_MS);
  timer.unref();
  return { sweep, stop: () => clearInterval(timer) };
}

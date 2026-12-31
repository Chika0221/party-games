import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { BASE_PATH } from "./browser";
import { followParty, isSameGame, registerRoom, rememberName } from "./next";
import { readStorage, writeStorage } from "./storage";

const TIMEOUT_MS = 6000;
const RETRY_MS = 1000;
const OFFLINE = { ok: false, code: "offline", message: "通信できませんでした。もう一度試してください" } as const;

type Role = "host" | "player" | "projector";
export type Reply<T = object> = ({ ok: true } & T) | { ok: false; code: string; message: string };
/** 状態に残らない、演出の合図。payload の形は、送るゲームが決める。 */
export type Notice = { type: string; payload: object };
export type RoomStatus = "connecting" | "ready" | "not_found" | "not_host";

/** 返事が来ないときも必ず結果を返す。 */
async function request<T = object>(socket: Socket | null, event: string, payload: object): Promise<Reply<T>> {
  // 切断中に送ると、再接続後に忘れた頃に届いてしまうので送らない。
  if (!socket?.connected) return OFFLINE;
  try {
    return await socket.timeout(TIMEOUT_MS).emitWithAck(event, payload);
  } catch {
    return OFFLINE;
  }
}

/**
 * ゲームの画面から使う通信のまとまり。
 * @param name 保存先の名前。同じアドレスで別のゲームを動かしても、合言葉が混ざらないようにする
 * @param options.keepName 操作 join の name を、次のゲームの名前の欄に入れる。1台で何人も参加するゲームでは false にし、rememberName を自分で呼ぶ
 */
export function createPartyClient<Views extends Record<Role, object>>(name: string, { keepName = true } = {}) {
  const tokenKey = (role: Role, code: string) => `${name}:${role}:${code}`;

  /** 部屋を作り、司会者の合言葉をこの端末に保存する。 */
  async function createRoom(options: object = {}): Promise<Reply<{ room: string }>> {
    const socket = io({ path: `${BASE_PATH}/socket.io` });
    // つながらないときも「作成中」のまま止めない。
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, TIMEOUT_MS);
      socket.once("connect", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    const reply = await request<{ room: string; token: string }>(socket, "create_room", options);
    if (reply.ok) {
      writeStorage(tokenKey("host", reply.room), reply.token);
      const previous = await registerRoom(reply.room);
      // 同じゲームで作り直したときは、前の部屋の通信が切れないので、移るように知らせる。
      if (isSameGame(previous)) {
        await request(socket, "move_room", { room: previous.room, token: readStorage(tokenKey("host", previous.room)) });
      }
    }
    socket.disconnect();
    if (!reply.ok) return reply;
    return { ok: true, room: reply.room };
  }

  /** この端末に保存した司会者の合言葉。アップロードなど、Socket.IO を通らない要求に付ける。 */
  const hostToken = (code: string) => readStorage(tokenKey("host", code));

  /** 部屋に入り、切断したら自動で入り直す。 */
  function useRoom<R extends Role>(role: R, code: string, { onNotice }: { onNotice?: (notice: Notice) => void } = {}) {
    const socketRef = useRef<Socket | null>(null);
    const [status, setStatus] = useState<RoomStatus>("connecting");
    const [online, setOnline] = useState(false);
    const [view, setView] = useState<Views[R] | null>(null);

    const handleNotice = useEffectEvent((notice: Notice) => onNotice?.(notice));

    useEffect(() => {
      const socket = io({ path: `${BASE_PATH}/socket.io` });
      socketRef.current = socket;
      let retry: ReturnType<typeof setTimeout> | undefined;
      const follower = role === "host" ? null : followParty(role, code);
      const lose = () => {
        setStatus("not_found");
        follower?.gone();
      };

      async function enter() {
        clearTimeout(retry);
        const reply = await request<{ view: Views[R]; token?: string }>(socket, "enter", {
          room: code,
          role,
          ...(role !== "projector" && { token: readStorage(tokenKey(role, code)) }),
        });
        if (reply.ok) {
          if (reply.token) writeStorage(tokenKey(role, code), reply.token);
          setView(reply.view);
          setStatus("ready");
          setOnline(true);
          follower?.online();
        } else if (reply.code === "not_host") {
          setStatus("not_host");
        } else if (reply.code === "room_not_found") {
          lose();
        } else if (socket.connected) {
          retry = setTimeout(enter, RETRY_MS);
        }
      }

      socket.on("connect", enter);
      socket.on("disconnect", () => {
        setOnline(false);
        follower?.offline();
      });
      socket.on("connect_error", () => follower?.offline());
      socket.on("state", setView);
      socket.on("notice", (notice: Notice) => handleNotice(notice));
      socket.on("room_gone", lose);
      socket.on("room_moved", () => follower?.moved());

      // ブラウザは離れた画面を「戻る」のために残し、通信もつないだままにすることがある。
      // 司会者が離れたことがサーバーに伝わるように、自分で切り、戻ったらつなぎ直す。
      const leave = () => role === "host" && socket.disconnect();
      const comeBack = (event: PageTransitionEvent) => role === "host" && event.persisted && socket.connect();
      window.addEventListener("pagehide", leave);
      window.addEventListener("pageshow", comeBack);
      return () => {
        window.removeEventListener("pagehide", leave);
        window.removeEventListener("pageshow", comeBack);
        clearTimeout(retry);
        follower?.stop();
        socket.disconnect();
      };
    }, [role, code]);

    /** その役割の操作を送る。 */
    const act = useCallback(
      async (type: string, payload: object = {}) => {
        const reply = await request(socketRef.current, "action", { type, payload });
        if (keepName && role === "player" && type === "join" && reply.ok && "name" in payload && typeof payload.name === "string") {
          rememberName(payload.name);
        }
        return reply;
      },
      [role],
    );

    /** 部屋を閉じる。司会者だけが使える。見ている全員が「部屋が見つかりません」になる。 */
    const closeRoom = useCallback(() => request(socketRef.current, "close_room", {}), []);

    return { status, online, view, act, closeRoom };
  }

  return { createRoom, useRoom, hostToken };
}

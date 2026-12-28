import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { BASE_PATH } from "./browser";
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
 */
export function createPartyClient<Views extends Record<Role, object>>(name: string) {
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
    socket.disconnect();
    if (!reply.ok) return reply;
    writeStorage(tokenKey("host", reply.room), reply.token);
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
        } else if (reply.code === "not_host") {
          setStatus("not_host");
        } else if (reply.code === "room_not_found") {
          setStatus("not_found");
        } else if (socket.connected) {
          retry = setTimeout(enter, RETRY_MS);
        }
      }

      socket.on("connect", enter);
      socket.on("disconnect", () => setOnline(false));
      socket.on("state", setView);
      socket.on("notice", (notice: Notice) => handleNotice(notice));
      socket.on("room_gone", () => setStatus("not_found"));
      return () => {
        clearTimeout(retry);
        socket.disconnect();
      };
    }, [role, code]);

    /** その役割の操作を送る。 */
    const act = useCallback(
      (type: string, payload: object = {}) => request(socketRef.current, "action", { type, payload }),
      [],
    );

    /** 部屋を閉じる。司会者だけが使える。見ている全員が「部屋が見つかりません」になる。 */
    const closeRoom = useCallback(() => request(socketRef.current, "close_room", {}), []);

    return { status, online, view, act, closeRoom };
  }

  return { createRoom, useRoom, hostToken };
}

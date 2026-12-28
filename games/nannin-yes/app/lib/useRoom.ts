"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { Reply, Views } from "@/shared/types";
import { deviceKey, hostKey, readStorage, writeStorage } from "./storage";

const TIMEOUT_MS = 6000;
const OFFLINE = { ok: false, code: "offline", message: "通信できませんでした。もう一度試してください" } as const;

export type RoomStatus = "connecting" | "ready" | "not_found" | "not_host";

/** 返事が来ないときも必ず結果を返す。 */
export async function request<T = object>(socket: Socket | null, event: string, payload: object): Promise<Reply<T>> {
  // 切断中に送ると、再接続後に忘れた頃に届いてしまうので送らない。
  if (!socket?.connected) return OFFLINE;
  try {
    return await socket.timeout(TIMEOUT_MS).emitWithAck(event, payload);
  } catch {
    return OFFLINE;
  }
}

/** 部屋に入り、切断したら自動で入り直す。 */
export function useRoom<R extends keyof Views>(role: R, code: string) {
  const socketRef = useRef<Socket | null>(null);
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [online, setOnline] = useState(false);
  const [view, setView] = useState<Views[R] | null>(null);

  useEffect(() => {
    const socket = io({ path: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/socket.io` });
    socketRef.current = socket;

    async function enter() {
      const reply = await request<{ view: Views[R]; deviceToken?: string }>(socket, `enter_${role}`, {
        room: code,
        ...(role === "host" && { token: readStorage(hostKey(code)) }),
        ...(role === "player" && { deviceToken: readStorage(deviceKey(code)) }),
      });
      if (reply.ok) {
        if (reply.deviceToken) writeStorage(deviceKey(code), reply.deviceToken);
        setView(reply.view);
        setStatus("ready");
        setOnline(true);
      } else if (reply.code === "not_host") {
        setStatus("not_host");
      } else if (reply.code === "room_not_found") {
        setStatus("not_found");
      } else if (socket.connected) {
        void enter();
      }
    }

    socket.on("connect", enter);
    socket.on("disconnect", () => setOnline(false));
    socket.on("state", setView);
    socket.on("room_gone", () => setStatus("not_found"));
    return () => {
      socket.disconnect();
    };
  }, [role, code]);

  const call = useCallback(
    (event: string, payload: object) => request(socketRef.current, event, payload),
    [],
  );

  return { status, online, view, call };
}

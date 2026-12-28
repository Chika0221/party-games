"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { io } from "socket.io-client";
import { hostKey, writeStorage } from "./lib/storage";
import { request } from "./lib/useRoom";

export function CreateRoom() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    setBusy(true);
    setError("");
    const socket = io({ path: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/socket.io` });
    // つながらないときも「作成中」のまま止めない。
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 6000);
      socket.once("connect", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    const reply = await request<{ room: string; token: string }>(socket, "create_room", {});
    socket.disconnect();
    if (reply.ok) {
      writeStorage(hostKey(reply.room), reply.token);
      router.push(`/admin?room=${reply.room}`);
    } else {
      setError(reply.message);
      setBusy(false);
    }
  }

  return (
    <>
      <button className="btn btn-big" onClick={create} disabled={busy}>{busy ? "作成中…" : "部屋を作る"}</button>
      <p className="error" role="alert">{error}</p>
    </>
  );
}

import { useState } from "react";
import type { Reply } from "party-kit/client";

export type Send = (type: string, payload?: object) => Promise<boolean>;

/** 操作を送っている間の二度押しを防ぎ、断られた理由を持つ。 */
export function useSend(act: (type: string, payload?: object) => Promise<Reply>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send: Send = async (type, payload) => {
    setBusy(true);
    const reply = await act(type, payload);
    setError(reply.ok ? "" : reply.message);
    setBusy(false);
    return reply.ok;
  };

  return { busy, error, send };
}

"use client";

import { useState } from "react";
import type { Reply } from "party-kit/client";

/** 操作を送っている間の二度押しを防ぎ、断られた理由を持つ。 */
export function useSend(act: (type: string, payload?: object) => Promise<Reply>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(type: string, payload?: object) {
    setBusy(true);
    const reply = await act(type, payload);
    setError(reply.ok ? "" : reply.message);
    setBusy(false);
    return reply.ok;
  }

  return { busy, error, send };
}

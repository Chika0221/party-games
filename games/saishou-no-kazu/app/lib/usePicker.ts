import { useRef, useState } from "react";
import type { Reply } from "party-kit/client";

/** 続けて押しても、この間隔より細かくは送らない。 */
const INTERVAL_MS = 250;

/**
 * 数の選択。押した瞬間に画面へ出し、送るのは1つずつにする。送信中に選び直したら、最後の1つだけを送る。
 * @param accepted サーバーが受け付けた数
 */
export function usePicker(
  { roundId, max, accepted, act }: {
    roundId: number; max: number; accepted: number[]; act: (type: string, payload: object) => Promise<Reply>;
  },
) {
  /** 押した順。null なら、サーバーの内容をそのまま見せる。 */
  const [draft, setDraft] = useState<number[] | null>(null);
  const [error, setError] = useState("");
  const waiting = useRef<number[] | null>(null);
  const sending = useRef(false);
  const chosen = draft ?? accepted;

  async function flush() {
    if (sending.current) return;
    sending.current = true;
    while (waiting.current) {
      const numbers = waiting.current;
      waiting.current = null;
      const reply = await act("pick", { roundId, numbers });
      setError(reply.ok ? "" : reply.message);
      if (!waiting.current) await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
    }
    sending.current = false;
    setDraft(null);
  }

  function toggle(number: number) {
    let next: number[];
    if (!chosen.includes(number)) next = [...chosen, number].slice(-max);
    else if (chosen.length > 1) next = chosen.filter((n) => n !== number);
    else return;
    setDraft(next);
    waiting.current = next;
    void flush();
  }

  return { chosen, sent: draft === null && accepted.length > 0, error, toggle };
}

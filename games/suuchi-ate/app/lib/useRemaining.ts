import { useEffect, useState } from "react";

/**
 * サーバーから届いた残り時間を、届いた時点から数える。端末の時計のずれに左右されない。
 * @param source 残り時間が入っていた、届いた内容。新しく届くたびに数え直す
 */
export function useRemaining(source: object | null, ms: number | null) {
  const [left, setLeft] = useState(ms ?? 0);
  useEffect(() => {
    if (ms === null) return;
    const end = performance.now() + ms;
    const timer = setInterval(() => {
      const rest = Math.max(0, end - performance.now());
      setLeft(rest);
      if (rest === 0) clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [source, ms]);
  return ms === null ? 0 : left;
}

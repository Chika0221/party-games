import { useEffect, useState } from "react";

/** 残り秒数。サーバーと端末の時計のずれを避け、内容が届いた時点から数える。 */
export function useSecondsLeft(view: { leftMs: number | null }) {
  const [left, setLeft] = useState(view.leftMs ?? 0);
  useEffect(() => {
    if (view.leftMs === null) return;
    const end = performance.now() + view.leftMs;
    const update = () => setLeft(Math.max(0, end - performance.now()));
    update();
    const timer = setInterval(update, 200);
    return () => clearInterval(timer);
  }, [view]);
  return Math.ceil(left / 1000);
}

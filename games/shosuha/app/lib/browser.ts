import { useEffect, useState, useSyncExternalStore } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";

export function useReducedMotion() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(REDUCED);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(REDUCED).matches,
  );
}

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

/** 場面が始まってから指定の時間がたったか。開き直したときは、途中から始まる。 */
export function useElapsed(elapsedMs: number, untilMs: number) {
  // 場面の途中で届き直しても演出を戻さないよう、最初の値だけを使う。
  const [passed, setPassed] = useState(elapsedMs);
  useEffect(() => {
    const start = performance.now() - elapsedMs;
    let frame = requestAnimationFrame(function step(now) {
      setPassed(now - start);
      if (now - start < untilMs) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return passed;
}

import { useEffect, useEffectEvent, useState } from "react";

/** 端末の中で測る時刻（ミリ秒）。時計合わせで飛ばず、読み込み直しても続きから数えられる。 */
export const now = () => performance.timeOrigin + performance.now();
/** 画面に触れた瞬間の時刻。処理の遅れを記録に入れない。 */
export const timeOf = (event: { timeStamp: number }) => performance.timeOrigin + event.timeStamp;

/** 残り時間。サーバーの時計とは比べず、view が届いた時点から数える。 */
export function useLeft(view: { leftMs: number | null }) {
  const [left, setLeft] = useState(view.leftMs ?? 0);
  useEffect(() => {
    if (view.leftMs === null) return;
    const end = performance.now() + view.leftMs;
    const timer = setInterval(() => setLeft(Math.max(0, end - performance.now())), 100);
    return () => clearInterval(timer);
  }, [view]);
  return left;
}

/** 決めた時刻に1回だけ呼ぶ。 */
export function useTimeUp(endAt: number, onTimeUp: () => void) {
  const run = useEffectEvent(onTimeUp);
  useEffect(() => {
    const timer = setTimeout(() => run(), Math.max(0, endAt - now()));
    return () => clearTimeout(timer);
  }, [endAt]);
}

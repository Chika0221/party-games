import { useEffect, useState } from "react";
import type { Clock } from "@/shared/types";

const TICK_MS = 200;

/** 残り時間を数える。端末の時計はずれているので、届いた時点からの経過だけを使う。 */
export function useClock(clock: Clock | null) {
  const [tick, setTick] = useState<{ clock: Clock | null; since: number }>({ clock: null, since: 0 });
  useEffect(() => {
    if (!clock) return;
    const start = performance.now();
    const timer = setInterval(() => setTick({ clock, since: performance.now() - start }), TICK_MS);
    return () => clearInterval(timer);
  }, [clock]);

  if (!clock) return null;
  const since = tick.clock === clock ? tick.since : 0;
  return { leftMs: Math.max(0, clock.leftMs - since), elapsedMs: clock.elapsedMs + since, totalMs: clock.totalMs };
}

/** 2:05 の形にする。 */
export function toTime(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

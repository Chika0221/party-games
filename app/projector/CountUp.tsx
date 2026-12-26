"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "@/app/lib/browser";
import { Maru } from "@/app/components/Marks";
import { play } from "./sound";

/** ドラムロール（約4.5秒）が弱まり始めるところで人数を確定させる。 */
const DURATION_MS = 4000;

/** 会場の人数ぶん並んだ丸が、YES の数だけ ○ に変わっていく。丸は特定の人を表さない。 */
export function CountUp({ yes, total }: { yes: number; total: number }) {
  const reduced = useReducedMotion();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (reduced) {
      play("rollEnd");
      return;
    }
    const stopRoll = play("roll");
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const next = Math.min(1, (now - start) / DURATION_MS);
      setProgress(next);
      if (next < 1) {
        frame = requestAnimationFrame(step);
      } else {
        stopRoll();
        play("rollEnd");
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      stopRoll();
    };
  }, [reduced]);

  // 終わりに近づくほどゆっくり数え、最後の1人は締めの音と同時に出す。
  const done = reduced || progress === 1;
  const shown = done ? yes : Math.floor(yes * (1 - (1 - progress) ** 1.4));
  return (
    <div className="count-up" data-done={done}>
      <p className="count-lead">YESは…</p>
      <p className="count-number" aria-hidden={!done}>
        {shown}
        <small>
          人
        </small>
      </p>
      <p className="count-total">
        回答した{total}人の中で
      </p>
      <div className="crowd" data-size={total > 40 ? "s" : total > 20 ? "m" : "l"} aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <span key={index} data-yes={index < shown}>
            <Maru />
          </span>
        ))}
      </div>
    </div>
  );
}

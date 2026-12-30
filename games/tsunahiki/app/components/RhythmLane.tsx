import { useRef } from "react";
import { REDUCED, useFrame } from "@/app/lib/clock";
import { BRACE_MS } from "@/shared/constants.mjs";
import type { Leg } from "@/shared/types";

/** 右から流れてくる太鼓が「いま」の枠に重なった瞬間が合図。1秒の長さは CSS の --second で決める。 */
export function RhythmLane({ leg, elapsed }: { leg: Leg; elapsed: () => number }) {
  const strip = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLSpanElement>(null);
  const at = (ms: number) => `calc(var(--second) * ${ms / 1000})`;

  useFrame(() => {
    const t = Math.max(-3000, elapsed());
    if (!REDUCED.matches) {
      if (strip.current) strip.current.style.transform = `translateX(${at(-t)})`;
      return;
    }
    // 動きを減らす設定では、流さずに秒で知らせる。
    const cues = [...leg.beats.map((ms) => [ms, "オーエス！"] as const), ...leg.braces.map((ms) => [ms, "ふんばれ！"] as const)];
    const [first] = cues.filter(([ms]) => ms > t).sort(([a], [b]) => a - b);
    const text = first ? `次は「${first[1]}」 ${Math.ceil((first[0] - t) / 1000)}秒後` : "ラストスパート！";
    if (next.current && next.current.textContent !== text) next.current.textContent = text;
  });

  return (
    <div className="lane" aria-hidden="true">
      <span ref={next} className="lane-next" />
      <div className="lane-strip" ref={strip}>
        {leg.beats.map((ms) => <span key={ms} className="lane-beat" style={{ left: at(ms) }}>エス！</span>)}
        {leg.braces.map((ms) => (
          <span key={ms} className="lane-brace" style={{ left: at(ms), width: at(BRACE_MS) }}>ふんばれ！長押し</span>
        ))}
        <span className="lane-end" style={{ left: at(leg.duration) }}>おわり</span>
      </div>
      <span className="lane-now" />
    </div>
  );
}

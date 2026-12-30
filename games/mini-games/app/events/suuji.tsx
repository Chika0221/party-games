import { useEffect, useRef, useState } from "react";
import { Bar } from "@/app/components/Bar";
import { now, timeOf, useTimeUp } from "@/app/lib/clock";
import type { EventScreen, PlayProps } from "./types";

type Progress = { startAt: number; reached: number; misses: number };

function Play({ problem, saved, save, finish, endAt }: PlayProps<"suuji">) {
  const [progress, setProgress] = useState<Progress>(() => (saved as Progress | null) ?? { startAt: now(), reached: 0, misses: 0 });
  /** まちがえた数字。罰の0.5秒の間だけ入る。 */
  const [wrong, setWrong] = useState<number | null>(null);
  const lockedUntil = useRef(0);
  const { startAt, reached, misses } = progress;
  const total = problem.numbers.length;

  const update = (next: Progress) => {
    setProgress(next);
    save(next);
  };
  useEffect(() => {
    // 押す前に読み込み直しても、始まりの時刻は変えない。
    save(progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (wrong === null) return;
    const timer = setTimeout(() => setWrong(null), problem.penaltyMs);
    return () => clearTimeout(timer);
  }, [wrong, misses, problem.penaltyMs]);
  useTimeUp(endAt, () => finish(reached > 0 ? { ms: endAt - startAt, reached, misses } : null));

  function press(number: number, at: number) {
    if (at < lockedUntil.current || number <= reached) return;
    if (number !== reached + 1) {
      lockedUntil.current = at + problem.penaltyMs;
      setWrong(number);
      update({ ...progress, misses: misses + 1 });
      return;
    }
    update({ ...progress, reached: number });
    if (number === total) finish({ ms: at - startAt, reached: number, misses });
  }

  return (
    <div className="play-body numbers" data-locked={wrong !== null}>
      <p className="play-next">{wrong === null ? <>つぎは <b>{Math.min(reached + 1, total)}</b></> : <b>ちがう！</b>}</p>
      <div className="number-grid">
        {problem.numbers.map((number) => (
          <button
            key={number}
            data-done={number <= reached}
            data-wrong={number === wrong}
            onPointerDown={(event) => press(number, timeOf(event))}
          >
            {number}
          </button>
        ))}
      </div>
    </div>
  );
}

const Picture = () => (
  <svg viewBox="0 0 240 160" className="picture">
    {["1", "4", "2", "5", "3", "6"].map((number, i) => {
      const [x, y] = [42 + (i % 3) * 54, 22 + Math.floor(i / 3) * 60];
      return (
        <g key={number} className="pic-step" style={{ animationDelay: `${(Number(number) - 1) * 0.35}s` }}>
          <rect x={x} y={y} width="48" height="52" rx="8" className="paper" />
          <text x={x + 24} y={y + 38} className="pic-text">{number}</text>
        </g>
      );
    })}
  </svg>
);

export const suuji: EventScreen<"suuji"> = {
  title: "数字タッチ",
  steps: ["1から16まで、順番に押す", "まちがえると0.5秒おやすみ", "早い人の勝ち"],
  tone: "#55c8ff",
  mark: "M3 3h18v18H3z",
  Picture,
  Play,
  Meter: ({ record }) => <Bar value={record.ms / 40_000} />,
  axis: { min: 4, max: 28, bins: 12, ticks: [[5, "4秒"], [16, "16秒"], [26.4, "26秒〜"]] },
};

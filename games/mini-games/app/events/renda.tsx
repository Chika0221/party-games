import { useEffect, useRef, useState } from "react";
import { Bar } from "@/app/components/Bar";
import { now, timeOf, useTimeUp } from "@/app/lib/clock";
import type { EventScreen, PlayProps } from "./types";

type Progress = { startAt: number; count: number };

function Play({ problem, saved, save, finish, endAt }: PlayProps<"renda">) {
  const [progress, setProgress] = useState(saved as Progress | null);
  const [left, setLeft] = useState(problem.durationMs);
  /** 今の1秒で数えた回数。上限を超えた分は数えない。 */
  const second = useRef({ index: 0, taps: 0 });
  const count = progress?.count ?? 0;
  const startAt = progress?.startAt ?? null;
  const stopAt = startAt === null ? endAt : Math.min(endAt, startAt + problem.durationMs);
  useTimeUp(stopAt, () => finish(count > 0 ? { count } : null));

  useEffect(() => {
    if (startAt === null) return;
    const timer = setInterval(() => setLeft(Math.max(0, startAt + problem.durationMs - now())), 100);
    return () => clearInterval(timer);
  }, [startAt, problem.durationMs]);

  function press(at: number) {
    if (at >= stopAt) return;
    const index = Math.floor((at - (startAt ?? at)) / 1000);
    if (second.current.index !== index) second.current = { index, taps: 0 };
    if (second.current.taps >= problem.perSecond) return;
    second.current.taps += 1;
    const next = { startAt: startAt ?? at, count: count + 1 };
    setProgress(next);
    save(next);
  }

  return (
    <div className="play-body">
      <p className="play-big">{count}<small>回</small></p>
      <button className="dome dome-huge" onPointerDown={(event) => press(timeOf(event))}>連打！</button>
      <p className="play-tip">{startAt === null ? "押すと10秒が始まる" : `あと${Math.ceil(left / 1000)}秒`}</p>
    </div>
  );
}

const Picture = () => (
  <svg viewBox="0 0 240 160" className="picture">
    <path d="M40 150c0-26 36-34 80-34s80 8 80 34z" className="ink" />
    <g className="pic-press pic-fast">
      <path d="M66 122c0-42 24-60 54-60s54 18 54 60c-20 8-88 8-108 0z" className="paper" />
    </g>
    <path d="M120 8v32M62 24l18 28M178 24l-18 28" className="line pic-blink pic-fast" />
  </svg>
);

export const renda: EventScreen<"renda"> = {
  title: "連打10秒",
  steps: ["ボタンをとにかくたくさん押す", "最初に押したときから10秒", "数えるのは1秒に12回まで"],
  tone: "#a4e83f",
  mark: "M7 2h10l6 10-6 10H7L1 12z",
  Picture,
  Play,
  Meter: ({ record }) => <Bar value={record.count / 120} />,
  axis: { min: 0, max: 120, bins: 12, ticks: [[5, "0回"], [60, "60回"], [115, "120回"]] },
};

import { useEffect, useState } from "react";
import { Bar } from "@/app/components/Bar";
import { now, timeOf, useTimeUp } from "@/app/lib/clock";
import type { EventScreen, PlayProps } from "./types";

/** 始めた直後の二度押しで、すぐ止まってしまうのを防ぐ。 */
const IGNORE_MS = 500;

function Play({ problem, saved, save, finish, endAt }: PlayProps<"pittari">) {
  const [startAt, setStartAt] = useState((saved as { startAt: number } | null)?.startAt ?? null);
  const [shown, setShown] = useState<string | null>(null);
  useTimeUp(endAt, () => finish(null));

  useEffect(() => {
    if (startAt === null) return;
    const timer = setInterval(() => {
      const ms = now() - startAt;
      setShown(ms < problem.visibleMs ? (ms / 1000).toFixed(1) : null);
      if (ms >= problem.visibleMs) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, [startAt, problem.visibleMs]);

  return (
    <div className="play-body">
      <p className="play-big" data-hidden={startAt !== null && shown === null}>
        {startAt === null ? "0.0" : (shown ?? "？？？")}
      </p>
      <button
        className="dome dome-huge"
        data-on={startAt !== null}
        onPointerDown={(event) => {
          const at = timeOf(event);
          if (startAt === null) {
            setStartAt(at);
            save({ startAt: at });
          } else if (at - startAt > IGNORE_MS) {
            finish({ ms: at - startAt });
          }
        }}
      >
        {startAt === null ? "スタート" : "ストップ"}
      </button>
      <p className="play-tip">{startAt === null ? "10秒ぴったりをねらおう" : "10秒と思ったら押す"}</p>
    </div>
  );
}

const Picture = () => (
  <svg viewBox="0 0 240 160" className="picture">
    <path d="M108 10h24v16h-24z" className="ink" />
    <path d="M168 34l12-12 10 10-12 12z" className="ink" />
    <circle cx="120" cy="90" r="62" className="paper" />
    <path d="M120 36v12M120 132v12M66 90h12M162 90h12" className="line" />
    <path d="M120 90V46" className="line pic-hand" />
    <circle cx="120" cy="90" r="7" className="ink" />
    <text x="36" y="96" className="pic-text pic-pop">？</text>
    <text x="206" y="120" className="pic-text pic-pop pic-late">？</text>
  </svg>
);

export const pittari: EventScreen<"pittari"> = {
  title: "10秒ぴったり",
  steps: ["スタートを押す", "10秒と思ったらストップ", "時計が見えるのは、最初の3秒だけ"],
  tone: "#ffd21a",
  mark: "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z",
  hideClock: true,
  Picture,
  Play,
  Meter: ({ record }) => <Bar from={0.5} value={0.5 + (record.ms - 10_000) / 6000} />,
  axis: { min: 5, max: 15, bins: 11, ticks: [[5.45, "5秒"], [10, "10秒"], [14.55, "15秒"]] },
};

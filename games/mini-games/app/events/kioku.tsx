import { useEffect, useState } from "react";
import { now, timeOf, useTimeUp } from "@/app/lib/clock";
import type { EventScreen, PlayProps } from "./types";

const SHAPES = [
  { name: "まる", path: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z" },
  { name: "さんかく", path: "M12 3l10 18H2z" },
  { name: "しかく", path: "M4 4h16v16H4z" },
  { name: "ばつ", path: "M4 8l4-4 4 4 4-4 4 4-4 4 4 4-4 4-4-4-4 4-4-4 4-4z" },
];
/** 押し終わってから、次を見せるまで。 */
const PAUSE_MS = 350;
/** cleared は、最後までできた長さ。ms は、そのときの時間。 */
type Progress = { startAt: number; cleared: number; ms: number; misses: number };

function Play({ problem, saved, save, finish, endAt }: PlayProps<"kioku">) {
  const { sequences, leadMs, stepMs } = problem;
  const [progress, setProgress] = useState<Progress>(() => (saved as Progress | null) ?? { startAt: now(), cleared: 0, ms: 0, misses: 0 });
  /** 見せる番か、押す番か、答え合わせの合間か。turn は見せるたびに増える。 */
  const [stage, setStage] = useState<"show" | "tap" | "good" | "miss">("show");
  const [turn, setTurn] = useState(0);
  const [lit, setLit] = useState<number | null>(null);
  const [tapped, setTapped] = useState(0);
  const { startAt, cleared, ms, misses } = progress;
  const sequence = sequences[cleared === 0 ? 0 : Math.min(cleared - sequences[0].length + 1, sequences.length - 1)];

  const result = (p: Progress) => (p.cleared > 0 ? { length: p.cleared, ms: p.ms, misses: p.misses } : null);
  const update = (next: Progress) => {
    setProgress(next);
    save(next);
  };
  useTimeUp(endAt, () => finish(result(progress)));

  useEffect(() => {
    save(progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (stage !== "show") return;
    const timers = sequence.flatMap((pad, i) => [
      setTimeout(() => setLit(pad), leadMs + i * stepMs),
      setTimeout(() => setLit(null), leadMs + (i + 0.7) * stepMs),
    ]);
    timers.push(setTimeout(() => setStage("tap"), leadMs + sequence.length * stepMs));
    return () => timers.forEach(clearTimeout);
  }, [stage, turn, sequence, leadMs, stepMs]);

  useEffect(() => {
    if (stage !== "good" && stage !== "miss") return;
    const timer = setTimeout(() => {
      setTapped(0);
      setTurn((n) => n + 1);
      setStage("show");
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [stage]);

  function press(pad: number, at: number) {
    if (stage !== "tap") return;
    if (pad !== sequence[tapped]) {
      update({ ...progress, misses: misses + 1 });
      setStage("miss");
      return;
    }
    setTapped(tapped + 1);
    if (tapped + 1 < sequence.length) return;
    const next = { ...progress, cleared: sequence.length, ms: at - startAt };
    update(next);
    if (sequence === sequences.at(-1)) finish(result(next));
    else setStage("good");
  }

  return (
    <div className="play-body memory" data-stage={stage}>
      <p className="play-next">
        <b>{{ show: "見て！", tap: "押して！", good: "正解！", miss: "もう一回！" }[stage]}</b>
        <span className="steps" role="img" aria-label={`${sequence.length}この中の${tapped}こ`}>
          {sequence.map((_, i) => <i key={i} data-on={i < tapped} />)}
        </span>
      </p>
      <div className="pads">
        {SHAPES.map(({ name, path }, pad) => (
          <button key={name} aria-label={name} data-lit={lit === pad} data-pad={pad} onPointerDown={(event) => press(pad, timeOf(event))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
          </button>
        ))}
      </div>
      <p className="play-tip">{ms > 0 ? `いま${cleared}こ` : "光った順に押す"}</p>
    </div>
  );
}

const Picture = () => (
  <svg viewBox="0 0 240 160" className="picture">
    {SHAPES.map(({ name, path }, i) => {
      const [x, y] = [46 + (i % 2) * 78, 10 + Math.floor(i / 2) * 72];
      return (
        <g key={name} className="pic-step" style={{ animationDelay: `${[0, 1.05, 0.7, 0.35][i]}s` }}>
          <rect x={x} y={y} width="70" height="64" rx="10" className="paper" />
          <path d={path} transform={`translate(${x + 11} ${y + 8}) scale(2)`} className="ink" />
        </g>
      );
    })}
  </svg>
);

export const kioku: EventScreen<"kioku"> = {
  title: "記憶カード",
  steps: ["光った順番を覚えて、同じ順に押す", "できると1つずつ長くなる", "30秒でどこまで行けるか"],
  tone: "#bfa8ff",
  mark: "M12 1l11 11-11 11L1 12z",
  Picture,
  Play,
  Meter: ({ record }) => <span className="beads" aria-hidden="true">{Array.from({ length: record.length }, (_, i) => <i key={i} />)}</span>,
  axis: { min: 1.5, max: 10.5, bins: 9, ticks: [2, 4, 6, 8, 10].map((n) => [n, n === 10 ? "10こ〜" : `${n}こ`]) },
};

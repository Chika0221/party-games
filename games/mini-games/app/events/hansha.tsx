import { useEffect, useRef, useState } from "react";
import { Bar } from "@/app/components/Bar";
import { now, timeOf, useTimeUp } from "@/app/lib/clock";
import type { EventScreen, PlayProps } from "./types";

const FALSE_START = -1;
const SHOW_MS = 900;
type Progress = { tries: number[]; running: boolean };

/** 途中で読み込み直した回は、フライングと同じ扱いにする。 */
function resume(saved: unknown) {
  const { tries, running } = (saved as Progress | null) ?? { tries: [], running: false };
  return running ? [...tries, FALSE_START] : tries;
}

function Play({ problem, saved, save, finish, endAt }: PlayProps<"hansha">) {
  const [tries, setTries] = useState(() => resume(saved));
  const [stage, setStage] = useState<"wait" | "go" | "shown">(tries.length > 0 ? "shown" : "wait");
  /** 合図が実際に画面へ出た時刻。 */
  const goAt = useRef<number | null>(null);
  const { delays, fastestMs, slowestMs } = problem;
  const count = tries.length;

  function record(ms: number) {
    goAt.current = null;
    const next = [...tries, ms];
    setTries(next);
    setStage("shown");
    save({ tries: next, running: false });
  }

  useTimeUp(endAt, () => finish(null));

  useEffect(() => {
    if (stage !== "wait") return;
    save({ tries, running: true });
    const timer = setTimeout(() => setStage("go"), delays[count]);
    return () => clearTimeout(timer);
    // save は毎回新しい関数になるが、待ち時間を数え直さない。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, count, delays]);

  useEffect(() => {
    if (stage !== "go") return;
    // 色が変わった画面が出るのは、次の描画のあと。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        goAt.current = now();
      });
    });
    const timer = setTimeout(() => record(slowestMs), slowestMs + 50);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  useEffect(() => {
    if (stage !== "shown") return;
    const timer = setTimeout(() => (count < delays.length ? setStage("wait") : finish({ tries })), SHOW_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, count]);

  const last = tries.at(-1);
  return (
    <button
      className="flash"
      data-stage={stage}
      onPointerDown={(event) => {
        if (stage === "wait") record(FALSE_START);
        if (stage !== "go") return;
        const ms = goAt.current === null ? 0 : timeOf(event) - goAt.current;
        record(ms < fastestMs ? FALSE_START : Math.min(ms, slowestMs));
      }}
    >
      <span className="flash-count">{Math.min(stage === "shown" ? count : count + 1, delays.length)}回目 / {delays.length}</span>
      <b>
        {stage === "wait" && "まだ…"}
        {stage === "go" && "押せ！"}
        {stage === "shown" && (last === FALSE_START ? "はやすぎ！" : `${(last! / 1000).toFixed(3)}秒`)}
      </b>
      <span>
        {stage === "wait" && "画面が白くなったら押す"}
        {stage === "shown" && last === FALSE_START && "この回は1秒あつかい"}
      </span>
    </button>
  );
}

const Picture = () => (
  <svg viewBox="0 0 240 160" className="picture">
    <rect x="70" y="12" width="100" height="110" rx="14" className="ink" />
    <path d="M124 26l-30 46h20l-6 36 32-48h-20z" className="glow pic-blink" />
    <path d="M56 140c10-22 34-26 64-26s54 4 64 26z" className="paper" />
    <g className="pic-press">
      <rect x="92" y="112" width="56" height="16" rx="8" className="ink" />
    </g>
    <path d="M52 40L32 30M50 68H28M188 40l20-10M190 68h22" className="line pic-blink" />
  </svg>
);

export const hansha: EventScreen<"hansha"> = {
  title: "反射神経",
  steps: ["画面が白くなったら、すぐ押す", "3回やって、まん中の記録で勝負", "早く押しすぎると、その回は1秒あつかい"],
  tone: "#ff9247",
  mark: "M14 1L4 14h7l-2 9L20 9h-7z",
  Picture,
  Play,
  Meter: ({ record }) => (
    <Bar value={([...record.tries].map((ms) => (ms < 0 ? 1000 : ms)).sort((a, b) => a - b)[1] ?? 0) / 1000} />
  ),
  axis: { min: 0.1, max: 0.6, bins: 10, ticks: [[0.2, "0.2秒"], [0.35, "0.35秒"], [0.56, "0.55秒〜"]] },
};

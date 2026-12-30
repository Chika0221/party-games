import { useState } from "react";
import { Slider } from "@/app/components/Slider";
import { useTimeUp } from "@/app/lib/clock";
import type { Hsl } from "@/shared/types";
import type { EventScreen, PlayProps } from "./types";

const css = ({ h, s, l }: Hsl) => `hsl(${h} ${s}% ${l}%)`;
const gradient = (colors: Hsl[]) => `linear-gradient(to right, ${colors.map(css).join(", ")})`;

function Play({ problem, saved, save, finish, endAt }: PlayProps<"iro">) {
  const [mine, setMine] = useState((saved as Hsl | null) ?? problem.start);
  const [moved, setMoved] = useState(saved !== null);
  useTimeUp(endAt, () => finish(moved ? mine : null));

  const change = (part: Partial<Hsl>) => {
    const next = { ...mine, ...part };
    setMine(next);
    setMoved(true);
    save(next);
  };
  return (
    <div className="play-body mixing">
      <div className="swatches">
        <p style={{ background: css(problem.target) }}><span>みほん</span></p>
        <p style={{ background: css(mine) }}><span>あなた</span></p>
      </div>
      {!problem.shade && (
        <>
          <Slider
            label="色"
            value={mine.h}
            max={360}
            track={gradient([0, 60, 120, 180, 240, 300, 360].map((h) => ({ h, s: 90, l: 55 })))}
            onChange={(h) => change({ h })}
          />
          <Slider
            label="あざやかさ"
            value={mine.s}
            max={100}
            track={gradient([{ ...mine, s: 0 }, { ...mine, s: 100 }])}
            onChange={(s) => change({ s })}
          />
        </>
      )}
      <Slider
        label="明るさ"
        value={mine.l}
        max={100}
        track={gradient([0, 50, 100].map((l) => ({ ...mine, l })))}
        onChange={(l) => change({ l })}
      />
      <button className="btn btn-main btn-big" disabled={!moved} onPointerDown={() => moved && finish(mine)}>これで決定</button>
    </div>
  );
}

const Picture = () => (
  <svg viewBox="0 0 240 160" className="picture">
    <rect x="22" y="14" width="96" height="70" className="paper" />
    <rect x="122" y="14" width="96" height="70" className="paper" />
    <path d="M70 26c-14 18-18 25-18 32a18 18 0 0 0 36 0c0-7-4-14-18-32z" className="ink" />
    <path d="M170 26c-14 18-18 25-18 32a18 18 0 0 0 36 0c0-7-4-14-18-32z" className="ink pic-tint" />
    <path d="M30 110h180M30 140h180" className="line" />
    <circle cx="80" cy="110" r="12" className="paper pic-slide" />
    <circle cx="150" cy="140" r="12" className="paper pic-slide pic-late" />
  </svg>
);

export const iro: EventScreen<"iro"> = {
  title: "色合わせ",
  steps: ["つまみを動かして、みほんの色に近づける", "できたら「これで決定」", "時間は20秒"],
  shade: {
    title: "濃さ合わせ",
    steps: ["つまみを動かして、みほんの濃さに近づける", "できたら「これで決定」", "時間は20秒"],
  },
  tone: "#ff9fcc",
  mark: "M12 1c-6 8-8 11-8 14a8 8 0 0 0 16 0c0-3-2-6-8-14z",
  Picture,
  Play,
  Meter: ({ record, answer }) => (
    <span className="pair" role="img" aria-label="左がみほん、右がこの人の色">
      {answer && <i style={{ background: css(answer) }} />}
      <i style={{ background: css(record) }} />
    </span>
  ),
  axis: { min: 40, max: 100, bins: 12, ticks: [[42.5, "〜40%"], [70, "70%"], [97.5, "100%"]] },
};

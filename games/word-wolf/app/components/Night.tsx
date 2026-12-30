/** 月夜の森の絵と、組や言葉の小さな部品。 */
import type { ReactNode } from "react";
import { GROUPS } from "@/shared/constants.mjs";
import type { Outcome, Word } from "@/shared/types";

export function Moon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`moon ${className}`} aria-hidden="true">
      <circle cx="50" cy="50" r="48" fill="var(--color-moon)" />
      <g fill="#eec23f">
        <circle cx="30" cy="34" r="9" />
        <circle cx="68" cy="26" r="5" />
        <circle cx="64" cy="66" r="12" />
        <circle cx="34" cy="70" r="5" />
        <circle cx="50" cy="48" r="3.5" />
      </g>
    </svg>
  );
}

/** 正面を向いたウルフ。体は背景に沈み、目だけが光る。 */
export function Wolf({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`wolf ${className}`} aria-hidden="true">
      <path
        className="wolf-body"
        d="M17 5 L37 27 Q50 22 63 27 L83 5 Q90 28 84 45 L95 60 L83 62 L86 76 L70 75 L57 94 Q50 99 43 94 L30 75 L14 76 L17 62 L5 60 L16 45 Q10 28 17 5Z"
      />
      <path className="wolf-ear" d="M22 17 L33 30 L22 38Z M78 17 L67 30 L78 38Z" />
      <path className="wolf-eye" d="M25 47 Q35 44 43 55 Q31 58 25 47Z M75 47 Q65 44 57 55 Q69 58 75 47Z" />
      <path className="wolf-nose" d="M43 77 Q50 73 57 77 L50 85Z" />
    </svg>
  );
}

/** もみの木を並べる。[中心, 高さ] */
const TREES = [
  [8, 62], [30, 88], [52, 50], [74, 76], [98, 104], [122, 58], [146, 82], [168, 48], [192, 70],
  [216, 96], [240, 54], [262, 80], [286, 60], [308, 100], [332, 72], [354, 46], [376, 86], [400, 66],
].map(([x, h]) => {
  const top = 120 - h;
  return `M${x} ${top}l7 ${h * 0.34}h-3l6 ${h * 0.28}h-3l8 ${h * 0.38}h-30l8 ${-h * 0.38}h-3l6 ${-h * 0.28}h-3z`;
}).join("");

/** 画面の下に置く森。 */
export function Forest() {
  return (
    <svg className="forest" viewBox="0 0 412 120" preserveAspectRatio="none" aria-hidden="true">
      <path d={TREES} />
    </svg>
  );
}

export function GroupBadge({ index }: { index: number }) {
  const { letter, mark } = GROUPS[index];
  return <span className="badge"><b>{letter}</b><i aria-hidden="true">{mark}</i></span>;
}

/** 長い名前は、字を小さくして幅に収める。 */
export function Fit({ text, max }: { text: string; max: number }) {
  const length = [...text].reduce((sum, c) => sum + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0);
  return <span className="fit" style={{ fontSize: `${Math.min(1, max / length)}em` }}>{text}</span>;
}

export function WordText({ word, max = 14 }: { word: Word; max?: number }) {
  return (
    <span className="word-text">
      {word.yomi && <small>{word.yomi}</small>}
      <Fit text={word.text} max={max} />
    </span>
  );
}

export const OUTCOMES: Record<Outcome, { icon: string; title: string; note: string }> = {
  caught: { icon: "🔦", title: "見つかった！", note: "市民の勝ち" },
  reversed: { icon: "🌕", title: "逆転！", note: "ウルフの勝ち" },
  escaped: { icon: "🐾", title: "逃げ切り！", note: "ウルフの勝ち" },
  draw: { icon: "🤝", title: "引き分け", note: "人数が足りなくなりました" },
};

export function OutcomeLabel({ outcome }: { outcome: Outcome }) {
  const { icon, title, note } = OUTCOMES[outcome];
  return (
    <p className={`outcome outcome-${outcome}`}>
      <b><i aria-hidden="true">{icon}</i>{title}</b>
      <span>{note}</span>
    </p>
  );
}

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="notice">
      <Moon />
      <h1>{title}</h1>
      {children}
    </section>
  );
}

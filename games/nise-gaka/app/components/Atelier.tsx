/** アトリエの絵と、組・言葉・結果の小さな部品。 */
import type { ReactNode } from "react";
import { GROUPS, PAINTS } from "@/shared/constants.mjs";
import type { Outcome, Word } from "@/shared/types";

/** つけひげのニセ画家。 */
export function Forger({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`forger ${className}`} aria-hidden="true">
      <path d="M14 100 Q16 78 50 76 Q84 78 86 100Z" fill="var(--color-ink)" />
      <path d="M50 82 L36 76 V91Z M50 82 L64 76 V91Z" fill="var(--color-opera)" />
      <ellipse cx="50" cy="54" rx="26" ry="27" fill="#ffe0c4" />
      <path d="M14 34 Q16 13 48 12 Q88 10 88 29 Q88 38 74 38 Q48 31 24 41 Q14 42 14 34Z" fill="var(--color-opera)" />
      <path d="M50 13 Q50 6 57 5" fill="none" stroke="var(--color-opera)" strokeWidth="4" strokeLinecap="round" />
      <g fill="#fff" stroke="var(--color-ink)" strokeWidth="3">
        <circle cx="38" cy="52" r="9" /><circle cx="62" cy="52" r="9" /><path d="M47 51 Q50 48 53 51" fill="none" />
      </g>
      <circle cx="40" cy="53" r="3.4" fill="var(--color-ink)" /><circle cx="64" cy="53" r="3.4" fill="var(--color-ink)" />
      <path d="M50 66 Q43 60 36 66 Q30 71 24 64 Q25 76 37 75 Q46 74 50 69 Q54 74 63 75 Q75 76 76 64 Q70 71 64 66 Q57 60 50 66Z" fill="var(--color-ink)" />
    </svg>
  );
}

const DABS = [[33, 27, 0], [55, 20, 3], [76, 31, 1], [82, 52, 2], [25, 50, 4], [34, 72, 6]] as const;

export function Palette({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`palette ${className}`} aria-hidden="true">
      <path fillRule="evenodd" d="M50 7 C78 7 96 25 96 48 C96 64 84 66 74 66 C64 66 62 73 66 80 C70 89 62 94 50 94 C24 94 5 74 5 50 C5 26 24 7 50 7Z M52 76a6 6 0 1 0 .1 0Z" fill="#e2b27c" stroke="#a9743d" strokeWidth="2.5" />
      {DABS.map(([x, y, color]) => <circle key={color} cx={x} cy={y} r="8" fill={PAINTS[color]} />)}
    </svg>
  );
}

export const paintOf = (no: number) => PAINTS[(no - 1) % PAINTS.length];

/** 筆の番号。色だけでなく、数字でも分かるようにする。 */
export function Dab({ no }: { no: number }) {
  return <span className="dab" style={{ background: paintOf(no) }}>{no}</span>;
}

export function GroupBadge({ index }: { index: number }) {
  const { letter, mark } = GROUPS[index];
  return <span className="badge"><b>{letter}組</b><i aria-hidden="true">{mark}</i></span>;
}

const widthOf = (text: string) => [...text].reduce((sum, c) => sum + (c.charCodeAt(0) < 256 ? 0.62 : 1), 0);

/** 長い言葉は、字を小さくして幅に収める。 */
export function Fit({ text, max }: { text: string; max: number }) {
  const length = widthOf(text);
  return <span className="fit" style={{ fontSize: `${Math.min(1, max / length)}em` }}>{text}</span>;
}

/** 大画面の名前。小さくなりすぎて読めないときは、後ろを省く。 */
export function Name({ text, max }: { text: string; max: number }) {
  const room = max / 0.6;
  if (widthOf(text) <= room) return <Fit text={text} max={max} />;
  let short = text;
  while (widthOf(short) + 1 > room) short = [...short].slice(0, -1).join("");
  return <Fit text={`${short}…`} max={max} />;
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
  caught: { icon: "🔍", title: "見やぶった！", note: "本物の画家の勝ち" },
  reversed: { icon: "🔄", title: "逆転！", note: "お題を当てたニセ画家の勝ち" },
  escaped: { icon: "💨", title: "逃げ切り！", note: "ニセ画家の勝ち" },
  draw: { icon: "🤝", title: "引き分け", note: "人数が足りなくなりました" },
};

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="notice">
      <Palette />
      <h1>{title}</h1>
      {children}
    </section>
  );
}

import type { Side } from "@/shared/types";

export const SIDES = ["a", "b"] as const;
export const LETTER = { a: "A", b: "B" };

/** 赤と青を見分けにくい人のために、いつも添える形。Aは○、Bは△。 */
export function Mark({ side }: { side: Side }) {
  return (
    <svg viewBox="0 0 40 40" className="mark" role="img" aria-label={side === "a" ? "まる" : "さんかく"}>
      {side === "a" ? <circle cx="20" cy="20" r="14" /> : <path d="M20 5 36 34H4Z" />}
    </svg>
  );
}

export function Letter({ side }: { side: Side }) {
  return <span className="letter"><Mark side={side} />{LETTER[side]}</span>;
}

export function Logo() {
  return (
    <span className="logo">
      <span>少数派</span>
      <span>サバイバル</span>
    </span>
  );
}

import { useState, type CSSProperties } from 'react'

const COLORS = ['var(--like)', 'var(--primary)', 'var(--card)', 'var(--human)', 'var(--party)']
const PIECES = 70
/** これを過ぎたら、もう何も見えない */
export const CONFETTI_MS = 4_500

/** 紙吹雪。elapsedMs は降り始めてからの時間で、途中で開いた画面では途中から降る */
export function Confetti({ elapsedMs }: { elapsedMs: number }) {
  const [pieces] = useState(() =>
    Array.from({ length: PIECES }, (_, i): CSSProperties => {
      const random = () => Math.random()
      return {
        left: `${random() * 100}%`,
        backgroundColor: COLORS[i % COLORS.length],
        animationDuration: `${2_400 + random() * 1_400}ms`,
        animationDelay: `${random() * 700 - elapsedMs}ms`,
        '--drift': random() * 16 - 8,
        '--spin': `${(random() * 3 - 1.5).toFixed(2)}turn`,
      } as CSSProperties
    }),
  )
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden">
      {pieces.map((style, i) => (
        <span key={i} className="confetti" style={style} />
      ))}
    </div>
  )
}

import { Heart } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../../lib/show.ts'
import { units } from './fitText.ts'

/** 同時に流すハートの数。50人が連打しても、これより増えない */
const MAX_HEARTS = 24
/** 合計が1回届くごとに増やすハートの数の上限 */
const HEARTS_PER_UPDATE = 5
const RISE_MS = 1_700

/**
 * 「いいね」の合計と、流れるハート。回答ごとに key を変えて使う。
 * ハートの要素は使い回し、transform と opacity だけを動かす。
 */
export function LikeStream({ likes }: { likes: number }) {
  const heartsRef = useRef<HTMLDivElement>(null)
  const counterRef = useRef<HTMLParagraphElement>(null)
  const previousRef = useRef(likes)
  const nextRef = useRef(0)
  const freeAtRef = useRef<number[]>(Array(MAX_HEARTS).fill(0))

  useEffect(() => {
    const added = likes - previousRef.current
    previousRef.current = likes
    if (added <= 0 || prefersReducedMotion()) return
    counterRef.current?.animate([{ transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' })

    const now = performance.now()
    for (let n = 0; n < Math.min(added, HEARTS_PER_UPDATE); n++) {
      const index = nextRef.current
      const heart = heartsRef.current?.children[index]
      if (!heart || freeAtRef.current[index]! > now) break
      const delay = Math.random() * 450
      freeAtRef.current[index] = now + delay + RISE_MS
      nextRef.current = (index + 1) % MAX_HEARTS
      const x = Math.random() * 150 - 90
      const scale = 0.7 + Math.random() * 0.7
      const move = (dx: number, y: number, s: number) => `translate3d(${x + dx}%, ${y}%, 0) scale(${s})`
      const sway = Math.random() * 40 - 20
      heart.animate(
        [
          { transform: move(0, 0, scale * 0.4), opacity: 0 },
          { transform: move(sway, -90, scale), opacity: 0.95, offset: 0.15 },
          { transform: move(-sway, -400, scale), opacity: 0.8, offset: 0.65 },
          { transform: move(sway, -620, scale * 0.9), opacity: 0 },
        ],
        { duration: RISE_MS, delay, easing: 'linear' },
      )
    }
  }, [likes])

  return (
    <div className="relative text-like" style={{ fontSize: units(6), lineHeight: 1 }}>
      <div ref={heartsRef} aria-hidden className="pointer-events-none absolute right-0 bottom-full size-[0.75em]">
        {Array.from({ length: MAX_HEARTS }, (_, i) => (
          <Heart key={i} className="absolute inset-0 size-full fill-current opacity-0" />
        ))}
      </div>
      <p ref={counterRef} className="flex origin-right items-center gap-[calc(var(--u)*1)]">
        <Heart aria-hidden className="size-[0.9em] fill-current" />
        <b className="tabular-nums" aria-label={`いいね ${likes}`}>
          {likes}
        </b>
      </p>
    </div>
  )
}

// 演出の時間割に合わせて画面を描き直す。

import { useEffect, useState } from 'react'
import type { ShowClock } from './connection.ts'

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** 演出が始まってからの時間。途中でとばされたら、終わりの時刻 endMs まで一気に進める */
function elapsedOf({ startedAt, doneAt }: ShowClock, endMs: number): number {
  const now = performance.now()
  if (doneAt !== null && doneAt - startedAt < endMs) return endMs + now - doneAt
  return now - startedAt
}

/** 経過時間を返し、marks（小さい順）の時刻が来るたびに描き直す。毎フレームは描き直さない */
export function useShowTime(show: ShowClock, marks: readonly number[], endMs: number): number {
  const [, redraw] = useState(0)
  const elapsed = elapsedOf(show, endMs)
  const next = marks.find((mark) => mark > elapsed)
  useEffect(() => {
    if (next === undefined) return
    const timer = setTimeout(() => redraw((n) => n + 1), Math.max(1, next - elapsed))
    return () => clearTimeout(timer)
  })
  return elapsed
}

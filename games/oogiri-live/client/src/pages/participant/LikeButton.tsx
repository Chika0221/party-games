import { Heart } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../lib/show.ts'
import { LIKE_SEND_INTERVAL_MS, MAX_LIKES } from '../../../../shared/rules.ts'
import type { SendRequest } from '../../lib/connection.ts'

/** 回答ごとに key を変えて使う */
export function LikeButton(props: {
  answerId: string
  /** サーバーが受け取っている、自分の数 */
  received: number
  online: boolean
  closing: boolean
  send: SendRequest
}) {
  const { answerId, received, online, closing, send } = props
  const [tapped, setTapped] = useState(received)
  // 再読み込みや再接続のあとは、サーバーの数と手元の数の大きいほうが正しい
  const count = Math.max(tapped, received)
  const left = MAX_LIKES - count

  const countRef = useRef(count)
  countRef.current = count
  const sentRef = useRef(received)
  sentRef.current = Math.max(sentRef.current, received)
  const heartRef = useRef<HTMLSpanElement>(null)
  const popRef = useRef<HTMLSpanElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const lastSentAtRef = useRef(-Infinity)

  const flush = useCallback(async () => {
    clearTimeout(timerRef.current)
    timerRef.current = undefined
    const value = countRef.current
    if (value <= sentRef.current) return
    const before = sentRef.current
    sentRef.current = value
    lastSentAtRef.current = performance.now()
    const result = await send('like:set', { answerId, count: value })
    // 届かなかった分は、つながり直したときに送り直す
    if (!result.ok && result.error === 'unreachable' && sentRef.current === value) sentRef.current = before
  }, [answerId, send])

  // つながったときと締め切り直前に加え、次の回答へ移って部品が消えるときにも、残りを送る
  useEffect(() => {
    if (online) void flush()
  }, [online, closing, flush])
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      void flush()
    }
  }, [flush])

  /** 押した手応え。対応している端末では短く震える */
  function react() {
    if (prefersReducedMotion()) return
    navigator.vibrate?.(15)
    heartRef.current?.animate([{ transform: 'scale(1.45)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' })
    const x = Math.random() * 120 - 60
    popRef.current?.animate(
      [
        { transform: `translate(${x / 2}px, 0) scale(0.7)`, opacity: 1 },
        { transform: `translate(${x}px, -88px) scale(1.2)`, opacity: 0 },
      ],
      { duration: 550, easing: 'ease-out' },
    )
  }

  function tap() {
    if (countRef.current >= MAX_LIKES) return
    countRef.current += 1
    setTapped(countRef.current)
    react()
    const wait = lastSentAtRef.current + LIKE_SEND_INTERVAL_MS - performance.now()
    if (wait <= 0) void flush()
    else timerRef.current ??= setTimeout(flush, wait)
  }

  return (
    <button
      type="button"
      onClick={tap}
      disabled={left <= 0 || closing}
      className="relative flex min-h-28 w-full touch-manipulation flex-col items-center justify-center gap-1 rounded-2xl bg-like text-white transition-transform select-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.97] disabled:bg-secondary disabled:text-secondary-foreground motion-reduce:transition-none"
    >
      <span className="flex items-center gap-2 text-3xl font-bold">
        <span ref={heartRef}>
          <Heart aria-hidden className="size-9 fill-current" />
        </span>
        いいね
      </span>
      <span
        ref={popRef}
        aria-hidden
        className="pointer-events-none absolute top-0 left-1/2 -ml-6 flex w-12 items-center justify-center text-like opacity-0"
      >
        <Heart className="size-9 fill-current" />
      </span>
      <span className="text-lg tabular-nums">
        {closing ? '締め切りました' : left > 0 ? `あと${left}回押せます` : `${MAX_LIKES}回押しました`}
      </span>
    </button>
  )
}

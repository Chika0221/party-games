import { Heart } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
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

  function tap() {
    if (countRef.current >= MAX_LIKES) return
    countRef.current += 1
    setTapped(countRef.current)
    const wait = lastSentAtRef.current + LIKE_SEND_INTERVAL_MS - performance.now()
    if (wait <= 0) void flush()
    else timerRef.current ??= setTimeout(flush, wait)
  }

  return (
    <button
      type="button"
      onClick={tap}
      disabled={left <= 0 || closing}
      className="flex min-h-28 w-full touch-manipulation flex-col items-center justify-center gap-1 rounded-2xl bg-like text-white transition-transform select-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.97] disabled:bg-secondary disabled:text-secondary-foreground motion-reduce:transition-none"
    >
      <span className="flex items-center gap-2 text-3xl font-bold">
        <Heart aria-hidden className="size-9 fill-current" />
        いいね
      </span>
      <span className="text-lg tabular-nums">
        {closing ? '締め切りました' : left > 0 ? `あと${left}回押せます` : `${MAX_LIKES}回押しました`}
      </span>
    </button>
  )
}

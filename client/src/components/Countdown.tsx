import { useEffect, useState } from 'react'

/** 残り秒数。deadline は performance.now() での時刻なので、端末の時計がずれていても影響しない */
export function useSecondsLeft(deadline: number | null): number | null {
  const read = () => (deadline === null ? null : Math.max(0, Math.ceil((deadline - performance.now()) / 1000)))
  const [, setTick] = useState(0)
  useEffect(() => {
    if (deadline === null) return
    const timer = setInterval(() => setTick((n) => n + 1), 200)
    return () => clearInterval(timer)
  }, [deadline])
  return read()
}

/** urgent を付けると、残り10秒から赤くする */
export function Countdown({ deadline, urgent = false }: { deadline: number | null; urgent?: boolean }) {
  const seconds = useSecondsLeft(deadline)
  if (seconds === null) return null
  return (
    <span role="timer" className={`tabular-nums ${urgent && seconds <= 10 ? 'text-destructive' : ''}`}>
      {seconds}
    </span>
  )
}

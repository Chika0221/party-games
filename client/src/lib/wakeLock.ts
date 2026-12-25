// 遊んでいる間、端末の画面が自動で消えないようにする。

import { useEffect } from 'react'

type LockDocument = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>

/** 画面を消さないようにし、やめるための関数を返す。使えない環境や、断られたときは何もしない */
export function keepAwake(doc: LockDocument, wakeLock: WakeLock | undefined): () => void {
  // http で開いたときや、対応していないブラウザでは undefined になる
  if (!wakeLock) return () => {}
  let stopped = false
  let held: WakeLockSentinel | null = null
  const release = (lock: WakeLockSentinel) => void lock.release().catch(() => {})

  const acquire = async () => {
    if (doc.visibilityState !== 'visible' || (held && !held.released)) return
    try {
      const lock = await wakeLock.request('screen')
      // 待っている間にやめたか、別の要求が先に通っていたら、残さない
      if (stopped || (held && !held.released)) release(lock)
      else held = lock
    } catch {
      // 省電力などで断られた。次に画面が表示されたときに、もう一度試す
    }
  }

  // タブが隠れるとブラウザが解除するので、戻ったときに取り直す
  doc.addEventListener('visibilitychange', acquire)
  void acquire()
  return () => {
    stopped = true
    doc.removeEventListener('visibilitychange', acquire)
    if (held) release(held)
  }
}

export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (active) return keepAwake(document, navigator.wakeLock)
  }, [active])
}

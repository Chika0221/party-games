import { useState } from 'react'
import { errorMessage, type RequestError } from './connection.ts'

/** 返事が来るまで二重に送らないようにし、失敗したら文章を返す */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<{ ok: true } | { ok: false; error: RequestError }>): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    setError('')
    const result = await action()
    setBusy(false)
    // stale は二重クリックなどで、進行はもう変わっている。画面が追いつくので知らせない
    if (!result.ok && result.error !== 'stale') setError(errorMessage(result.error))
    return result.ok
  }
  return { busy, error, run }
}

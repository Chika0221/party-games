import { useEffect, useRef, useState } from 'react'
import { ErrorText } from '../../components/layout.tsx'
import { Button } from '../../components/ui/button.tsx'
import { Label } from '../../components/ui/label.tsx'
import { errorMessage } from '../../lib/connection.ts'
import type { HostProps } from '../HostPage.tsx'

/** つまみを動かしている間、まとめて送る間隔 */
const SEND_DELAY_MS = 150

/** 大画面の効果音の消音と音量 */
export function SoundControl({ host, online, send }: Pick<HostProps, 'host' | 'online' | 'send'>) {
  const { muted, volume, screens, audible } = host.sound
  /** 動かした値。サーバーから同じ値が届くまで、つまみが戻らないように使う */
  const [draft, setDraft] = useState<number | null>(null)
  /** 最後に送った値。まだ届いていない変更があるうちは、つまみを放さない */
  const sent = useRef<number | null>(null)
  const [error, setError] = useState('')
  const shown = draft ?? volume

  const change = async (settings: { muted: boolean } | { volume: number }) => {
    const result = await send('host:set-sound', settings)
    setError(result.ok ? '' : errorMessage(result.error))
    if (!result.ok) {
      sent.current = null
      setDraft(null)
    }
  }
  useEffect(() => {
    if (draft === null) return
    if (draft === volume && (sent.current ?? volume) === draft) {
      sent.current = null
      return setDraft(null)
    }
    if (sent.current === draft) return
    const timer = setTimeout(() => {
      sent.current = draft
      void change({ volume: draft })
    }, SEND_DELAY_MS)
    return () => clearTimeout(timer)
  }, [draft, volume])

  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="text-lg font-bold">大画面の音</h2>
      <div className="flex flex-col gap-3 rounded-xl border bg-card px-3 py-3">
        <p role="status" className={audible > 0 ? 'text-sm text-muted-foreground' : 'text-sm font-bold'}>
          {audible > 0
            ? `${audible}台の大画面で音を出せます${muted ? '（消音中）' : ''}。`
            : screens > 0
              ? 'まだ音は出ません。大画面を1回押してください。「音を出す」が出ていれば、それを押してください。'
              : '大画面が開かれていません。'}
        </p>
        <div className="flex items-end gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Label htmlFor="sound-volume">音量 {shown}</Label>
            <input
              id="sound-volume"
              type="range"
              min={0}
              max={100}
              step={5}
              value={shown}
              disabled={!online}
              onChange={(event) => setDraft(Number(event.target.value))}
              className="h-10 w-full accent-primary"
            />
          </div>
          <Button variant="outline" size="sm" aria-pressed={muted} disabled={!online} onClick={() => void change({ muted: !muted })}>
            {muted ? '消音をやめる' : '消音する'}
          </Button>
        </div>
        {error && <ErrorText>{error}</ErrorText>}
      </div>
    </section>
  )
}

// 質問から発表までの大画面。AIチャットの画面に見立てる。

import { Heart } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import type { RoomState } from '../../../../shared/protocol.ts'
import { AiMark, DISCLAIMER } from '../../components/chat.tsx'
import { Countdown } from '../../components/Countdown.tsx'
import { fitText, units } from './fitText.ts'
import { joinUrl } from './Lobby.tsx'

const THINKING_MS = 900
const CHAR_MS = 60

export function ChatStage({ room, likes, deadline }: { room: RoomState; likes: number; deadline: number | null }) {
  const { phase, round, slots, presenting } = room
  if (!round) return null
  const waiting = phase === 'question' || phase === 'answering' || phase === 'checking'
  const questionSize = fitText(
    round.question,
    waiting ? { width: 66, height: 15, lineHeight: 1.4, max: 4.4, min: 2.4 } : { width: 72, height: 8, lineHeight: 1.4, max: 3, min: 1.9 },
  )

  return (
    <main className="screen flex h-dvh flex-col overflow-hidden px-[calc(var(--u)*4)] py-[calc(var(--u)*2)]">
      <header className="flex items-center justify-between" style={{ fontSize: units(1.8) }}>
        <span className="font-bold">第{round.number}ラウンド</span>
        {presenting && (
          <span>
            回答 <b>{presenting.position}</b> / {presenting.count}
          </span>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col justify-center gap-[calc(var(--u)*2.4)]">
        <p
          className="max-w-[calc(var(--u)*78)] self-end rounded-[calc(var(--u)*2)] bg-secondary px-[calc(var(--u)*2.4)] py-[calc(var(--u)*1.4)] font-bold wrap-anywhere"
          style={{ fontSize: units(questionSize), lineHeight: 1.4 }}
        >
          {round.question}
        </p>
        <div className="flex min-h-[calc(var(--u)*14)] items-start gap-[calc(var(--u)*1.6)]">
          <span className={phase === 'question' ? 'invisible' : ''} style={{ fontSize: units(1.8) }}>
            <AiMark />
          </span>
          <div className="min-w-0 flex-1">
            {phase === 'question' && (
              <p style={{ fontSize: units(2.4) }} className="text-muted-foreground">
                あと <Countdown deadline={deadline} /> 秒で回答が始まります。AIになりきる準備をしてください。
              </p>
            )}
            {phase === 'answering' && <Thinking text="考え中…" />}
            {phase === 'checking' && <Thinking text="回答を確認しています…" />}
            {phase === 'result' && (
              <p role="alert" className="font-bold text-destructive" style={{ fontSize: units(4.4) }}>
                エラーが発生しました
              </p>
            )}
            {presenting && <TypedAnswer key={presenting.answerId} text={presenting.text} />}
          </div>
        </div>
      </div>

      <footer className="flex min-h-[calc(var(--u)*7)] items-end justify-between gap-[calc(var(--u)*3)]">
        {phase === 'answering' && slots ? (
          <>
            <div className="flex items-end gap-[calc(var(--u)*5)]" style={{ fontSize: units(2.4) }}>
              <p>
                残り{' '}
                <b style={{ fontSize: units(8), lineHeight: 1 }}>
                  <Countdown deadline={deadline} urgent />
                </b>{' '}
                秒
              </p>
              <p>
                AIの枠 あと{' '}
                <b className="tabular-nums" style={{ fontSize: units(8), lineHeight: 1 }}>
                  {slots.left}
                </b>{' '}
                人
              </p>
            </div>
            <div className="flex items-end gap-[calc(var(--u)*1.2)]" style={{ fontSize: units(1.5) }}>
              <p className="text-right">
                途中参加もできます
                <br />
                <b className="font-mono text-[1.6em] tracking-wider">{room.code}</b>
              </p>
              <QRCodeSVG value={joinUrl(room.code)} title="参加ページの QR コード" marginSize={2} className="size-[calc(var(--u)*12)]" />
            </div>
          </>
        ) : (
          <>
            <p className="text-muted-foreground" style={{ fontSize: units(1.4) }}>
              {DISCLAIMER}
            </p>
            {presenting && (
              <p className="flex items-center gap-[calc(var(--u)*1)] text-like" style={{ fontSize: units(6), lineHeight: 1 }}>
                <Heart aria-hidden className="size-[0.9em] fill-current" />
                <b className="tabular-nums" aria-label={`いいね ${likes}`}>
                  {likes}
                </b>
              </p>
            )}
          </>
        )}
      </footer>
    </main>
  )
}

function Thinking({ text }: { text: string }) {
  return (
    <p role="status" className="animate-pulse text-muted-foreground motion-reduce:animate-none" style={{ fontSize: units(3.4) }}>
      {text}
    </p>
  )
}

/** 回答を1文字ずつ出す。残りの文字も透明で置いておき、行の折り返しが途中で変わらないようにする */
function TypedAnswer({ text }: { text: string }) {
  const chars = [...text]
  const [shown, setShown] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? chars.length : 0))
  const size = fitText(text, { width: 84, height: 24, lineHeight: 1.4, max: 6, min: 2.2 })

  useEffect(() => {
    if (shown >= chars.length) return
    const timer = setTimeout(() => setShown(shown + 1), shown === 0 ? THINKING_MS : CHAR_MS)
    return () => clearTimeout(timer)
  }, [shown, chars.length])

  return (
    <div className="grid *:[grid-area:1/1]">
      {shown === 0 && <Thinking text="考え中…" />}
      <p className="font-bold whitespace-pre-wrap wrap-anywhere" style={{ fontSize: units(size), lineHeight: 1.4 }}>
        {chars.slice(0, shown).join('')}
        <span aria-hidden className="invisible">
          {chars.slice(shown).join('')}
        </span>
      </p>
    </div>
  )
}

// 質問から発表までの大画面。AIチャットの画面に見立てる。

import { QRCodeSVG } from 'qrcode.react'
import { useMemo } from 'react'
import type { RoomState } from '../../../../shared/protocol.ts'
import { questionTimeline, REVEAL_PACE } from '../../../../shared/timeline.ts'
import { AiMark, DISCLAIMER } from '../../components/chat.tsx'
import { Countdown } from '../../components/Countdown.tsx'
import { PhrasedText } from '../../components/PhrasedText.tsx'
import type { ShowClock } from '../../lib/connection.ts'
import { joinUrl } from '../../lib/joinUrl.ts'
import { useShowTime } from '../../lib/show.ts'
import { fitText, units } from './fitText.ts'
import { LikeStream } from './LikeStream.tsx'
import { QuestionComposer } from './QuestionComposer.tsx'
import { JoinCode } from './stage.tsx'
import { Thinking } from './Thinking.tsx'
import { TypedAnswer } from './TypedAnswer.tsx'

/** 打ち終わってから、送信ボタンが押されるまで */
const SEND_PRESS_MS = 250

interface ChatStageProps {
  room: RoomState
  likes: number
  deadline: number | null
  show: ShowClock
}

export function ChatStage({ room, likes, deadline, show }: ChatStageProps) {
  const { phase, round, slots, presenting } = room
  const typing = useMemo(() => questionTimeline(round?.question ?? ''), [round?.question])
  // 質問を打ち込む演出と、回答がなかったときの間に使う。発表中の時間割は TypedAnswer が受け持つ
  const pressAt = (typing.at.at(-1) ?? 0) + SEND_PRESS_MS
  const [marks, endMs] =
    phase === 'question' ? [[...typing.at, pressAt, typing.sentAt], typing.endMs] : [[REVEAL_PACE.emptyMs], REVEAL_PACE.emptyMs]
  const elapsed = useShowTime(show, marks, endMs)
  if (!round) return null
  const composing = phase === 'question' && elapsed < typing.sentAt
  const waiting = phase === 'question' || phase === 'answering' || phase === 'checking'
  const questionSize = fitText(
    round.question,
    waiting ? { width: 66, height: 15, lineHeight: 1.4, max: 4.4, min: 2.4 } : { width: 72, height: 8, lineHeight: 1.4, max: 3, min: 1.9 },
  )

  return (
    <main className="screen flex h-dvh flex-col overflow-hidden px-[calc(var(--u)*4)] py-[calc(var(--u)*2)]">
      <header className="flex items-center justify-between" style={{ fontSize: units(1.8) }}>
        <span className="font-bold">第{round.number}ラウンド</span>
        <span className="flex items-baseline gap-[2em]">
          {presenting && (
            <span>
              回答 <b>{presenting.position}</b> / {presenting.count}
            </span>
          )}
          {/* 回答中は、下に QR コードと並べて出す */}
          {phase !== 'answering' && <JoinCode code={room.code} />}
        </span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col justify-center gap-[calc(var(--u)*2.4)]">
        {composing ? (
          <QuestionComposer
            chars={typing.chars}
            shown={typing.at.filter((time) => time <= elapsed).length}
            sending={elapsed >= pressAt}
          />
        ) : (
          <>
            <p
              className={`${phase === 'question' ? 'sent-in ' : ''}max-w-[calc(var(--u)*78)] self-end rounded-[calc(var(--u)*2)] bg-secondary px-[calc(var(--u)*2.4)] py-[calc(var(--u)*1.4)] phrased font-bold`}
              style={{ fontSize: units(questionSize), lineHeight: 1.4 }}
            >
              <PhrasedText text={round.question} />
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
                {phase === 'result' && elapsed < REVEAL_PACE.emptyMs && <Thinking text="考え中…" />}
                {phase === 'result' && elapsed >= REVEAL_PACE.emptyMs && (
                  <p role="alert" className="font-bold text-destructive" style={{ fontSize: units(4.4) }}>
                    エラーが発生しました
                  </p>
                )}
                {presenting?.text && <TypedAnswer key={presenting.answerId} text={presenting.text} show={show} />}
              </div>
            </div>
          </>
        )}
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
            {presenting && <LikeStream key={presenting.answerId} likes={likes} />}
          </>
        )}
      </footer>
    </main>
  )
}

import type { ReactNode } from 'react'
import type { HostAction, Phase } from '../../../../shared/protocol.ts'
import { AnswerMessage, QuestionMessage } from '../../components/chat.tsx'
import { ConfirmButton } from '../../components/ConfirmButton.tsx'
import { Countdown } from '../../components/Countdown.tsx'
import { ErrorText } from '../../components/layout.tsx'
import { Badge } from '../../components/ui/badge.tsx'
import { Button } from '../../components/ui/button.tsx'
import type { ShowClock } from '../../lib/connection.ts'
import { useShowTime } from '../../lib/show.ts'
import { authorText } from '../../lib/text.ts'
import { useAction } from '../../lib/useAction.ts'
import type { HostProps } from '../HostPage.tsx'

const PHASE_NAMES: Record<Phase, string> = {
  lobby: '待機中',
  question: '質問',
  answering: '回答中',
  checking: '回答の確認',
  presenting: '発表中',
  result: 'ラウンド結果',
  final: '総合結果',
}

/** 次の回答に変わってから、進めるボタンを押せるようになるまで。続けて押して回答をとばすのを防ぐ */
const NEXT_LOCK_MS = 1_200

interface ProgressProps extends HostProps {
  likes: number
  deadline: number | null
  show: ShowClock
}

/** 今の段階と、次に押すボタン */
export function Progress({ room, host, online, send, likes, deadline, show }: ProgressProps) {
  const { busy, error, run } = useAction()
  const { round, phase, presenting, slots } = room
  const onAir = room.showElapsedMs !== undefined
  const locked = useShowTime(show, [NEXT_LOCK_MS], NEXT_LOCK_MS) < NEXT_LOCK_MS
  const advance = (action: HostAction) => run(() => send('host:advance', { step: room.step, action }))
  const next = (action: HostAction, label: string, options: { early?: boolean; disabled?: boolean } = {}) => (
    <Button
      size="lg"
      variant={options.early ? 'outline' : 'default'}
      className="self-start"
      disabled={!online || busy || options.disabled} onClick={() => advance(action)}
    >
      {label}
    </Button>
  )
  if (phase === 'lobby') return null

  let body: ReactNode
  if (phase === 'question') {
    body = (
      <p>
        <Countdown deadline={deadline} /> 秒後に、自動で回答が始まります。
      </p>
    )
  } else if (phase === 'answering') {
    body = (
      <>
        <p className="text-lg">
          残り{' '}
          <b className="text-3xl">
            <Countdown deadline={deadline} urgent />
          </b>{' '}
          秒 ／ 回答 <b className="text-3xl tabular-nums">{(slots?.total ?? 0) - (slots?.left ?? 0)}</b> / {slots?.total}人
        </p>
        {next('close', '回答を締め切る')}
      </>
    )
  } else if (phase === 'checking') {
    const answers = host.answers ?? []
    const remaining = answers.filter((a) => !a.excluded).length
    body = (
      <>
        <p>不適切な回答があれば外してください。外した回答は発表されず、得点もつきません。発表の順番は自動で混ざります。</p>
        {answers.length === 0 && <p className="font-bold">回答はありませんでした。</p>}
        <ul className="flex flex-col gap-3">
          {answers.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-end gap-2">
              <div className={`min-w-0 flex-1 basis-64 ${a.excluded ? 'line-through opacity-60' : ''}`}>
                <AnswerMessage text={a.text} label="回答" />
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={!online || busy}
                onClick={() => run(() => send('host:exclude', { answerId: a.id, excluded: !a.excluded }))}
              >
                {a.excluded ? '戻す' : '外す'}
              </Button>
            </li>
          ))}
        </ul>
        {next('present', remaining > 0 ? `発表を始める（${remaining}件）` : '発表なしで結果へ進む')}
      </>
    )
  } else if (phase === 'presenting' && presenting) {
    const last = presenting.position === presenting.count
    body = (
      <>
        <div className="flex items-baseline justify-between gap-3">
          <p>
            {presenting.count}件中 <b>{presenting.position}件目</b>
          </p>
          <p className="text-like">
            いいね <b className="text-2xl tabular-nums">{likes}</b>
          </p>
        </div>
        <AnswerMessage text={presenting.text ?? ''} />
        <p role="status" className={onAir ? 'font-bold' : 'text-muted-foreground'}>
          {onAir ? '大画面で出している途中です…' : '出し終わりました。参加者のスマホにも本文が出ています。'}
        </p>
        {presenting.closing ? (
          <p>集計しています…</p>
        ) : (
          next(last ? 'result' : 'next', `${onAir ? '途中で切り上げて、' : ''}${last ? '結果を出す' : '次の回答へ'}`, {
            early: onAir,
            disabled: locked,
          })
        )}
      </>
    )
  } else if (onAir) {
    body = (
      <>
        <p role="status">
          大画面で{phase === 'final' ? '総合結果' : '結果'}を発表しています。終わると、ここと参加者のスマホにも出ます。
        </p>
        {next('skip', '演出をとばす', { early: true })}
      </>
    )
  } else if (phase === 'result') {
    const result = room.result ?? []
    const excluded = (host.answers ?? []).filter((a) => a.excluded)
    body = (
      <>
        {result.length === 0 ? (
          <p>発表できる回答がなかったため、大画面には「エラーが発生しました」と出ています。</p>
        ) : (
          <ol className="flex flex-col divide-y rounded-xl border bg-card">
            {result.map((a) => (
              <li key={a.id} className="flex gap-3 px-3 py-2">
                <span className="w-10 shrink-0 font-bold tabular-nums">{a.rank ? `${a.rank}位` : '−'}</span>
                <div className="min-w-0 flex-1">
                  <p className="break-words whitespace-pre-wrap">{a.text}</p>
                  <p className="text-sm break-words text-muted-foreground">
                    {authorText(a.author)}・いいね {a.likes}・+{a.points}点
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {excluded.length > 0 && (
          <details>
            <summary className="min-h-11 cursor-pointer py-2">外した回答を見る（{excluded.length}）</summary>
            <ul className="flex flex-col gap-2">
              {excluded.map((a) => (
                <li key={a.id}>
                  <p className="break-words whitespace-pre-wrap">{a.text}</p>
                  <p className="text-sm break-words text-muted-foreground">{authorText(a.author)}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
        <ConfirmButton
          variant="outline"
          className="self-start"
          disabled={!online || busy}
          title="ゲームを終えますか？"
          description="大画面に総合結果を出します。このゲームのラウンドは続けられなくなります。"
          confirmLabel="ゲームを終える"
          onConfirm={() => advance('end')}
        >
          ゲームを終える
        </ConfirmButton>
      </>
    )
  } else if (phase === 'final') {
    body = (
      <>
        <p>大画面に総合結果を出しています。同じ参加者で、得点を0に戻してもう一度遊べます。</p>
        {next('restart', '新しいゲームを始める')}
      </>
    )
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="flex items-center gap-2 text-xl font-bold">
        {round && phase !== 'final' && <Badge variant="secondary" className="h-7 text-sm">第{round.number}ラウンド</Badge>}
        {PHASE_NAMES[phase]}
      </h2>
      {round && <QuestionMessage text={round.question} />}
      {body}
      {error && <ErrorText>{error}</ErrorText>}
    </section>
  )
}

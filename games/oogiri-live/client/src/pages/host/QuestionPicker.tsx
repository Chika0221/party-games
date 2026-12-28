import { useState } from 'react'
import type { HostState } from '../../../../shared/protocol.ts'
import { MIN_PLAYERS, normalizeQuestion } from '../../../../shared/rules.ts'
import { ErrorText } from '../../components/layout.tsx'
import { CharCount } from '../../components/QuestionForm.tsx'
import { Button } from '../../components/ui/button.tsx'
import { Label } from '../../components/ui/label.tsx'
import { Textarea } from '../../components/ui/textarea.tsx'
import { useAction } from '../../lib/useAction.ts'
import type { HostProps } from '../HostPage.tsx'

/** 次の質問を選ぶ。選ぶとすぐにラウンドが始まる */
export function QuestionPicker({ room, host, online, send }: HostProps) {
  const { busy, error, run } = useAction()
  const [draft, setDraft] = useState('')
  const ownText = normalizeQuestion(draft)
  const connected = host.participants.filter((p) => p.connected).length
  const enoughPlayers = connected >= MIN_PLAYERS
  const canStart = online && !busy && enoughPlayers
  const posted = host.questions.filter((q) => !q.preset)
  const presets = host.questions.filter((q) => q.preset)

  const start = (question: { questionId: string } | { text: string }) =>
    run(() => send('host:start-round', { step: room.step, ...question }))
  const list = (questions: HostState['questions']) => (
    <ul className="divide-y rounded-xl border bg-card">
      {questions.map((q) => (
        <li key={q.id} className="flex flex-wrap items-center justify-end gap-2 px-3 py-2">
          <div className="min-w-0 flex-1 basis-56">
            <p className="break-words">{q.text}</p>
            {q.author && <p className="text-sm break-words text-muted-foreground">{q.author} さんの投稿</p>}
          </div>
          <Button size="sm" disabled={!canStart} onClick={() => start({ questionId: q.id })}>
            この質問を出す
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`「${q.text}」を消す`}
            disabled={!online || busy}
            onClick={() => run(() => send('host:remove-question', { questionId: q.id }))}
          >
            消す
          </Button>
        </li>
      ))}
    </ul>
  )

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold">{room.phase === 'lobby' ? '最初の質問を選ぶ' : '次の質問を選ぶ'}</h2>
        {enoughPlayers ? (
          <p>「この質問を出す」を押すと、約10秒後に参加者のスマホで回答が始まります。</p>
        ) : (
          <p role="status" className="rounded-xl bg-human px-4 py-3">
            <b>あと{MIN_PLAYERS - connected}人参加すると始められます。</b>
            <br />
            今つながっている参加者は{connected}人です。司会と大画面は人数に入りません。
          </p>
        )}
      </div>
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex flex-col gap-2">
        <h3 className="font-bold">参加者の投稿（{posted.length}）</h3>
        {posted.length > 0 ? list(posted) : <p className="text-muted-foreground">まだ投稿がありません。</p>}
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={async (event) => {
          event.preventDefault()
          if (ownText && canStart && (await start({ text: ownText }))) setDraft('')
        }}
      >
        <Label htmlFor="own-question">自分で入力する</Label>
        <Textarea id="own-question" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div className="flex items-center justify-between gap-3">
          <CharCount text={draft} />
          <Button type="submit" disabled={!canStart || !ownText}>
            この質問を出す
          </Button>
        </div>
      </form>
      {presets.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-bold">用意した質問集から選ぶ（{presets.length}）</summary>
          {list(presets)}
        </details>
      )}
    </section>
  )
}

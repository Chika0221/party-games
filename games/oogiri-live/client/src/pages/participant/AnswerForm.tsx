import { useRef, useState, type FormEvent } from 'react'
import { normalizeAnswer } from '../../../../shared/rules.ts'
import { ErrorText } from '../../components/layout.tsx'
import { CharCount, type Draft } from '../../components/QuestionForm.tsx'
import { Button } from '../../components/ui/button.tsx'
import { Textarea } from '../../components/ui/textarea.tsx'
import { errorMessage, type SendRequest } from '../../lib/connection.ts'

const PHRASES = ['いい質問ですね！', '結論から言うと、', '申し訳ありませんが、', 'AIである私には', 'ステップ1: ', 'お役に立てれば幸いです。']

export function AnswerForm({ round, draft, online, send }: { round: number; draft: Draft; online: boolean; send: SendRequest }) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const text = normalizeAnswer(draft.text)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!text || sending) return
    setSending(true)
    setError('')
    const result = await send('answer:submit', { round, text })
    setSending(false)
    // full と closed のときは、届いた状態に合わせて画面が人間側へ切り替わる
    if (!result.ok) setError(errorMessage(result.error))
  }

  async function stepAside() {
    setError('')
    const result = await send('side:set', { round, side: 'human' })
    if (!result.ok) setError(errorMessage(result.error))
  }

  function insert(phrase: string) {
    const input = inputRef.current
    if (!input) return
    const { selectionStart, selectionEnd, value } = input
    draft.setText(value.slice(0, selectionStart) + phrase + value.slice(selectionEnd))
    const caret = selectionStart + phrase.length
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(caret, caret)
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Textarea
        ref={inputRef}
        aria-label="AIとしての回答"
        placeholder="AIになりきって答える"
        className="min-h-28"
        value={draft.text}
        onChange={(e) => draft.setText(e.target.value)}
      />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="定番の言い回し">
        {PHRASES.map((phrase) => (
          <Button key={phrase} variant="secondary" size="sm" type="button" className="font-normal" onClick={() => insert(phrase)}>
            {phrase.trim()}
          </Button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <CharCount text={draft.text} />
        <Button type="submit" size="lg" disabled={!online || sending || !text}>
          {sending ? '送っています…' : '回答を送る'}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        一度送ると変えられません。個人情報や、特定の人を傷つける内容は書かないでください。
      </p>
      {error && <ErrorText>{error}</ErrorText>}
      <Button type="button" variant="outline" disabled={!online || sending} onClick={stepAside}>
        思いつかないので、人間側に回る
      </Button>
    </form>
  )
}

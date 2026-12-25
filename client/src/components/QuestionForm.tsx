import { useState, type FormEvent } from 'react'
import { countChars, MAX_TEXT_LENGTH, MAX_UNUSED_QUESTIONS, normalizeQuestion } from '../../../shared/rules.ts'
import { errorMessage, type SendRequest } from '../lib/connection.ts'
import { ErrorText } from './layout.tsx'
import { Button } from './ui/button.tsx'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card.tsx'
import { Textarea } from './ui/textarea.tsx'

export interface Draft {
  text: string
  setText: (text: string) => void
}

/** 「AIに聞きたいこと」の投稿。段階が変わっても書きかけが消えないよう、文章は親が持つ */
export function QuestionForm({ draft, left, online, send }: { draft: Draft; left: number; online: boolean; send: SendRequest }) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [posted, setPosted] = useState(false)
  const text = normalizeQuestion(draft.text)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!text || sending) return
    setSending(true)
    setError('')
    setPosted(false)
    const result = await send('question:post', { text })
    setSending(false)
    if (!result.ok) return setError(errorMessage(result.error))
    draft.setText('')
    setPosted(true)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          AIに聞きたいことを投稿
        </CardTitle>
        <CardDescription>
          司会が選ぶと、みんなへのお題になります。
          {left > 0 ? `あと${left}問投稿できます。` : `投稿できるのは${MAX_UNUSED_QUESTIONS}問までです。使われると、また投稿できます。`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-2">
          {(left > 0 || draft.text !== '') && (
            <>
              <Textarea
                aria-label="AIに聞きたいこと"
                placeholder="例: 上司に怒られずに会社を休む方法を教えて"
                value={draft.text}
                onChange={(e) => {
                  draft.setText(e.target.value)
                  setPosted(false)
                }}
              />
              <div className="flex items-center justify-between gap-3">
                <CharCount text={draft.text} />
                <Button type="submit" variant="outline" disabled={!online || sending || !text || left === 0}>
                  {sending ? '送っています…' : '投稿する'}
                </Button>
              </div>
            </>
          )}
          {posted && <p role="status">投稿しました。司会がこの質問を選ぶと、みんなで回答します。</p>}
          {error && <ErrorText>{error}</ErrorText>}
        </form>
      </CardContent>
    </Card>
  )
}

export function CharCount({ text }: { text: string }) {
  const count = countChars(text.trim())
  const over = count > MAX_TEXT_LENGTH
  return (
    <span className={`text-sm tabular-nums ${over ? 'font-bold text-destructive' : 'text-muted-foreground'}`}>
      {count} / {MAX_TEXT_LENGTH}文字{over && '（長すぎます）'}
    </span>
  )
}

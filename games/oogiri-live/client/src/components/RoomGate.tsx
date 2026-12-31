import { useState, type FormEvent } from 'react'
import { normalizeRoomCode, ROOM_CODE_LENGTH } from '../../../shared/rules.ts'
import { useWaitingText } from '../lib/next.ts'
import { pageUrl, type PageName } from '../lib/routes.ts'
import { ErrorText, HomeLink, Notice, Page, TextField } from './layout.tsx'
import { Button } from './ui/button.tsx'

/** 部屋コードを入れて、指定の画面へ移る */
export function CodeForm({ page, label }: { page: PageName; label: string }) {
  const [input, setInput] = useState('')
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const code = normalizeRoomCode(input)
    if (!code) return setError(`部屋コードは、大画面に出ている${ROOM_CODE_LENGTH}文字を入力してください。`)
    location.assign(pageUrl(import.meta.env.BASE_URL, page, code))
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        label={`部屋コード（${ROOM_CODE_LENGTH}文字）`}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        className="font-mono uppercase"
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <Button type="submit" size="lg">
        {label}
      </Button>
    </form>
  )
}

/** 部屋に入れないときの案内。理由と、次にできることを必ず出す */
export function RoomGate({ page, code, notHost = false }: { page: PageName; code: string; notHost?: boolean }) {
  const waiting = useWaitingText()
  return (
    <Page>
      {notHost ? (
        <Notice title="この端末では司会者の操作はできません">
          部屋を作ったときと同じ端末・同じブラウザで開いてください。別の部屋の司会をするときは、部屋コードを入力してください。
        </Notice>
      ) : waiting ? (
        <Notice title={waiting} />
      ) : code ? (
        <Notice title="部屋が見つかりません">「{code}」の部屋は終了したか、コードが間違っています。</Notice>
      ) : (
        <Notice title="部屋コードを入力してください" />
      )}
      <CodeForm page={page} label="入る" />
      <HomeLink />
    </Page>
  )
}

import { useState, type FormEvent } from 'react'
import { normalizeName, normalizeRoomCode } from '../../../shared/rules.ts'
import { errorMessage, joinAsNewParticipant } from '../lib/connection.ts'
import { ErrorText, TextField } from './layout.tsx'
import { Button } from './ui/button.tsx'

/** 参加の入力欄。code を渡すと名前だけを聞く */
export function NameForm({ code: fixedCode, onJoined }: { code?: string; onJoined: (code: string, token: string) => void }) {
  const [codeInput, setCodeInput] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    const code = fixedCode ?? normalizeRoomCode(codeInput)
    if (!code) return setError('ルームコードは、大画面に出ている6文字を入力してください。')
    const name = normalizeName(nameInput)
    if (!name) return setError(errorMessage('invalid_name'))
    setError('')
    setSending(true)
    const result = await joinAsNewParticipant(code, name)
    setSending(false)
    if (!result.ok) return setError(errorMessage(result.error))
    if (!result.token) return setError(errorMessage('server_error'))
    onJoined(code, result.token)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {!fixedCode && (
        <TextField
          label="ルームコード（6文字）"
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value)}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
        />
      )}
      <TextField
        label="名前（20文字まで）"
        value={nameInput}
        onChange={(e) => setNameInput(e.target.value)}
        autoComplete="nickname"
      />
      <p className="text-sm leading-relaxed text-muted-foreground">
        名前は大画面に出ます。個人情報や、特定の人を傷つける内容は書かないでください。
      </p>
      {error && <ErrorText>{error}</ErrorText>}
      <Button type="submit" size="lg" disabled={sending}>
        {sending ? '参加しています…' : 'ルームに入る'}
      </Button>
    </form>
  )
}

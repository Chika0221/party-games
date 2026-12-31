import { useState, type FormEvent } from 'react'
import { MAX_NAME_LENGTH, normalizeName } from '../../../shared/rules.ts'
import { errorMessage, joinAsNewParticipant } from '../lib/connection.ts'
import { rememberedName, rememberName } from '../lib/next.ts'
import { ErrorText, TextField } from './layout.tsx'
import { Button } from './ui/button.tsx'

/** 参加するときの名前の入力欄 */
export function NameForm(props: { code: string; onJoined: (token: string) => void; onRoomLost: () => void; onUnreachable: () => void }) {
  const { code, onJoined, onRoomLost, onUnreachable } = props
  const [nameInput, setNameInput] = useState(() => rememberedName(MAX_NAME_LENGTH))
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    const name = normalizeName(nameInput)
    if (!name) return setError(errorMessage('invalid_name'))
    setError('')
    setSending(true)
    const result = await joinAsNewParticipant(code, name)
    setSending(false)
    if (!result.ok && result.error === 'unreachable') onUnreachable()
    if (!result.ok) return result.error === 'room_not_found' ? onRoomLost() : setError(errorMessage(result.error))
    if (!result.token) return setError(errorMessage('server_error'))
    rememberName(name)
    onJoined(result.token)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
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
        {sending ? '参加しています…' : '参加する'}
      </Button>
    </form>
  )
}

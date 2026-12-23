import { useState } from 'react'
import { NameForm } from '../components/NameForm.tsx'
import { Button, ErrorText, Page } from '../components/ui.tsx'
import { createRoom, errorMessage } from '../lib/connection.ts'
import { saveToken } from '../lib/tokens.ts'

const STORAGE_ERROR = 'ブラウザにデータを保存できません。プライベートモードを解除するか、別のブラウザで開いてください。'

export function TopPage() {
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  async function create() {
    setError('')
    setCreating(true)
    const result = await createRoom()
    if (result.ok && saveToken('host', result.code, result.token)) {
      location.assign(`/host/${result.code}`)
      return
    }
    setCreating(false)
    setError(result.ok ? STORAGE_ERROR : errorMessage(result.error))
  }

  return (
    <Page>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">AIのふり大喜利</h1>
        <p className="leading-relaxed">
          会場のみんなで AI になりきって、質問に答える大喜利です。回答はすべて人が書いた冗談で、本物の AI の回答ではありません。
        </p>
      </header>
      <section className="flex flex-col gap-4 rounded-xl border border-stone-300 bg-white p-4">
        <h2 className="text-xl font-bold">ルームに入る</h2>
        <NameForm
          onJoined={(code, token) => {
            if (saveToken('participant', code, token)) location.assign(`/room/${code}`)
            else setError(STORAGE_ERROR)
          }}
        />
      </section>
      <section className="flex flex-col gap-4 rounded-xl border border-stone-300 bg-white p-4">
        <h2 className="text-xl font-bold">司会をする</h2>
        <Button variant="secondary" onClick={create} disabled={creating}>
          {creating ? '作っています…' : 'ルームを作る'}
        </Button>
      </section>
      {error && <ErrorText>{error}</ErrorText>}
    </Page>
  )
}

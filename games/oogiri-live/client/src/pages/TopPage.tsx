import { useState } from 'react'
import { NameForm } from '../components/NameForm.tsx'
import { ErrorText, Page } from '../components/layout.tsx'
import { Button } from '../components/ui/button.tsx'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx'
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
      location.assign(`${import.meta.env.BASE_URL}host/${result.code}`)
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
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>ルームに入る</CardTitle>
        </CardHeader>
        <CardContent>
          <NameForm
            onJoined={(code, token) => {
              if (saveToken('participant', code, token)) location.assign(`${import.meta.env.BASE_URL}room/${code}`)
              else setError(STORAGE_ERROR)
            }}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>司会をする</CardTitle>
        </CardHeader>
        <CardContent>
          <Button variant="outline" className="w-full" onClick={create} disabled={creating}>
            {creating ? '作っています…' : 'ルームを作る'}
          </Button>
        </CardContent>
      </Card>
      {error && <ErrorText>{error}</ErrorText>}
    </Page>
  )
}

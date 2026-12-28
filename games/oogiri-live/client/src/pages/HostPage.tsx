import { useEffect, useState } from 'react'
import type { HostState, RoomState } from '../../../shared/protocol.ts'
import { ConnectionBanner, EndedPage, HomeLink, Notice, Page } from '../components/layout.tsx'
import { Button } from '../components/ui/button.tsx'
import { useRoomConnection, type SendRequest } from '../lib/connection.ts'
import { loadToken, removeToken } from '../lib/tokens.ts'
import { ParticipantList } from './host/ParticipantList.tsx'
import { Progress } from './host/Progress.tsx'
import { QuestionPicker } from './host/QuestionPicker.tsx'
import { SoundControl } from './host/SoundControl.tsx'

export interface HostProps {
  room: RoomState
  host: HostState
  online: boolean
  send: SendRequest
}

export function HostPage({ code }: { code: string }) {
  const [token] = useState(() => loadToken('host', code))
  if (!token) return <NotHost />
  return <HostView code={code} token={token} />
}

function NotHost() {
  return (
    <Page>
      <Notice title="この端末では司会ができません">
        司会ができるのは、ルームを作ったブラウザだけです。
      </Notice>
      <HomeLink />
    </Page>
  )
}

function HostView({ code, token }: { code: string; token: string }) {
  const { online, ended, room, host, likes, deadline, show, send, retry } = useRoomConnection({ code, role: 'host', token })

  useEffect(() => {
    if (ended && ended !== 'replaced') removeToken('host', code)
  }, [ended, code])

  if (ended === 'invalid_token') return <NotHost />
  if (ended) return <EndedPage reason={ended} onRetry={retry} />

  const props = room && host && { room, host, online, send }
  // 大画面で結果を発表している間は、次の質問をまだ選べない
  const choosing = room?.phase === 'lobby' || (room?.phase === 'result' && room.showElapsedMs === undefined)
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 px-4 py-6">
      <ConnectionBanner online={online} />
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <h1 className="flex flex-wrap items-baseline gap-x-3 font-bold">
          司会
          <span className="font-mono text-3xl tracking-widest">{code}</span>
        </h1>
        <Button variant="outline" asChild>
          <a href={`${import.meta.env.BASE_URL}screen/${code}`} target="_blank" rel="noreferrer">
            大画面を開く（新しいタブ）
          </a>
        </Button>
      </header>
      {props && (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-8">
            {show && <Progress {...props} likes={likes} deadline={deadline} show={show} />}
            {choosing && <QuestionPicker {...props} />}
          </div>
          <div className="flex min-w-0 flex-col gap-8">
            <SoundControl {...props} />
            <ParticipantList {...props} />
          </div>
        </div>
      )}
    </main>
  )
}

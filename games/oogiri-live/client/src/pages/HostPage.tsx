import { useEffect, useState } from 'react'
import type { HostState, RoomState } from '../../../shared/protocol.ts'
import { ConnectionBanner, EndedPage } from '../components/layout.tsx'
import { RoomGate } from '../components/RoomGate.tsx'
import { isRoomLost, useRoomConnection, type SendRequest } from '../lib/connection.ts'
import { loadToken, removeToken } from '../lib/tokens.ts'
import { HostHeader } from './host/HostHeader.tsx'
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
  // トークンがなくてもつなぎ、部屋がないのか、司会の端末ではないのかを見分ける
  const [token] = useState(() => loadToken('host', code) ?? undefined)
  const { online, ended, room, host, likes, deadline, show, send, retry } = useRoomConnection({ code, role: 'host', token })

  useEffect(() => {
    if (ended && ended !== 'replaced') removeToken('host', code)
  }, [ended, code])

  if (ended === 'invalid_token') return <RoomGate page="admin" code={code} notHost />
  if (isRoomLost(ended)) return <RoomGate page="admin" code={code} />
  if (ended) return <EndedPage reason={ended} onRetry={retry} />

  const props = room && host && { room, host, online, send }
  // 大画面で結果を発表している間は、次の質問をまだ選べない
  const choosing = room?.phase === 'lobby' || (room?.phase === 'result' && room.showElapsedMs === undefined)
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 px-4 py-6">
      <ConnectionBanner online={online} />
      <HostHeader code={code} />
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

import type { RoomState } from '../../../shared/protocol.ts'
import { ConnectionBanner, EndedPage, HomeLink, Notice, Page } from '../components/layout.tsx'
import { useRoomConnection } from '../lib/connection.ts'
import { ChatStage } from './screen/ChatStage.tsx'
import { Lobby } from './screen/Lobby.tsx'
import { FinalStage, ResultStage } from './screen/results.tsx'

export function ScreenPage({ code }: { code: string }) {
  const { online, ended, room, likes, deadline, retry } = useRoomConnection({ code, role: 'screen' })

  if (ended === 'room_not_found' && !room) {
    return (
      <Page>
        <Notice title="ルームが見つかりません">司会の画面から、大画面を開き直してください。</Notice>
        <HomeLink />
      </Page>
    )
  }
  if (ended) return <EndedPage reason={ended} onRetry={retry} />
  return (
    <>
      <ConnectionBanner online={online} />
      {room && <Stage room={room} likes={likes} deadline={deadline} />}
    </>
  )
}

function Stage({ room, likes, deadline }: { room: RoomState; likes: number; deadline: number | null }) {
  if (room.phase === 'lobby') return <Lobby room={room} />
  if (room.phase === 'final') return <FinalStage room={room} />
  if (room.phase === 'result' && room.result && room.result.length > 0) return <ResultStage room={room} />
  return <ChatStage room={room} likes={likes} deadline={deadline} />
}

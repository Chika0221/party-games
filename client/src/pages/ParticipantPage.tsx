import { useEffect, useState } from 'react'
import { NameForm } from '../components/NameForm.tsx'
import { Button, ConnectionBanner, HomeLink, Notice, Page, RoomLostNotice } from '../components/ui.tsx'
import { useRoomConnection } from '../lib/connection.ts'
import { loadToken, removeToken, saveToken } from '../lib/tokens.ts'

export function ParticipantPage({ code }: { code: string }) {
  const [token, setToken] = useState(() => loadToken('participant', code))

  if (token) {
    return <JoinedView code={code} token={token} onForget={() => setToken(null)} />
  }
  return (
    <Page>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">AIのふり大喜利に参加する</h1>
        <p>ルームコード: {code}</p>
      </header>
      <NameForm
        code={code}
        onJoined={(_, newToken) => {
          // 保存できなくても、このページを開いている間は遊べる
          saveToken('participant', code, newToken)
          setToken(newToken)
        }}
      />
    </Page>
  )
}

function JoinedView({ code, token, onForget }: { code: string; token: string; onForget: () => void }) {
  const { online, ended, room, self, retry } = useRoomConnection({ code, role: 'participant', token })

  useEffect(() => {
    // replaced は別の画面で続いているので、トークンを残す
    if (ended && ended !== 'replaced') removeToken('participant', code)
    if (ended === 'invalid_token') onForget()
  }, [ended, code, onForget])

  if (ended === 'replaced') {
    return (
      <Page>
        <Notice title="別の画面で開かれました">この画面での接続は終わりました。</Notice>
        <Button onClick={retry}>この画面で続ける</Button>
      </Page>
    )
  }
  if (ended === 'kicked') {
    return (
      <Page>
        <Notice title="ルームから退出しました">司会が退出の操作をしました。</Notice>
        <HomeLink />
      </Page>
    )
  }
  if (ended) {
    return (
      <Page>
        {ended === 'room_not_found' ? (
          <RoomLostNotice />
        ) : (
          <Notice title="ルームが終了しました">長い間使われなかったため、ルームを片付けました。</Notice>
        )}
        <HomeLink />
      </Page>
    )
  }
  return (
    <Page>
      <ConnectionBanner online={online} />
      {room && self && (
        <>
          <section role="status" className="flex flex-col gap-2 pt-6">
            <h1 className="text-2xl font-bold">参加できました</h1>
            <p className="text-xl break-words">{self.name} さん</p>
          </section>
          <p className="leading-relaxed">司会が始めるまで、この画面を開いたままお待ちください。</p>
          <p>
            参加人数 <span className="text-2xl font-bold">{room.participantCount}</span> / {room.maxParticipants}人
          </p>
        </>
      )}
    </Page>
  )
}

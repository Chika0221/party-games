import { useEffect, useRef, useState } from 'react'
import { Button, ConnectionBanner, ErrorText, HomeLink, Notice, Page, RoomLostNotice } from '../components/ui.tsx'
import { errorMessage, useRoomConnection } from '../lib/connection.ts'
import { loadToken, removeToken } from '../lib/tokens.ts'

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
  const { online, ended, room, host, kick, retry } = useRoomConnection({ code, role: 'host', token })

  useEffect(() => {
    if (ended && ended !== 'replaced') removeToken('host', code)
  }, [ended, code])

  if (ended === 'replaced') {
    return (
      <Page>
        <Notice title="別の画面で司会が開かれました">この画面での接続は終わりました。</Notice>
        <Button onClick={retry}>この画面で続ける</Button>
      </Page>
    )
  }
  if (ended === 'invalid_token') return <NotHost />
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
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-12">
      <ConnectionBanner online={online} />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-bold">司会 ／ ルームコード</h1>
          <p className="font-mono text-4xl font-bold tracking-widest">{code}</p>
        </div>
        <a
          href={`/screen/${code}`}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center rounded-lg bg-teal-700 px-4 font-bold text-white hover:bg-teal-800"
        >
          大画面を開く（新しいタブ）
        </a>
      </header>
      {room && host && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">
            参加者 {room.participantCount} / {room.maxParticipants}人
          </h2>
          {host.participants.length === 0 ? (
            <p>まだ誰も参加していません。大画面の QR コードを読み取ってもらってください。</p>
          ) : (
            <ul className="divide-y divide-stone-200 rounded-xl border border-stone-300 bg-white">
              {host.participants.map((p) => (
                <ParticipantRow key={p.id} {...p} disabled={!online} onKick={() => kick(p.id)} />
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  )
}

function ParticipantRow(props: {
  name: string
  connected: boolean
  disabled: boolean
  onKick: () => ReturnType<ReturnType<typeof useRoomConnection>['kick']>
}) {
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (confirming) cancelRef.current?.focus()
  }, [confirming])

  async function kick() {
    setSending(true)
    const result = await props.onKick()
    setSending(false)
    // 成功すると、次の配信でこの行ごと消える
    if (!result.ok) setError(errorMessage(result.error))
  }

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold break-words">{props.name}</p>
          <p className={`text-sm ${props.connected ? 'text-teal-800' : 'text-red-700'}`}>
            {props.connected ? '● 接続中' : '○ 切断中'}
          </p>
        </div>
        {!confirming && (
          <Button
            variant="secondary"
            className="shrink-0"
            aria-label={`${props.name} さんを退出させる`}
            onClick={() => setConfirming(true)}
          >
            退出させる
          </Button>
        )}
      </div>
      {confirming && (
        <div role="group" aria-label="退出の確認" className="flex flex-col gap-2 rounded-lg bg-red-50 p-3">
          <p className="break-words">{props.name} さんを退出させますか？</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={kick} disabled={props.disabled || sending}>
              退出させる
            </Button>
            <Button
              ref={cancelRef}
              variant="secondary"
              onClick={() => {
                setConfirming(false)
                setError('')
              }}
            >
              やめる
            </Button>
          </div>
          {error && <ErrorText>{error}</ErrorText>}
        </div>
      )}
    </li>
  )
}

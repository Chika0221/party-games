import type { HostState } from '../../../../shared/protocol.ts'
import { ConfirmButton } from '../../components/ConfirmButton.tsx'
import { ErrorText } from '../../components/layout.tsx'
import { useAction } from '../../lib/useAction.ts'
import type { HostProps } from '../HostPage.tsx'

export function ParticipantList({ room, host, online, send }: HostProps) {
  const connected = host.participants.filter((p) => p.connected).length
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="text-lg font-bold">
        参加者 {room.participantCount} / {room.maxParticipants}人
        {connected < room.participantCount && `（接続中 ${connected}人）`}
      </h2>
      {host.participants.length === 0 ? (
        <p>まだ誰も参加していません。大画面の QR コードを読み取ってもらってください。</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {host.participants.map((p) => (
            <Row key={p.id} participant={p} online={online} send={send} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Row({ participant: p, online, send }: { participant: HostState['participants'][number] } & Pick<HostProps, 'online' | 'send'>) {
  const { busy, error, run } = useAction()
  return (
    <li className="flex flex-col gap-2 px-3 py-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold break-words">{p.name}</p>
          <p className="text-sm text-muted-foreground tabular-nums">
            {p.score}点{!p.connected && <span className="text-destructive">・切断中</span>}
          </p>
        </div>
        <ConfirmButton
          variant="outline"
          size="sm"
          className="shrink-0"
          aria-label={`${p.name} さんを退出させる`}
          disabled={!online || busy}
          title={`${p.name} さんを退出させますか？`}
          description="元の得点では戻れません。名前を入れ直せば、新しい参加者として入れます。発表が始まる前の回答と、未使用の質問も消えます。"
          confirmLabel="退出させる"
          destructive
          onConfirm={() => run(() => send('host:kick', { participantId: p.id }))}
        >
          退出
        </ConfirmButton>
      </div>
      {error && <ErrorText>{error}</ErrorText>}
    </li>
  )
}

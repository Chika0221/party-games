import { QRCodeSVG } from 'qrcode.react'
import type { RoomState } from '../../../../shared/protocol.ts'
import { MIN_PLAYERS } from '../../../../shared/rules.ts'
import { DISCLAIMER } from '../../components/chat.tsx'

const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
export const joinUrl = (code: string) => `${location.origin}${import.meta.env.BASE_URL}room/${code}`

export function Lobby({ room }: { room: RoomState }) {
  return (
    <main className="grid min-h-dvh gap-[3vw] p-[3vw] lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section className="flex flex-col items-center justify-center gap-[2vh] text-center">
        <h1 className="text-[clamp(1.5rem,2.6vw,4rem)] font-bold">QR コードで参加</h1>
        <QRCodeSVG
          value={joinUrl(room.code)}
          title="参加ページの QR コード"
          marginSize={4}
          className="h-auto w-full max-w-[min(100%,52vh)]"
        />
        <div>
          <p className="text-[clamp(1rem,1.6vw,2.5rem)]">ルームコード</p>
          <p className="font-mono text-[clamp(2.5rem,6vw,9rem)] leading-tight font-bold tracking-wider">{room.code}</p>
        </div>
        {isLocalhost && (
          <p className="rounded-lg bg-human px-4 py-2">
            この QR コードは、このパソコンでしか開けません。スマホで参加するには、PC の IP アドレスの URL で開き直してください。
          </p>
        )}
      </section>
      <section className="flex min-w-0 flex-col gap-[2vh]">
        <h2 className="text-[clamp(1.5rem,2.6vw,4rem)] leading-tight font-bold">
          参加者 <span className="text-[1.6em]">{room.participantCount}</span> / {room.maxParticipants}人
        </h2>
        <ParticipantNames names={room.participants ?? []} />
        <p className="mt-auto text-[clamp(1.125rem,1.8vw,3rem)] font-bold">
          {room.participantCount < MIN_PLAYERS
            ? `あと${MIN_PLAYERS - room.participantCount}人参加すると始められます`
            : '司会が質問を選ぶと始まります'}
        </p>
        <p className="text-[clamp(0.9rem,1.2vw,2rem)] text-muted-foreground">{DISCLAIMER}</p>
      </section>
    </main>
  )
}

/** 50人でもスクロールなしで収まるように、人数が増えたら文字を小さくする */
function ParticipantNames({ names }: { names: { id: string; name: string }[] }) {
  const size =
    names.length <= 14
      ? 'text-[clamp(1.25rem,2.4vw,4rem)] lg:grid-cols-2'
      : names.length <= 30
        ? 'text-[clamp(1.125rem,1.6vw,3rem)] lg:grid-cols-3'
        : 'text-[clamp(0.95rem,1.2vw,2.5rem)] lg:grid-cols-4'
  return (
    <ul className={`grid grid-cols-2 gap-x-[1.5vw] gap-y-[0.8vh] font-bold ${size}`}>
      {names.map((p) => (
        <li key={p.id} className="line-clamp-2 leading-[1.2] break-words">
          {p.name}
        </li>
      ))}
    </ul>
  )
}

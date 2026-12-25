import { QRCodeSVG } from 'qrcode.react'
import { ConnectionBanner, HomeLink, Notice, Page, RoomLostNotice } from '../components/ui.tsx'
import { useRoomConnection } from '../lib/connection.ts'

const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

export function ScreenPage({ code }: { code: string }) {
  const { online, ended, room } = useRoomConnection({ code, role: 'screen' })

  if (ended) {
    return (
      <Page>
        {ended === 'room_closed' ? (
          <Notice title="ルームが終了しました">長い間使われなかったため、ルームを片付けました。</Notice>
        ) : room ? (
          <RoomLostNotice />
        ) : (
          <Notice title="ルームが見つかりません">司会の画面から、大画面を開き直してください。</Notice>
        )}
        <HomeLink />
      </Page>
    )
  }

  return (
    <main className="grid min-h-dvh gap-[3vw] p-[3vw] lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <ConnectionBanner online={online} />
      <section className="flex flex-col items-center justify-center gap-[2vh] text-center">
        <h1 className="text-[clamp(1.5rem,2.6vw,4rem)] font-bold">QR コードで参加</h1>
        <QRCodeSVG
          value={`${location.origin}/room/${code}`}
          title="参加ページの QR コード"
          marginSize={4}
          className="h-auto w-full max-w-[min(100%,52vh)]"
        />
        <div>
          <p className="text-[clamp(1rem,1.6vw,2.5rem)]">ルームコード</p>
          <p className="font-mono text-[clamp(2.5rem,6vw,9rem)] leading-tight font-bold tracking-wider">{code}</p>
        </div>
        {isLocalhost && (
          <p className="rounded-lg bg-amber-200 px-4 py-2">
            この QR コードは、このパソコンでしか開けません。スマホで参加するには、PC の IP アドレスの URL で開き直してください。
          </p>
        )}
      </section>
      {room && (
        <section className="flex min-w-0 flex-col gap-[2vh]">
          <h2 className="text-[clamp(1.5rem,2.6vw,4rem)] leading-tight font-bold">
            参加者 <span className="text-[1.6em]">{room.participantCount}</span> / {room.maxParticipants}人
          </h2>
          <ParticipantNames names={room.participants ?? []} />
        </section>
      )}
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

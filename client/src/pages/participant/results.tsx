import type { RoomState, SelfState } from '../../../../shared/protocol.ts'
import { AnswerMessage, LookAtScreen, QuestionMessage } from '../../components/chat.tsx'
import { Notice } from '../../components/layout.tsx'
import { authorText } from '../../lib/text.ts'

export function ResultView({ room, mine }: { room: RoomState; mine: SelfState['round'] }) {
  const { result } = room
  if (!result) return <LookAtScreen>第{room.round?.number}ラウンドの結果を発表しています。</LookAtScreen>
  if (result.length === 0) {
    return <Notice title="エラーが発生しました">発表できる回答がありませんでした。次の質問をお待ちください。</Notice>
  }
  const winners = result.filter((a) => a.rank === 1)
  const own = result.find((a) => a.id === mine?.answer?.id)
  return (
    <>
      <section role="status" className="flex flex-col gap-1 rounded-xl bg-stage px-4 py-4">
        <p className="text-4xl font-bold tabular-nums">+{mine?.points ?? 0}点</p>
        <p className="leading-relaxed">{pointsReason(mine, own)}</p>
      </section>
      <section className="flex flex-col gap-3">
        <QuestionMessage text={room.round?.question ?? ''} />
        <h1 className="text-xl font-bold">{winners.length > 0 ? '1位の回答' : '「いいね」がなく、1位はいませんでした'}</h1>
        {winners.map((a) => (
          <div key={a.id} className="flex flex-col gap-1">
            <AnswerMessage text={a.text} />
            <p className="flex flex-wrap justify-between gap-x-3 pl-10">
              <span className="min-w-0 font-bold break-words">{authorText(a.author)}</span>
              <span className="text-like">いいね {a.likes}</span>
            </p>
          </div>
        ))}
      </section>
    </>
  )
}

function pointsReason(mine: SelfState['round'], own: { rank: number | null; likes: number } | undefined): string {
  if (!mine) return '次のラウンドから参加できます。'
  if (mine.side === 'ai') {
    if (!own) return 'あなたの回答は、発表されませんでした。'
    return own.rank ? `あなたの回答は${own.rank}位（いいね ${own.likes}）でした。` : 'あなたの回答に「いいね」はつきませんでした。'
  }
  return mine.points
    ? 'いちばん多く「いいね」した回答が1位になりました。'
    : 'いちばん多く「いいね」した回答が1つだけで、それが1位なら1点入ります。'
}

export function FinalView({ room, self }: { room: RoomState; self: SelfState }) {
  const { ranking } = room
  if (!ranking) return <LookAtScreen>総合結果を発表しています。</LookAtScreen>
  return (
    <>
      <section role="status" className="flex flex-col gap-1 rounded-xl bg-stage px-4 py-5">
        <h1 className="font-bold">総合結果</h1>
        <p className="text-5xl font-bold tabular-nums">{self.score > 0 && self.rank ? `${self.rank}位` : '0点'}</p>
        <p>
          {self.score > 0
            ? `合計 ${self.score}点（${room.participantCount}人中）`
            : '得点はありませんでした。参加ありがとうございました。'}
        </p>
      </section>
      {ranking.length > 0 && (
        <ol className="flex flex-col divide-y">
          {ranking.map((r) => (
            <li key={r.name} className="flex items-baseline gap-3 py-2">
              <span className="w-10 shrink-0 font-bold tabular-nums">{r.rank}位</span>
              <span className="min-w-0 flex-1 break-words">{r.name}</span>
              <span className="shrink-0 tabular-nums">{r.score}点</span>
            </li>
          ))}
        </ol>
      )}
    </>
  )
}

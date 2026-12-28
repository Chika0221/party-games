// 結果の大画面。発表の演出（RevealShow）のあとに、全体の一覧を出す。

import { SCREEN_RANKING_SIZE } from '../../../../shared/timeline.ts'
import type { ResultAnswer, RoomState } from '../../../../shared/protocol.ts'
import { PhrasedText } from '../../components/PhrasedText.tsx'
import type { ShowClock } from '../../lib/connection.ts'
import { authorText } from '../../lib/text.ts'
import { fitText, units } from './fitText.ts'
import { RevealShow } from './RevealShow.tsx'
import { JoinCode, Likes, stageClass } from './stage.tsx'

export function ResultStage({ room, show }: { room: RoomState; show: ShowClock }) {
  const entries = (room.result ?? []).map((a) => ({
    key: a.id,
    rank: a.rank,
    text: a.text,
    name: authorText(a.author),
    points: a.points > 0 ? `+${a.points}点` : '',
    likes: a.likes,
  }))
  const labels = { title: '結果発表！', subtitle: room.round?.question, drum: '第1位は…', top: '第1位' }
  return <RevealShow entries={entries} labels={labels} show={show} summary={<ResultSummary room={room} />} />
}

function ResultSummary({ room }: { room: RoomState }) {
  const result = room.result ?? []
  const winner = result.filter((a) => a.rank === 1).length === 1 ? result[0] : undefined
  const others = winner ? result.slice(1) : result
  const twoColumns = !winner && others.length > 4
  const size: RowSize = others.length > 4 ? 'small' : winner ? 'medium' : 'large'

  return (
    <main className={stageClass}>
      <header className="flex items-baseline gap-[calc(var(--u)*2)]">
        <h1 className="shrink-0 font-bold" style={{ fontSize: units(3) }}>
          第{room.round?.number}ラウンド 結果
        </h1>
        <p className="line-clamp-1 min-w-0 flex-1 wrap-anywhere" style={{ fontSize: units(1.7) }}>
          {room.round?.question}
        </p>
        <p style={{ fontSize: units(1.7) }}>
          <JoinCode code={room.code} />
        </p>
      </header>
      <div className="flex min-h-0 flex-1 gap-[calc(var(--u)*2)]">
        {winner && <Winner answer={winner} wide={others.length === 0} />}
        {others.length > 0 && (
          <ol className={`grid min-w-0 flex-1 auto-rows-fr gap-[calc(var(--u)*0.8)] ${twoColumns ? 'grid-cols-2' : ''}`}>
            {others.map((a) => (
              <Row key={a.id} answer={a} size={size} />
            ))}
          </ol>
        )}
      </div>
    </main>
  )
}

function Winner({ answer, wide }: { answer: ResultAnswer; wide: boolean }) {
  const width = wide ? 86 : 38
  const size = fitText(answer.text, { width, height: 25, lineHeight: 1.35, max: wide ? 6 : 4.6, min: 1.9 })
  return (
    <section
      className={`flex min-w-0 flex-col justify-between bg-primary p-[calc(var(--u)*2.4)] text-primary-foreground ${wide ? 'flex-1' : 'w-[calc(var(--u)*43)] shrink-0'}`}
    >
      <p className="flex items-end justify-between font-bold text-stage" style={{ fontSize: units(7), lineHeight: 1 }}>
        1位
        <Likes count={answer.likes} size={4} />
      </p>
      <p className="phrased font-bold whitespace-pre-wrap" style={{ fontSize: units(size), lineHeight: 1.35 }}>
        <PhrasedText text={answer.text} />
      </p>
      <p className="font-bold wrap-anywhere text-stage" style={{ fontSize: units(3), lineHeight: 1.2 }}>
        {authorText(answer.author)}
        <span className="ml-[0.6em] text-[0.7em]">+{answer.points}点</span>
      </p>
    </section>
  )
}

type RowSize = 'small' | 'medium' | 'large'
const rowSizes = {
  small: { name: 1.5, text: 1.45, clamp: 'line-clamp-2' },
  medium: { name: 1.8, text: 2, clamp: 'line-clamp-3' },
  large: { name: 2, text: 2.2, clamp: 'line-clamp-3' },
}

function Row({ answer, size }: { answer: ResultAnswer; size: RowSize }) {
  const { name, text, clamp } = rowSizes[size]
  return (
    <li
      className={`flex min-h-0 items-center gap-[calc(var(--u)*1.2)] overflow-hidden px-[calc(var(--u)*1.2)] py-[calc(var(--u)*0.4)] ${answer.rank === 1 ? 'bg-primary text-primary-foreground' : 'bg-card'}`}
    >
      <span
        className={`w-[2.2em] shrink-0 text-center font-bold tabular-nums ${answer.rank === 1 ? 'text-stage' : ''}`}
        style={{ fontSize: units(name * 1.5) }}
      >
        {answer.rank ? `${answer.rank}位` : '−'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-[1em] font-bold" style={{ fontSize: units(name), lineHeight: 1.25 }}>
          <span className="truncate">
            {authorText(answer.author)}
            {answer.points > 0 && <span className="ml-[0.6em]">+{answer.points}点</span>}
          </span>
          <Likes count={answer.likes} size={name} />
        </p>
        <p
          className={`phrased ${clamp}`}
          style={{ fontSize: units(text), lineHeight: 1.25 }}
        >
          <PhrasedText text={answer.text} />
        </p>
      </div>
    </li>
  )
}

export function FinalStage({ room, show }: { room: RoomState; show: ShowClock }) {
  const entries = (room.ranking ?? [])
    .slice(0, SCREEN_RANKING_SIZE)
    .map((r) => ({ key: r.name, rank: r.rank, text: null, name: r.name, points: `${r.score}点` }))
  const labels = { title: '総合結果！', drum: '優勝は…', top: '優勝' }
  return <RevealShow entries={entries} labels={labels} show={show} summary={<FinalSummary room={room} />} />
}

function FinalSummary({ room }: { room: RoomState }) {
  const ranking = (room.ranking ?? []).slice(0, SCREEN_RANKING_SIZE)
  const size = Math.min(5, 40 / Math.max(1, ranking.length) / 1.5)
  return (
    <main className={stageClass}>
      <header className="flex items-baseline justify-between">
        <h1 className="font-bold" style={{ fontSize: units(5), lineHeight: 1.2 }}>
          総合結果
        </h1>
        <p style={{ fontSize: units(1.7) }}>
          <JoinCode code={room.code} />
        </p>
      </header>
      {ranking.length === 0 ? (
        <p className="font-bold" style={{ fontSize: units(4) }}>
          得点した人はいませんでした
        </p>
      ) : (
        <ol className="flex min-h-0 flex-1 flex-col gap-[calc(var(--u)*0.6)]">
          {ranking.map((r) => (
            <li
              key={r.name}
              className={`flex max-h-[calc(var(--u)*9)] flex-1 items-center gap-[calc(var(--u)*2)] px-[calc(var(--u)*2)] font-bold ${r.rank === 1 ? 'bg-primary text-stage' : 'bg-card'}`}
              style={{ fontSize: units(size), lineHeight: 1.2 }}
            >
              <span className="w-[3em] shrink-0 tabular-nums">{r.rank}位</span>
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <span className="shrink-0 tabular-nums">{r.score}点</span>
            </li>
          ))}
        </ol>
      )}
    </main>
  )
}

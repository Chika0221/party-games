// 結果の発表。題字 → 下の順位から1件ずつ → 「第1位は…」 → 1位 の順に場面を変える。

import type { ReactNode } from 'react'
import { revealTimeline } from '../../../../shared/timeline.ts'
import { PhrasedText } from '../../components/PhrasedText.tsx'
import type { ShowClock } from '../../lib/connection.ts'
import { useShowTime } from '../../lib/show.ts'
import { Confetti, CONFETTI_MS } from './Confetti.tsx'
import { fitLine, fitText, units } from './fitText.ts'
import { darkStageClass, Likes, stageClass } from './stage.tsx'

/** 1位の場面を見せてから、全体の一覧に切り替えるまで */
const SUMMARY_AFTER_MS = 4_500

export interface Entry {
  key: string
  rank: number | null
  /** 回答。総合結果では null */
  text: string | null
  name: string
  points: string
  likes?: number
}

interface Labels {
  title: string
  /** 題字の下に添える文 */
  subtitle?: string
  drum: string
  top: string
}

/** entries は順位の順に渡す。発表が終わると summary に切り替わる */
export function RevealShow({ entries, labels, show, summary }: { entries: Entry[]; labels: Labels; show: ShowClock; summary: ReactNode }) {
  const { at, drumAt, topAt, nameAt, endMs } = revealTimeline(entries.map((e) => e.rank))
  const summaryAt = entries.length > 0 ? endMs + SUMMARY_AFTER_MS : endMs
  const confettiEnd = nameAt + CONFETTI_MS
  const marks = [...at, drumAt, topAt, nameAt, confettiEnd, summaryAt].sort((a, b) => a - b)
  const elapsed = useShowTime(show, marks, endMs)
  if (elapsed >= summaryAt) return summary

  const top = entries.filter((e) => e.rank === 1)
  const others = entries.filter((e) => e.rank !== 1)
  if (elapsed >= topAt && entries.length > 0) {
    if (top.length === 0) return <NoWinner label={labels.top} />
    return (
      <main className={`${stageClass} relative isolate`}>
        <Rays />
        <TopEntries entries={top} label={labels.top} named={elapsed >= nameAt} />
        {elapsed >= nameAt && elapsed < confettiEnd && <Confetti elapsedMs={elapsed - nameAt} />}
      </main>
    )
  }
  if (elapsed >= drumAt && entries.length > 0) {
    return (
      <main className={`${darkStageClass} items-center justify-center`}>
        <p className="drum font-black" style={{ fontSize: units(13), lineHeight: 1.1 }}>
          {labels.drum}
        </p>
      </main>
    )
  }
  const started = others.some((e) => elapsed >= at[entries.indexOf(e)]!)
  if (!started) {
    return (
      <main className={`${stageClass} relative isolate items-center justify-center text-center`}>
        <Rays />
        <h1 className="pop-in font-black" style={{ fontSize: units(13), lineHeight: 1.1 }}>
          {labels.title}
        </h1>
        {labels.subtitle && (
          <p className="phrased max-w-[calc(var(--u)*80)] font-bold" style={{ fontSize: units(2.8), lineHeight: 1.4 }}>
            <PhrasedText text={labels.subtitle} />
          </p>
        )}
      </main>
    )
  }
  return (
    <main className={stageClass}>
      <h1 className="font-black" style={{ fontSize: units(3.4), lineHeight: 1.2 }}>
        {labels.title}
      </h1>
      {/* まだ出ていない順位の場所も空けておき、出るたびに行が動かないようにする */}
      <ol className="flex min-h-0 flex-1 flex-col justify-end gap-[calc(var(--u)*0.7)]">
        {others.map((entry) => (
          <OtherRow key={entry.key} entry={entry} visible={elapsed >= at[entries.indexOf(entry)]!} count={others.length} />
        ))}
      </ol>
    </main>
  )
}

function OtherRow({ entry, visible, count }: { entry: Entry; visible: boolean; count: number }) {
  // 題字と余白を除いた高さを、件数で分ける
  const height = Math.min(11, (47 - count * 0.7) / count)
  return (
    <li
      className={`flex shrink-0 items-center gap-[calc(var(--u)*1.6)] overflow-hidden bg-card px-[calc(var(--u)*1.6)] ${visible ? 'row-in' : 'invisible'}`}
      style={{ height: units(height) }}
    >
      <span className="w-[2.3em] shrink-0 text-center font-black tabular-nums" style={{ fontSize: units(Math.min(4.4, height * 0.6)) }}>
        {entry.rank ? `${entry.rank}位` : '−'}
      </span>
      {entry.text === null ? (
        <p className="min-w-0 flex-1 truncate font-bold" style={{ fontSize: units(Math.min(4.4, height * 0.55)), lineHeight: 1.3 }}>
          {entry.name}
        </p>
      ) : (
        <p
          className="phrased min-w-0 flex-1 font-bold"
          style={{
            fontSize: units(fitText(entry.text.replaceAll('\n', ' '), { width: 54, height: height - 0.6, lineHeight: 1.25, max: 3, min: 1.3 })),
            lineHeight: 1.25,
          }}
        >
          <PhrasedText text={entry.text.replaceAll('\n', ' ')} />
        </p>
      )}
      <div className={`flex shrink-0 flex-col items-end gap-[calc(var(--u)*0.4)] font-bold ${entry.text === null ? '' : 'w-[calc(var(--u)*20)]'}`}>
        {entry.text !== null && (
          <span className="max-w-full truncate" style={{ fontSize: units(1.8), lineHeight: 1.2 }}>
            {entry.name}
          </span>
        )}
        <span className="flex items-center gap-[calc(var(--u)*1.2)]">
          {entry.likes !== undefined && <Likes count={entry.likes} size={2} />}
          <span className="tabular-nums" style={{ fontSize: units(entry.text === null ? Math.min(4.4, height * 0.55) : 2), lineHeight: 1 }}>
            {entry.points}
          </span>
        </span>
      </div>
    </li>
  )
}

/** 1位の件数ごとの、列の数と文字の枠 */
function topLayout(count: number) {
  if (count === 1) return { columns: 1, width: 84, height: 21, max: 7.2, name: 4.4, nameWidth: 52, label: 9 }
  if (count === 2) return { columns: 2, width: 39, height: 20, max: 4.6, name: 2.8, nameWidth: 40, label: 7 }
  if (count <= 4) return { columns: 2, width: 39, height: 8.6, max: 3.4, name: 2.2, nameWidth: 25, label: 5 }
  return { columns: 2, width: 39, height: 5, max: 2.2, name: 1.6, nameWidth: 28, label: 3.6 }
}

function TopEntries({ entries, label, named }: { entries: Entry[]; label: string; named: boolean }) {
  const layout = topLayout(entries.length)
  // 2件なら縦に余裕があるので、名前と数を2段に分ける。5件以上では改行を詰める
  const stacked = entries.length === 2
  const compact = entries.length > 4
  // 長い名前は、省略せずに文字を小さくする
  const nameSize = ({ name, text }: Entry) =>
    text === null ? fitLine(name, layout.nameWidth + 14, layout.name * 1.7) : fitLine(name, layout.nameWidth, layout.name)
  const textOf = (text: string) => (compact ? text.replaceAll('\n', ' ') : text)
  return (
    <>
      <h1 className="pop-in flex items-baseline gap-[0.3em] self-start font-black text-like" style={{ fontSize: units(layout.label), lineHeight: 1.05 }}>
        {label}
        {entries.length > 1 && <span className="text-[0.55em] text-foreground">同点で{entries.length}件！</span>}
      </h1>
      <ol className={`grid min-h-0 flex-1 auto-rows-fr gap-[calc(var(--u)*1.2)] ${layout.columns === 2 ? 'grid-cols-2' : ''}`}>
        {entries.map((entry) => (
          <li
            key={entry.key}
            className="pop-in flex min-h-0 min-w-0 flex-col overflow-hidden justify-between gap-[calc(var(--u)*0.6)] border-[length:calc(var(--u)*0.5)] border-primary bg-card px-[calc(var(--u)*2)] py-[calc(var(--u)*1)]"
          >
            {entry.text !== null && (
              <p
                className="phrased my-auto font-black whitespace-pre-wrap"
                style={{ fontSize: units(fitText(textOf(entry.text), { ...layout, lineHeight: 1.3, min: 1.1 })), lineHeight: 1.3 }}
              >
                <PhrasedText text={textOf(entry.text)} />
              </p>
            )}
            <div className={`flex justify-between font-black ${stacked ? 'flex-col gap-[calc(var(--u)*0.6)]' : 'items-center gap-[calc(var(--u)*2)]'} ${entry.text === null ? 'my-auto' : ''}`}>
              <TopName entry={entry} named={named} size={nameSize(entry)} baseSize={layout.name} />
              <span className="flex shrink-0 items-center gap-[calc(var(--u)*1.6)]">
                {entry.likes !== undefined && (
                  <span className="text-like">
                    <Likes count={entry.likes} size={layout.name} />
                  </span>
                )}
                {(named || entry.text === null) && (
                  <span className="tabular-nums" style={{ fontSize: units(layout.name), lineHeight: 1.1 }}>
                    {entry.points}
                  </span>
                )}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </>
  )
}

/** 名前が出る前と後で行の高さをそろえる。伏せている間の文字の大きさから、名前の長さが分からないようにする */
function TopName({ entry, named, size, baseSize }: { entry: Entry; named: boolean; size: number; baseSize: number }) {
  const hiddenSize = entry.text === null ? baseSize * 1.7 : baseSize
  return (
    <span
      className="flex min-w-0 grow items-center whitespace-nowrap"
      style={{ fontSize: units(named ? size : hiddenSize), height: units(hiddenSize * 1.3), lineHeight: 1.3 }}
    >
      {named ? (
        <span className="pop-in inline-block origin-left">{entry.name}</span>
      ) : (
        <span className="text-muted-foreground">{entry.text === null ? '？？？' : '答えたのは…'}</span>
      )}
    </span>
  )
}

function NoWinner({ label }: { label: string }) {
  return (
    <main className={`${stageClass} items-center justify-center text-center`}>
      <p className="font-black" style={{ fontSize: units(5), lineHeight: 1.2 }}>
        {label}
      </p>
      <p className="pop-in font-black" style={{ fontSize: units(14), lineHeight: 1.1 }}>
        該当なし
      </p>
      <p className="font-bold" style={{ fontSize: units(2.8) }}>
        「いいね」がひとつも入りませんでした
      </p>
    </main>
  )
}

const Rays = () => <div aria-hidden className="rays" />

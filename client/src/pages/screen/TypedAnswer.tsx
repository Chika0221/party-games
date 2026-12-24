import { Fragment, useMemo } from 'react'
import { answerTimeline } from '../../../../shared/timeline.ts'
import type { ShowClock } from '../../lib/connection.ts'
import { phraseStarts } from '../../lib/phrases.ts'
import { prefersReducedMotion, useShowTime } from '../../lib/show.ts'
import { Thinking } from './Thinking.tsx'
import { fitText, units } from './fitText.ts'

/**
 * 回答を1文字ずつ出す。最初から全部の文字を置き、見えるかどうかだけを変えるので、
 * 途中で行の折り返しや文字の大きさが変わらない。
 */
export function TypedAnswer({ text, show }: { text: string; show: ShowClock }) {
  const { chars, at, breaks, endMs } = useMemo(() => answerTimeline(text), [text])
  const starts = useMemo(() => phraseStarts(chars), [chars])
  const elapsed = useShowTime(show, [...at, endMs], endMs)
  // 右端は「いいね」が流れる場所なので空けておく
  const size = fitText(text, { width: 74, height: 25, lineHeight: 1.4, max: 6, min: 2.2 })

  let shown = at.filter((time) => time <= elapsed).length
  // 動きを控える設定では、同じ時間割のまま、区切りごとにまとめて出す
  if (prefersReducedMotion()) shown = (breaks.findLast((i) => i < shown) ?? -1) + 1

  return (
    <div className="grid *:[grid-area:1/1]">
      {shown === 0 && <Thinking text="考え中…" />}
      <p className="typed-text max-w-[calc(var(--u)*75)] phrased font-bold whitespace-pre-wrap" style={{ fontSize: units(size), lineHeight: 1.4 }}>
        {chars.map((char, i) => (
          <Fragment key={i}>
            {starts.has(i) && <wbr />}
            <span className={i >= shown ? 'invisible' : i === shown - 1 && elapsed < endMs ? 'typing-caret' : undefined}>
              {char}
            </span>
          </Fragment>
        ))}
      </p>
    </div>
  )
}

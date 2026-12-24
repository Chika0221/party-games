import { ArrowUp } from 'lucide-react'
import { Fragment, useMemo } from 'react'
import { phraseStarts } from '../../lib/phrases.ts'
import { fitText, units } from './fitText.ts'

/** 質問が入力欄に打ち込まれていくところ。文字の大きさは、送信後の吹き出しにそろえる */
export function QuestionComposer({ chars, shown, sending }: { chars: string[]; shown: number; sending: boolean }) {
  const starts = useMemo(() => phraseStarts(chars), [chars])
  const size = fitText(chars.join(''), { width: 66, height: 15, lineHeight: 1.4, max: 4.4, min: 2.4 })
  return (
    <div className="flex flex-col gap-[calc(var(--u)*2)]">
      <p className="text-center text-muted-foreground" style={{ fontSize: units(2.4) }}>
        会場から質問が届きました
      </p>
      <div className="flex items-end gap-[calc(var(--u)*2)] rounded-[calc(var(--u)*2.4)] border-[length:calc(var(--u)*0.15)] border-input bg-card p-[calc(var(--u)*2)]">
        <p className="typed-text phrased min-w-0 flex-1 font-bold" style={{ fontSize: units(size), lineHeight: 1.4 }}>
          {chars.map((char, i) => (
            <Fragment key={i}>
              {starts.has(i) && <wbr />}
              <span className={i >= shown ? 'invisible' : i === shown - 1 ? 'typing-caret' : undefined}>{char}</span>
            </Fragment>
          ))}
        </p>
        <span
          aria-hidden
          className={`flex size-[calc(var(--u)*5)] shrink-0 items-center justify-center rounded-full transition-transform motion-reduce:transition-none ${sending ? 'scale-90 bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`}
        >
          <ArrowUp className="size-[calc(var(--u)*2.8)]" />
        </span>
      </div>
    </div>
  )
}

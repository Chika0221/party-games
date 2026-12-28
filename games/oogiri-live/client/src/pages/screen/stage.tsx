import { Heart } from 'lucide-react'
import { units } from './fitText.ts'

/** 結果発表の画面の土台。普段の静かな画面と対比させ、強い色で塗る */
const layoutClass = 'screen flex h-dvh flex-col gap-[calc(var(--u)*1.6)] overflow-hidden px-[calc(var(--u)*3)] py-[calc(var(--u)*2)]'
export const stageClass = `${layoutClass} bg-stage text-foreground`
/** 1位の前に、いったん暗くする画面 */
export const darkStageClass = `${layoutClass} bg-primary text-stage`

export function Likes({ count, size }: { count: number; size: number }) {
  return (
    <span className="flex shrink-0 items-center gap-[0.25em] tabular-nums" style={{ fontSize: units(size), lineHeight: 1 }}>
      <Heart aria-label="いいね" className="size-[0.85em] fill-current" />
      {count}
    </span>
  )
}

/** 途中から参加する人のための部屋コード */
export function JoinCode({ code }: { code: string }) {
  return (
    <span className="shrink-0 whitespace-nowrap">
      途中参加 <b className="font-mono tracking-wider">{code}</b>
    </span>
  )
}

// AIチャット風の吹き出し。スマホと司会の画面で使う。

import { MonitorPlay } from 'lucide-react'
import type { ReactNode } from 'react'
import { Bubble, BubbleContent } from './ui/bubble.tsx'
import { Message, MessageAvatar, MessageContent } from './ui/message.tsx'

/** このアプリの「AI」の印。大きさは文字の大きさで決まる */
export function AiMark() {
  return (
    <span
      aria-hidden
      className="flex size-[2.4em] items-center justify-center rounded-[0.7em] bg-primary font-bold tracking-tight text-primary-foreground"
    >
      AI
    </span>
  )
}

export function QuestionMessage({ text, compact = false }: { text: string; compact?: boolean }) {
  return (
    <Message align="end" role="group" aria-label="質問">
      <MessageContent>
        <Bubble align="end" variant="secondary" className="max-w-[88%]">
          <BubbleContent className={compact ? 'text-sm' : 'text-lg font-bold'}>{text}</BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  )
}

export function AnswerMessage({ text, label = 'AIの回答' }: { text: string; label?: string }) {
  return (
    <Message role="group" aria-label={label}>
      <MessageAvatar className="self-start rounded-none bg-transparent text-xs">
        <AiMark />
      </MessageAvatar>
      <MessageContent>
        <Bubble variant="outline" className="max-w-full">
          <BubbleContent className="text-lg whitespace-pre-wrap">{text}</BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  )
}

/** 大画面の演出が終わるまで、答えの代わりに出す */
export function LookAtScreen({ children }: { children: ReactNode }) {
  return (
    <section role="status" className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-input px-4 py-4 text-center">
      <MonitorPlay aria-hidden className="size-7 text-muted-foreground" />
      <p className="text-2xl font-bold">大画面を見てください</p>
      <p className="text-sm leading-relaxed text-balance text-muted-foreground">{children}</p>
    </section>
  )
}

/** 仕様 7: 人が書いた冗談であることを示す */
export const DISCLAIMER = '回答は会場の人が書いた冗談です。本物の AI の回答ではありません。'
